import { http, HttpResponse } from 'msw';
import { sse } from 'msw/sse';

import {
  adminSessionOpen,
  byId,
  changes,
  hiddenIds,
  lastChangeOf,
  ok,
  hidePhotoMock,
  photoNotFoundBody,
  showPhotoMock,
  subscribeToChanges,
  visibleCount,
  type AlbumMockChange,
} from '@/mocks/handlers/photos.handlers';
import { MOCK_EVENT_ID, MOCK_OTHER_EVENT_ID } from '@/mocks/handlers/event-participants.handlers';
import { PAST_EVENT_SLUG, TODAY_EVENT_SLUG, headers } from '@/mocks/handlers/participants.handlers';
import { compareFotos } from '@/features/album/album-cache';
import { visibilidadBodySchema } from '@/schemas/photos/photos.schema';
import type { FotoAdmin } from '@/types/photos/photos.type';

/**
 * Handlers de la moderación del Admin (fase 3 de la feature 3), a partir de
 * `docs/prompts/feature-3-fase-3-moderacion.md` del backend:
 * - `GET /eventos/:eventoId/fotos`: visibles y ocultas con `estado`, cursor, `resumen` y `ultimoCambio`.
 * - `PUT /fotos/:id/visibilidad`: oculta o muestra (idempotente) y publica el cambio.
 * - `GET /eventos/:eventoId/fotos/eventos`: SSE con cookie (en los tests se usa un `EventSource` falso).
 * - `GET /eventos/:eventoId/fotos/zip`: un ZIP de mentira, o `409` sin fotos visibles.
 * Comparten el estado de `photos.handlers.ts` (lo que sube un teléfono aparece acá).
 */

const HIDDEN_AT = '2026-12-20T21:00:00.000Z';
const HEADERS = headers;

export const noPhotosToZipBody = {
  message: 'El álbum todavía no tiene fotos visibles.',
  data: null,
  title: 'No hay fotos para descargar',
  success: false,
  statusCode: 409,
} as const;

export const eventNotFoundBody = {
  message: 'Puede que lo hayan eliminado. Actualizá la lista.',
  data: null,
  title: 'Evento no encontrado',
  success: false,
  statusCode: 404,
} as const;

export const unauthorizedBody = {
  message: 'Tu sesión terminó. Iniciá sesión nuevamente.',
  data: null,
  title: 'Sesión expirada',
  success: false,
  statusCode: 401,
} as const;

/** El slug de cada evento del mock del Admin (los ids de `events.handlers.ts`). */
export function slugOfEvent(eventoId: string): string | null {
  if (eventoId === MOCK_EVENT_ID) return TODAY_EVENT_SLUG;
  if (eventoId === MOCK_OTHER_EVENT_ID) return PAST_EVENT_SLUG;
  return null;
}

export function toAdminFoto(fotoId: string): FotoAdmin | null {
  const stored = byId.get(fotoId);
  if (!stored) return null;
  const oculta = hiddenIds.has(fotoId);
  return {
    ...stored.foto,
    autor: { nombre: stored.foto.autor.nombre, boleto: stored.boleto },
    oculta,
    ocultaEn: oculta ? HIDDEN_AT : null,
  };
}

function adminFotos(slug: string): FotoAdmin[] {
  return [...byId.values()]
    .filter((item) => item.slug === slug)
    .map((item) => toAdminFoto(item.foto.id))
    .filter((foto): foto is FotoAdmin => foto !== null)
    .sort(compareFotos);
}

function resumenOf(slug: string) {
  const total = adminFotos(slug).length;
  const visibles = visibleCount(slug);
  return { total, visibles, ocultas: total - visibles };
}

function encodeCursor(foto: FotoAdmin): string {
  return btoa(JSON.stringify({ c: foto.createdAt, i: foto.id }))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
}

