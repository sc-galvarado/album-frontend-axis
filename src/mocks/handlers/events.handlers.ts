import { http, HttpResponse } from 'msw';

import { slugify } from '@/lib/event-slug';
import { setEventFinalizedMock } from '@/mocks/handlers/participants.handlers';
import { eventoBodySchema, eventoPatchBodySchema } from '@/schemas/events/events.schema';
import type { Evento } from '@/types/events/events.type';

/**
 * Handlers de los eventos del Admin, con los ejemplos de
 * `docs/api/contratos.md#feature-2-fase-1-eventos`. Todo en memoria: lista (más reciente primero),
 * alta con slug generado (`-2`, `-3`…) o propio (`409` si ya existe), edición con `warnings` si
 * cambia el slug, eliminar (`409` para `MOCK_EVENT_WITH_DATA_ID`) y el QR (un PNG chico, o un SVG).
 */

const headers = { 'x-request-id': '4f3c2a1e-9b7d-4c1a-8e2f-0a1b2c3d4e5f' };
const NOW = '2026-12-08T15:30:00.000Z';
const BASE_URL = 'http://localhost:5173';

/** Evento que el mock no deja eliminar (tiene participantes: `409`). */
export const MOCK_EVENT_WITH_DATA_ID = '00000000-0000-4000-8000-000000000e02';

/** PNG de 1x1 píxel (negro), la "imagen del QR" de prueba. */
const PNG_BYTES = Uint8Array.from(
  atob(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAwS2OUAAAAABJRU5ErkJggg==',
  ),
  (char) => char.charCodeAt(0),
);
const SVG_TEXT =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><rect width="1" height="1"/></svg>';

function evento(
  n: number,
  name: string,
  eventDate: string,
  slug: string,
  description: string | null,
): Evento {
  return {
    id: `00000000-0000-4000-8000-${String(n).padStart(9, '0')}e${String(n).padStart(2, '0')}`.slice(
      0,
      36,
    ),
    name,
    description,
    eventDate,
    slug,
    url: `${BASE_URL}/evento/${slug}`,
    createdAt: NOW,
    updatedAt: NOW,
    finalizadoEn: null,
  };
}

function initialEvents(): Evento[] {
  return [
    {
      ...evento(
        1,
        'Fiesta de fin de año',
        '2026-12-20',
        'fiesta-de-fin-de-ano',
        'Salón principal, 7 pm',
      ),
      id: '00000000-0000-4000-8000-000000000e01',
    },
    {
      ...evento(2, 'Día de la familia UNO', '2026-10-04', 'dia-de-la-familia-uno', null),
      id: MOCK_EVENT_WITH_DATA_ID,
    },
  ];
}

let eventos: Evento[] = initialEvents();
let nextId = 100;
let sessionOpen = true;

/** Vuelve al estado inicial. */
export function resetEventsMock(): void {
  eventos = initialEvents();
  nextId = 100;
  sessionOpen = true;
}

/** Un evento del mock por id (lo usan los mocks de sorteos para la fecha y el nombre). */
export function getEventMock(id: string): Evento | undefined {
  return eventos.find((item) => item.id === id);
}

/** Cambia los eventos del mock (las pruebas arman la lista que necesitan). */
export function setEventsMock(next: Evento[]): void {
  eventos = next;
}

/** Simula que venció la sesión del Admin: todas las rutas responden 401. */
export function setEventsSessionOpen(open: boolean): void {
  sessionOpen = open;
}

function ok(status: number, title: string, message: string, data: unknown, warnings?: string[]) {
  return HttpResponse.json(
    { statusCode: status, title, message, success: true, data, ...(warnings ? { warnings } : {}) },
    { status, headers },
  );
}

function fail(status: number, title: string, message: string, data: unknown = null) {
  return HttpResponse.json(
    { statusCode: status, title, message, success: false, data },
    { status, headers },
  );
}

const unauthorized = () =>
  fail(401, 'Sesión expirada', 'Tu sesión terminó. Iniciá sesión nuevamente.');

const notFound = () =>
  fail(404, 'Evento no encontrado', 'Puede que lo hayan eliminado. Actualizá la lista.');

const slugTaken = () =>
  fail(409, 'Slug repetido', 'Ya hay un evento con ese enlace. Elegí otro.', {
    path: ['slug'],
  });

function validationFail(issues: { path: PropertyKey[]; message: string }[]) {
  return fail(
    400,
    'Datos inválidos',
    'Revisa los campos marcados.',
    issues.map((issue) => ({ path: issue.path.map(String).join('.'), message: issue.message })),
  );
}

/** Slug libre a partir del nombre: `base`, `base-2`, `base-3`… */
function freeSlug(name: string): string {
  const base = slugify(name) || 'evento';
  let slug = base;
  for (let n = 2; eventos.some((item) => item.slug === slug); n += 1) slug = `${base}-${n}`;
  return slug;
}

function sorted(): Evento[] {
  return [...eventos].sort(
    (a, b) => b.eventDate.localeCompare(a.eventDate) || b.createdAt.localeCompare(a.createdAt),
  );
}

export const listEventsHandler = http.get('/api/eventos', () =>
  sessionOpen ? ok(200, 'Eventos', 'Lista de eventos.', { eventos: sorted() }) : unauthorized(),
);

