import { http, HttpResponse } from 'msw';

import {
  byId,
  changes,
  checkAccess,
  hiddenIds,
  lastChangeOf,
  ok,
  photoNotFoundBody,
  streamCutters,
  streamRequests,
  subscribeToChanges,
  visibleCount,
  visibleFotos,
  type AlbumMockChange,
} from '@/mocks/handlers/photos.handlers';
import {
  headers,
  listedEvents,
  notListedBody,
  participanteMeUnauthorizedBody,
  participanteOfRequest,
} from '@/mocks/handlers/participants.handlers';
import type { Foto } from '@/types/photos/photos.type';

/**
 * Handlers del álbum en tiempo real (fase 2 de la feature 3), a partir de
 * `docs/prompts/feature-3-fase-2-album.md` del backend y el contrato "Feature 3, fase 2":
 * - `GET /album/:slug/fotos`: página de visibles (`limite` 1 a 60, default 30), `cursor` opaco,
 *   `total` y `ultimoCambio`; cursor inválido `400`.
 * - `GET /album/:slug/eventos`: SSE (`retry: 3000`, `id:` = id del registro de cambios,
 *   `Last-Event-ID` o `desde` reenvía lo perdido; un id futuro da `reset`).
 * - `GET /fotos/:id`: detalle con `anteriorId`/`siguienteId`/`esMia`; oculta o inexistente `404`;
 *   de un evento donde no está, `403`.
 * - `GET /fotos/:id/imagen|miniatura`: imágenes SVG de mentira.
 * El estado es el de `photos.handlers.ts` (lo que se sube aparece acá).
 */

export const invalidCursorBody = {
  message: 'Revisa los campos marcados.',
  data: [{ path: 'cursor', message: 'El cursor no es válido.' }],
  title: 'Datos inválidos',
  success: false,
  statusCode: 400,
} as const;

export const photoGoneBody = {
  message: 'Esta foto ya no está disponible.',
  data: null,
  title: 'Foto no disponible',
  success: false,
  statusCode: 404,
} as const;

function encodeCursor(foto: Foto): string {
  return btoa(JSON.stringify({ c: foto.createdAt, i: foto.id }))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
}

function decodeCursor(cursor: string): { c: string; i: string } | null {
  try {
    const json = atob(cursor.replaceAll('-', '+').replaceAll('_', '/')) as string;
    const parsed = JSON.parse(json) as { c?: unknown; i?: unknown };
    return typeof parsed.c === 'string' && typeof parsed.i === 'string'
      ? { c: parsed.c, i: parsed.i }
      : null;
  } catch {
    return null;
  }
}

export const listAlbumHandler = http.get('/api/album/:slug/fotos', ({ request, params }) => {
  const slug = String(params.slug);
  const access = checkAccess(request, slug);
  if (access.error) return access.error;

  const url = new URL(request.url);
  const limite = Math.min(60, Math.max(1, Number(url.searchParams.get('limite') ?? 30) || 30));
  const rawCursor = url.searchParams.get('cursor');
  let fotos = visibleFotos(slug);
  if (rawCursor) {
    const cursor = decodeCursor(rawCursor);
    if (!cursor) return HttpResponse.json(invalidCursorBody, { status: 400, headers });
    // El cursor es estable: las fotos que siguen son las más viejas que la última de la página anterior.
    fotos = fotos.filter((foto) => {
      const byDate = Date.parse(foto.createdAt) - Date.parse(cursor.c);
      return byDate < 0 || (byDate === 0 && foto.id < cursor.i);
    });
  }
  const page = fotos.slice(0, limite);
  const last = page.at(-1);
  return ok(200, 'Álbum', 'Fotos del evento.', {
    fotos: page,
    siguienteCursor: fotos.length > limite && last ? encodeCursor(last) : null,
    total: visibleCount(slug),
    ultimoCambio: lastChangeOf(slug),
  });
});

function payloadOf(change: AlbumMockChange): { event: string; data: unknown } {
  const total = visibleCount(change.slug);
  if (change.type === 'foto-oculta' || change.type === 'foto-eliminada') {
    return { event: change.type, data: { id: change.fotoId, total } };
  }
  return { event: change.type, data: { foto: change.foto, total } };
}