function decodeCursor(cursor: string): { c: string; i: string } | null {
  try {
    const parsed = JSON.parse(atob(cursor.replaceAll('-', '+').replaceAll('_', '/'))) as {
      c?: unknown;
      i?: unknown;
    };
    return typeof parsed.c === 'string' && typeof parsed.i === 'string'
      ? { c: parsed.c, i: parsed.i }
      : null;
  } catch {
    return null;
  }
}

const unauthorized = () => HttpResponse.json(unauthorizedBody, { status: 401, headers: HEADERS });

export const listAdminPhotosHandler = http.get(
  '/api/eventos/:eventoId/fotos',
  ({ request, params }) => {
    if (!adminSessionOpen) return unauthorized();
    const slug = slugOfEvent(String(params.eventoId));
    if (!slug) return HttpResponse.json(eventNotFoundBody, { status: 404, headers: HEADERS });

    const url = new URL(request.url);
    const estado = url.searchParams.get('estado') ?? 'todas';
    const limite = Math.min(100, Math.max(1, Number(url.searchParams.get('limite') ?? 50) || 50));
    let fotos = adminFotos(slug).filter((foto) =>
      estado === 'visibles' ? !foto.oculta : estado === 'ocultas' ? foto.oculta : true,
    );
    const rawCursor = url.searchParams.get('cursor');
    if (rawCursor) {
      const cursor = decodeCursor(rawCursor);
      if (!cursor) {
        return HttpResponse.json(
          {
            message: 'Revisa los campos marcados.',
            data: [{ path: 'cursor', message: 'El cursor no es válido.' }],
            title: 'Datos inválidos',
            success: false,
            statusCode: 400,
          },
          { status: 400, headers: HEADERS },
        );
      }
      fotos = fotos.filter((foto) => {
        const byDate = Date.parse(foto.createdAt) - Date.parse(cursor.c);
        return byDate < 0 || (byDate === 0 && foto.id < cursor.i);
      });
    }
    const page = fotos.slice(0, limite);
    const last = page.at(-1);
    return ok(200, 'Fotos del evento', 'Fotos del evento, de la más reciente a la más vieja.', {
      fotos: page,
      siguienteCursor: fotos.length > limite && last ? encodeCursor(last) : null,
      resumen: resumenOf(slug),
      ultimoCambio: lastChangeOf(slug),
    });
  },
);

/** Top 10 por fotos visibles (la persona es `nombre` + boleto; desempate por nombre en el mock). */
export const photoRankingHandler = http.get(
  '/api/eventos/:eventoId/fotos/ranking',
  ({ params }) => {
    if (!adminSessionOpen) return unauthorized();
    const slug = slugOfEvent(String(params.eventoId));
    if (!slug) return HttpResponse.json(eventNotFoundBody, { status: 404, headers: HEADERS });
    const people = new Map<
      string,
      { nombre: string; boleto: number; visibles: number; ocultas: number }
    >();
    for (const foto of adminFotos(slug)) {
      const key = `${foto.autor.boleto}`;
      const row = people.get(key) ?? {
        nombre: foto.autor.nombre,
        boleto: foto.autor.boleto,
        visibles: 0,
        ocultas: 0,
      };
      if (foto.oculta) row.ocultas += 1;
      else row.visibles += 1;
      people.set(key, row);
    }
    const ranking = [...people.values()]
      .filter((row) => row.visibles > 0)
      .sort((a, b) => b.visibles - a.visibles || a.nombre.localeCompare(b.nombre))
      .slice(0, 10)
      .map((row, index) => ({
        posicion: index + 1,
        participante: { id: `mock-${row.boleto}`, nombre: row.nombre, boleto: row.boleto },
        visibles: row.visibles,
        ocultas: row.ocultas,
      }));
    return ok(200, 'Ranking de fotos', 'Quienes más fotos subieron.', { ranking });
  },
);