export const createEventHandler = http.post('/api/eventos', async ({ request }) => {
  if (!sessionOpen) return unauthorized();
  const parsed = eventoBodySchema.safeParse(await request.json());
  if (!parsed.success) return validationFail(parsed.error.issues);
  const body = parsed.data;
  if (body.slug && eventos.some((item) => item.slug === body.slug)) return slugTaken();
  const slug = body.slug ?? freeSlug(body.name);
  nextId += 1;
  const created: Evento = {
    id: `00000000-0000-4000-8000-${String(nextId).padStart(12, '0')}`,
    name: body.name,
    description: body.description ? body.description : null,
    eventDate: body.eventDate,
    slug,
    url: `${BASE_URL}/evento/${slug}`,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    finalizadoEn: null,
  };
  eventos = [...eventos, created];
  return ok(201, 'Evento creado', 'Evento creado.', { evento: created });
});

export const getEventHandler = http.get('/api/eventos/:id', ({ params }) => {
  if (!sessionOpen) return unauthorized();
  const found = eventos.find((item) => item.id === params.id);
  return found ? ok(200, 'Evento', 'Detalle del evento.', { evento: found }) : notFound();
});

export const updateEventHandler = http.patch('/api/eventos/:id', async ({ params, request }) => {
  if (!sessionOpen) return unauthorized();
  const found = eventos.find((item) => item.id === params.id);
  if (!found) return notFound();
  const parsed = eventoPatchBodySchema.safeParse(await request.json());
  if (!parsed.success) return validationFail(parsed.error.issues);
  const body = parsed.data;
  const slugChanged = body.slug !== undefined && body.slug !== found.slug;
  if (slugChanged && eventos.some((item) => item.slug === body.slug)) return slugTaken();
  const slug = body.slug ?? found.slug;
  const updated: Evento = {
    ...found,
    name: body.name ?? found.name,
    eventDate: body.eventDate ?? found.eventDate,
    description: body.description === undefined ? found.description : body.description || null,
    slug,
    url: `${BASE_URL}/evento/${slug}`,
    updatedAt: new Date().toISOString(),
  };
  eventos = eventos.map((item) => (item.id === found.id ? updated : item));
  return ok(
    200,
    'Evento actualizado',
    'Evento actualizado.',
    { evento: updated },
    slugChanged
      ? ['El enlace del evento cambió: los QR impresos antes dejan de funcionar.']
      : undefined,
  );
});

export const deleteEventHandler = http.delete('/api/eventos/:id', ({ params }) => {
  if (!sessionOpen) return unauthorized();
  const found = eventos.find((item) => item.id === params.id);
  if (!found) return notFound();
  if (found.id === MOCK_EVENT_WITH_DATA_ID) {
    return fail(409, 'No se puede eliminar', 'El evento ya tiene participantes, fotos o sorteos.');
  }
  eventos = eventos.filter((item) => item.id !== found.id);
  return ok(200, 'Evento eliminado', 'Evento eliminado.', null);
});

/** Finaliza (`finalizadoEn` con la fecha) o reabre (`null`) un evento; el mock del participante lo sigue. */
function changeFinalized(id: unknown, finalize: boolean) {
  if (!sessionOpen) return unauthorized();
  const found = eventos.find((item) => item.id === id);
  if (!found) return notFound();
  const updated: Evento = {
    ...found,
    finalizadoEn: finalize ? new Date().toISOString() : null,
    updatedAt: new Date().toISOString(),
  };
  eventos = eventos.map((item) => (item.id === found.id ? updated : item));
  setEventFinalizedMock(found.slug, updated.finalizadoEn);
  return finalize
    ? ok(200, 'Evento finalizado', 'Ya no se pueden subir fotos.', {
        evento: updated,
      })
    : ok(200, 'Evento reabierto', 'Ya se pueden subir fotos otra vez.', { evento: updated });
}

export const finalizeEventHandler = http.post('/api/eventos/:id/finalizar', ({ params }) =>
  changeFinalized(params.id, true),
);

export const reopenEventHandler = http.post('/api/eventos/:id/reabrir', ({ params }) =>
  changeFinalized(params.id, false),
);

export const eventQrHandler = http.get('/api/eventos/:id/qr', ({ params, request }) => {
  if (!sessionOpen) return unauthorized();
  const found = eventos.find((item) => item.id === params.id);
  if (!found) return notFound();
  const format = new URL(request.url).searchParams.get('formato') ?? 'png';
  if (format !== 'png' && format !== 'svg') {
    return validationFail([{ path: ['formato'], message: 'Elegí png o svg.' }]);
  }
  const disposition = `attachment; filename="qr-${found.slug}.${format}"`;
  const init = {
    headers: {
      ...headers,
      'Content-Disposition': disposition,
      'Cache-Control': 'no-store',
    },
  };
  return format === 'png'
    ? new HttpResponse(PNG_BYTES, {
        ...init,
        headers: { ...init.headers, 'Content-Type': 'image/png' },
      })
    : new HttpResponse(SVG_TEXT, {
        ...init,
        headers: { ...init.headers, 'Content-Type': 'image/svg+xml' },
      });
});

export const eventsHandlers = [
  listEventsHandler,
  createEventHandler,
  getEventHandler,
  updateEventHandler,
  deleteEventHandler,
  finalizeEventHandler,
  reopenEventHandler,
  eventQrHandler,
];