function frame(change: AlbumMockChange): string {
  const { event, data } = payloadOf(change);
  return `id: ${change.id}\nevent: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

/** `reset`: su `id:` y su `ultimoCambio` son el último cambio del evento. */
function resetFrame(slug: string): string {
  const ultimoCambio = lastChangeOf(slug);
  return `event: reset\nid: ${ultimoCambio}\ndata: ${JSON.stringify({ ultimoCambio })}\n\n`;
}

export const albumStreamHandler = http.get('/api/album/:slug/eventos', ({ request, params }) => {
  const slug = String(params.slug);
  const access = checkAccess(request, slug);
  if (access.error) return access.error;

  const url = new URL(request.url);
  const lastEventId = request.headers.get('last-event-id') ?? url.searchParams.get('desde');
  streamRequests.push({
    slug,
    token: request.headers.get('x-device-token'),
    lastEventId,
  });

  const encoder = new TextEncoder();
  let unsubscribe: (() => void) | undefined;
  let cut: (() => void) | undefined;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (text: string) => {
        try {
          controller.enqueue(encoder.encode(text));
        } catch {
          // El stream ya se cerró.
        }
      };
      send('retry: 3000\n\n');
      const mine = changes.filter((change) => change.slug === slug);
      if (lastEventId !== null) {
        const since = Number(lastEventId);
        const known = since === 0 || mine.some((change) => change.id === since);
        const future = mine.length > 0 ? since > (mine.at(-1)?.id ?? 0) : since > 0;
        if (!Number.isFinite(since) || (!known && since > 0) || future) {
          send(resetFrame(slug));
        } else {
          for (const change of mine) if (change.id > since) send(frame(change));
        }
      }
      const seen = new Set<number>();
      unsubscribe = subscribeToChanges((change, resetSlug) => {
        if (change === 'reset') {
          if (resetSlug === slug) send(resetFrame(slug));
          return;
        }
        if (change.slug !== slug || seen.has(change.id)) return;
        seen.add(change.id);
        send(frame(change));
      });
      cut = () => {
        unsubscribe?.();
        try {
          controller.close();
        } catch {
          // Ya cerrado.
        }
      };
      streamCutters.add(cut);
      request.signal.addEventListener('abort', () => {
        unsubscribe?.();
        if (cut) streamCutters.delete(cut);
      });
    },
    cancel() {
      unsubscribe?.();
      if (cut) streamCutters.delete(cut);
    },
  });
  return new HttpResponse(stream, {
    status: 200,
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
    },
  });
});

export const photoDetailHandler = http.get('/api/fotos/:fotoId', ({ request, params }) => {
  const participante = participanteOfRequest(request);
  if (!participante) {
    return HttpResponse.json(participanteMeUnauthorizedBody, { status: 401, headers });
  }
  const fotoId = String(params.fotoId);
  const stored = byId.get(fotoId);
  if (!stored || hiddenIds.has(fotoId)) {
    return HttpResponse.json(photoGoneBody, { status: 404, headers });
  }
  const evento = listedEvents(participante.identidad).find((item) => item.slug === stored.slug);
  if (!evento) return HttpResponse.json(notListedBody, { status: 403, headers });

  const fotos = visibleFotos(stored.slug);
  const index = fotos.findIndex((foto) => foto.id === fotoId);
  return ok(200, 'Foto', 'Detalle de la foto.', {
    foto: stored.foto,
    evento: { slug: evento.slug, name: evento.name, eventDate: evento.eventDate },
    anteriorId: fotos[index - 1]?.id ?? null,
    siguienteId: fotos[index + 1]?.id ?? null,
    esMia: stored.identidad === participante.identidad,
  });
});

function svg(width: number, height: number, label: string): HttpResponse<string> {
  return new HttpResponse(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="#005c57"/><text x="50%" y="50%" fill="#fff" text-anchor="middle" font-size="40">${label}</text></svg>`,
    { headers: { 'Content-Type': 'image/svg+xml' } },
  );
}

function visibleOrGone(fotoId: string) {
  return byId.has(fotoId) && !hiddenIds.has(fotoId);
}

export const photoImageHandlers = [
  http.get('/api/fotos/:fotoId/imagen', ({ params }) =>
    visibleOrGone(String(params.fotoId))
      ? svg(1200, 800, 'foto')
      : HttpResponse.json(photoNotFoundBody, { status: 404, headers }),
  ),
  http.get('/api/fotos/:fotoId/miniatura', ({ params }) =>
    visibleOrGone(String(params.fotoId))
      ? svg(400, 300, 'mini')
      : HttpResponse.json(photoNotFoundBody, { status: 404, headers }),
  ),
];

export const albumHandlers = [
  listAlbumHandler,
  albumStreamHandler,
  photoDetailHandler,
  ...photoImageHandlers,
];

// --- Overrides para pruebas ----------------------------------------------------

/** `500` en la lista del álbum. */
export const albumErrorHandler = http.get('/api/album/:slug/fotos', () =>
  HttpResponse.json(
    {
      message: 'Algo salió mal.',
      data: null,
      title: 'Error del servidor',
      success: false,
      statusCode: 500,
    },
    { status: 500, headers },
  ),
);