export const setVisibilityHandler = http.put(
  '/api/fotos/:fotoId/visibilidad',
  async ({ request, params }) => {
    if (!adminSessionOpen) return unauthorized();
    const fotoId = String(params.fotoId);
    if (!byId.has(fotoId)) {
      return HttpResponse.json(photoNotFoundBody, { status: 404, headers: HEADERS });
    }
    const body = visibilidadBodySchema.safeParse(await request.json().catch(() => null));
    if (!body.success) {
      return HttpResponse.json(
        {
          message: 'Revisa los campos marcados.',
          data: [{ path: 'oculta', message: 'Indicá si la foto va oculta.' }],
          title: 'Datos inválidos',
          success: false,
          statusCode: 400,
        },
        { status: 400, headers: HEADERS },
      );
    }
    if (body.data.oculta) hidePhotoMock(fotoId);
    else showPhotoMock(fotoId);
    const foto = toAdminFoto(fotoId);
    return ok(
      200,
      body.data.oculta ? 'Foto oculta' : 'Foto visible',
      body.data.oculta ? 'La foto ya no se ve en el álbum.' : 'La foto volvió al álbum.',
      { foto },
    );
  },
);

/** Un ZIP mínimo (cabecera de fin de archivo vacío): alcanza para probar la descarga. */
const EMPTY_ZIP = Uint8Array.from([
  0x50, 0x4b, 0x05, 0x06, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
]);

export const albumZipHandler = http.get('/api/eventos/:eventoId/fotos/zip', ({ params }) => {
  if (!adminSessionOpen) return unauthorized();
  const slug = slugOfEvent(String(params.eventoId));
  if (!slug) return HttpResponse.json(eventNotFoundBody, { status: 404, headers: HEADERS });
  if (visibleCount(slug) === 0) {
    return HttpResponse.json(noPhotosToZipBody, { status: 409, headers: HEADERS });
  }
  return new HttpResponse(EMPTY_ZIP, {
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="${slug}-fotos.zip"`,
    },
  });
});

/** Los cambios del registro como los ve el Admin (`foto` con `oculta` y el boleto). */
function adminPayload(change: AlbumMockChange): { event: string; data: unknown } {
  const resumen = resumenOf(change.slug);
  if (change.type === 'foto-eliminada') {
    return { event: change.type, data: { id: change.fotoId, resumen } };
  }
  return { event: change.type, data: { foto: toAdminFoto(change.fotoId), resumen } };
}

/**
 * Stream del Admin (`sse()` pide `EventSource` al crearse: en jsdom no existe y las pruebas usan
 * el falso de src/test/event-source.ts; en el navegador con mocks funciona de verdad).
 */
type AdminStreamEvents = {
  'foto-nueva': string;
  'foto-actualizada': string;
  'foto-visible': string;
  'foto-oculta': string;
  'foto-eliminada': string;
  reset: string;
};

export const createAdminPhotosStreamHandler = () =>
  sse<AdminStreamEvents, { eventoId: string }>(
    '/api/eventos/:eventoId/fotos/eventos',
    ({ client, params, request }) => {
      const slug = slugOfEvent(String(params.eventoId));
      if (!slug || !adminSessionOpen) {
        client.close();
        return;
      }
      const send = (change: AlbumMockChange) => {
        const { event, data } = adminPayload(change);
        client.send({
          id: String(change.id),
          event: event as keyof AdminStreamEvents,
          data: JSON.stringify(data),
        });
      };
      const since = Number(new URL(request.url).searchParams.get('desde') ?? -1);
      if (since >= 0) {
        for (const change of changes.filter((item) => item.slug === slug && item.id > since)) {
          send(change);
        }
      }
      subscribeToChanges((change) => {
        if (change === 'reset' || change.slug !== slug) return;
        send(change);
      });
    },
  );

export const moderationHandlers = [
  listAdminPhotosHandler,
  photoRankingHandler,
  setVisibilityHandler,
  albumZipHandler,
  ...(typeof EventSource === 'undefined' ? [] : [createAdminPhotosStreamHandler()]),
];
