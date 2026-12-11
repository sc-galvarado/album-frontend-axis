import { http, HttpResponse } from 'msw';

import { getEventMock } from '@/mocks/handlers/events.handlers';
import { headers } from '@/mocks/handlers/participants.handlers';
import {
  crearPremio,
  editarPremio,
  editarRifa,
  type MockPrize,
  type MockRaffle,
} from '@/mocks/handlers/raffles.validators';
import type { Premio, Rifa } from '@/types/raffles/raffles.type';

/**
 * Handlers de rifas e inventario (feature 4, fase 1), con los ejemplos de
 * `docs/api/contratos.md#feature-4-fase-1-rifas-e-inventario`. Todo en memoria:
 * - rifas por evento (la más nueva primero), alta con la fecha del evento por defecto, edición,
 *   estado (idempotente) y baja;
 * - premios con orden 1..n, recompactado al borrar, y `PUT .../orden` que exige exactamente los
 *   premios de la rifa (`400` en `premioIds`);
 * - foto: `PUT` (`415` si no es JPEG, PNG o WebP), `DELETE` y `GET` (una imagen de mentira);
 * - una rifa `cerrada` responde `409 La rifa está cerrada` a todo cambio de datos o inventario.
 */

export const MOCK_ELEGIBLES = 87;

export const raffleClosedBody = {
  message: 'Volvé a abrirla para cambiar el inventario.',
  data: null,
  title: 'La rifa está cerrada',
  success: false,
  statusCode: 409,
} as const;

export const unsupportedPhotoBody = {
  message: 'Solo se pueden subir fotos JPEG, PNG o WebP.',
  data: null,
  title: 'Formato no soportado',
  success: false,
  statusCode: 415,
} as const;

const unauthorizedBody = {
  message: 'Tu sesión terminó. Iniciá sesión nuevamente.',
  data: null,
  title: 'Sesión expirada',
  success: false,
  statusCode: 401,
} as const;

const raffleNotFoundBody = {
  message: 'Puede que la hayan eliminado. Actualizá la lista.',
  data: null,
  title: 'Rifa no encontrada',
  success: false,
  statusCode: 404,
} as const;

const prizeNotFoundBody = {
  message: 'Puede que lo hayan eliminado. Actualizá la lista.',
  data: null,
  title: 'Premio no encontrado',
  success: false,
  statusCode: 404,
} as const;

const eventNotFoundBody = {
  message: 'Puede que lo hayan eliminado. Actualizá la lista.',
  data: null,
  title: 'Evento no encontrado',
  success: false,
  statusCode: 404,
} as const;

function invalid(path: string, message: string) {
  return HttpResponse.json(
    {
      message: 'Revisa los campos marcados.',
      data: [{ path, message }],
      title: 'Datos inválidos',
      success: false,
      statusCode: 400,
    },
    { status: 400, headers },
  );
}

function ok(status: number, title: string, message: string, data: unknown) {
  return HttpResponse.json(
    { statusCode: status, title, message, success: true, data },
    { status, headers },
  );
}

// --- Estado simulado ------------------------------------------------------------

let raffles: MockRaffle[] = [];
let prizes: MockPrize[] = [];
let seq = 0;
let sessionOpen = true;
/** Fotos de los premios (por id): se mantiene aparte para que `fotoUrl` cambie con cada subida. */
const photoVersion = new Map<string, number>();

export function resetRafflesMock(): void {
  raffles = [];
  prizes = [];
  seq = 0;
  sessionOpen = true;
  photoVersion.clear();
  orderRequests.length = 0;
}

/** Simula que venció la sesión del Admin (todas las rutas responden 401). */
export function setRafflesSessionOpen(open: boolean): void {
  sessionOpen = open;
}

function uuid(kind: number): string {
  seq += 1;
  return `00000000-0000-4000-8000-${String(kind).padStart(3, '0')}${String(seq).padStart(9, '0')}`;
}

/** Siembra una rifa (la más nueva va primero en la lista, como en la API). */
export function seedRaffle(
  eventoId: string,
  data: Partial<Pick<MockRaffle, 'nombre' | 'descripcion' | 'fecha' | 'estado'>> = {},
): MockRaffle {
  const event = getEventMock(eventoId);
  const raffle: MockRaffle = {
    id: uuid(1),
    eventoId,
    nombre: data.nombre ?? 'Rifa de cierre',
    descripcion: data.descripcion ?? null,
    fecha: data.fecha ?? event?.eventDate ?? '2026-12-20',
    estado: data.estado ?? 'borrador',
  };
  raffles.unshift(raffle);
  return raffle;
}

/** Siembra un premio al final del orden de la rifa. */
export function seedPrize(
  raffleId: string,
  nombre: string,
  cantidad: number,
  options: { foto?: boolean } = {},
): MockPrize {
  const prize: MockPrize = {
    id: uuid(2),
    raffleId,
    nombre,
    cantidad,
    orden: prizesOf(raffleId).length + 1,
  };
  prizes.push(prize);
  if (options.foto) photoVersion.set(prize.id, 1);
  return prize;
}

export function getMockRaffle(id: string): MockRaffle | undefined {
  return raffles.find((item) => item.id === id);
}

function prizesOf(raffleId: string): MockPrize[] {
  return prizes.filter((item) => item.raffleId === raffleId).sort((a, b) => a.orden - b.orden);
}

function toPremio(prize: MockPrize): Premio {
  const version = photoVersion.get(prize.id);
  return {
    id: prize.id,
    nombre: prize.nombre,
    cantidad: prize.cantidad,
    orden: prize.orden,
    fotoUrl: version ? `/api/premios/${prize.id}/foto?v=${version}` : null,
  };
}

function toRifa(raffle: MockRaffle): Rifa {
  const own = prizesOf(raffle.id);
  return {
    id: raffle.id,
    nombre: raffle.nombre,
    descripcion: raffle.descripcion,
    fecha: raffle.fecha,
    estado: raffle.estado,
    premios: own.length,
    lugares: own.reduce((sum, item) => sum + item.cantidad, 0),
  };
}

const unauthorized = () => HttpResponse.json(unauthorizedBody, { status: 401, headers });
const closed = () => HttpResponse.json(raffleClosedBody, { status: 409, headers });
const raffleGone = () => HttpResponse.json(raffleNotFoundBody, { status: 404, headers });
const prizeGone = () => HttpResponse.json(prizeNotFoundBody, { status: 404, headers });

function compact(raffleId: string): void {
  prizesOf(raffleId).forEach((item, index) => {
    item.orden = index + 1;
  });
}

// --- Handlers -------------------------------------------------------------------

export const listRafflesHandler = http.get('/api/eventos/:eventoId/rifas', ({ params }) => {
  if (!sessionOpen) return unauthorized();
  const eventoId = String(params.eventoId);
  if (!getEventMock(eventoId))
    return HttpResponse.json(eventNotFoundBody, { status: 404, headers });
  return ok(200, 'Rifas', 'Rifas del evento.', {
    rifas: raffles.filter((item) => item.eventoId === eventoId).map(toRifa),
  });
});

export const createRaffleHandler = http.post(
  '/api/eventos/:eventoId/rifas',
  async ({ params, request }) => {
    if (!sessionOpen) return unauthorized();
    const eventoId = String(params.eventoId);
    const event = getEventMock(eventoId);
    if (!event) return HttpResponse.json(eventNotFoundBody, { status: 404, headers });
    const body = (await request.json()) as Record<string, unknown>;
    const nombre = typeof body.nombre === 'string' ? body.nombre.trim() : '';
    if (nombre.length < 3 || nombre.length > 120) {
      return invalid('nombre', 'Escribí el nombre de la rifa (3 a 120 caracteres).');
    }
    const raffle = seedRaffle(eventoId, {
      nombre,
      descripcion:
        typeof body.descripcion === 'string' && body.descripcion.trim() !== ''
          ? body.descripcion.trim()
          : null,
      fecha: typeof body.fecha === 'string' ? body.fecha : event.eventDate,
    });
    return ok(201, 'Rifa creada', 'La rifa quedó en borrador.', { rifa: toRifa(raffle) });
  },
);

export const getRaffleHandler = http.get('/api/rifas/:rifaId', ({ params }) => {
  if (!sessionOpen) return unauthorized();
  const raffle = getMockRaffle(String(params.rifaId));
  if (!raffle) return raffleGone();
  const event = getEventMock(raffle.eventoId);
  const own = prizesOf(raffle.id);
  return ok(200, 'Rifa', 'Detalle de la rifa.', {
    rifa: toRifa(raffle),
    evento: {
      id: raffle.eventoId,
      nombre: event?.name ?? 'Evento',
      fecha: event?.eventDate ?? raffle.fecha,
      slug: event?.slug ?? 'evento',
    },
    premios: own.map(toPremio),
    resumen: {
      premios: own.length,
      lugares: own.reduce((sum, item) => sum + item.cantidad, 0),
      elegibles: MOCK_ELEGIBLES,
    },
  });
});

export const updateRaffleHandler = http.patch('/api/rifas/:rifaId', async ({ params, request }) => {
  if (!sessionOpen) return unauthorized();
  const raffle = getMockRaffle(String(params.rifaId));
  if (!raffle) return raffleGone();
  if (raffle.estado === 'cerrada') return closed();
  const result = editarRifa(await request.json(), raffle);
  if (result.error) return invalid(result.error.path, result.error.message);
  return ok(200, 'Rifa guardada', 'Los cambios quedaron guardados.', { rifa: toRifa(raffle) });
});

export const setRaffleStateHandler = http.put(
  '/api/rifas/:rifaId/estado',
  async ({ params, request }) => {
    if (!sessionOpen) return unauthorized();
    const raffle = getMockRaffle(String(params.rifaId));
    if (!raffle) return raffleGone();
    const { estado } = (await request.json()) as { estado?: unknown };
    if (estado !== 'borrador' && estado !== 'abierta' && estado !== 'cerrada') {
      return invalid('estado', 'El estado tiene que ser borrador, abierta o cerrada.');
    }
    raffle.estado = estado;
    return ok(200, 'Estado actualizado', `La rifa quedó ${estado}.`, { rifa: toRifa(raffle) });
  },
);

export const deleteRaffleHandler = http.delete('/api/rifas/:rifaId', ({ params }) => {
  if (!sessionOpen) return unauthorized();
  const raffle = getMockRaffle(String(params.rifaId));
  if (!raffle) return raffleGone();
  if (raffle.estado === 'cerrada') return closed();
  raffles = raffles.filter((item) => item.id !== raffle.id);
  prizes = prizes.filter((item) => item.raffleId !== raffle.id);
  return ok(200, 'Rifa eliminada', 'La rifa se eliminó con su inventario.', null);
});

export const createPrizeHandler = http.post(
  '/api/rifas/:rifaId/premios',
  async ({ params, request }) => {
    if (!sessionOpen) return unauthorized();
    const raffle = getMockRaffle(String(params.rifaId));
    if (!raffle) return raffleGone();
    if (raffle.estado === 'cerrada') return closed();
    const result = crearPremio(await request.json());
    if (result.error) return invalid(result.error.path, result.error.message);
    const prize = seedPrize(raffle.id, result.value.nombre, result.value.cantidad);
    return ok(201, 'Premio agregado', 'El premio quedó al final del orden.', {
      premio: toPremio(prize),
    });
  },
);

export const updatePrizeHandler = http.patch(
  '/api/premios/:premioId',
  async ({ params, request }) => {
    if (!sessionOpen) return unauthorized();
    const prize = prizes.find((item) => item.id === String(params.premioId));
    if (!prize) return prizeGone();
    const raffle = getMockRaffle(prize.raffleId);
    if (raffle?.estado === 'cerrada') return closed();
    const result = editarPremio(await request.json(), prize);
    if (result.error) return invalid(result.error.path, result.error.message);
    return ok(200, 'Premio guardado', 'Los cambios quedaron guardados.', {
      premio: toPremio(prize),
    });
  },
);

export const deletePrizeHandler = http.delete('/api/premios/:premioId', ({ params }) => {
  if (!sessionOpen) return unauthorized();
  const prize = prizes.find((item) => item.id === String(params.premioId));
  if (!prize) return prizeGone();
  if (getMockRaffle(prize.raffleId)?.estado === 'cerrada') return closed();
  prizes = prizes.filter((item) => item.id !== prize.id);
  photoVersion.delete(prize.id);
  compact(prize.raffleId);
  return ok(200, 'Premio eliminado', 'El premio se quitó del inventario.', null);
});

/** Pedidos de reordenamiento recibidos (las pruebas verifican que se manda el orden completo). */
export const orderRequests: string[][] = [];

export const reorderPrizesHandler = http.put(
  '/api/rifas/:rifaId/premios/orden',
  async ({ params, request }) => {
    if (!sessionOpen) return unauthorized();
    const raffle = getMockRaffle(String(params.rifaId));
    if (!raffle) return raffleGone();
    if (raffle.estado === 'cerrada') return closed();
    const { premioIds } = (await request.json()) as { premioIds?: unknown };
    const own = prizesOf(raffle.id);
    const ids = Array.isArray(premioIds) ? premioIds.map(String) : [];
    orderRequests.push(ids);
    const exact =
      ids.length === own.length &&
      new Set(ids).size === ids.length &&
      own.every((item) => ids.includes(item.id));
    if (!exact)
      return invalid('premioIds', 'Mandá exactamente los premios de la rifa, sin repetir ninguno.');
    ids.forEach((id, index) => {
      const prize = own.find((item) => item.id === id);
      if (prize) prize.orden = index + 1;
    });
    return ok(200, 'Orden guardado', 'El orden quedó guardado.', {
      premios: prizesOf(raffle.id).map(toPremio),
    });
  },
);

const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

export const uploadPrizePhotoHandler = http.put(
  '/api/premios/:premioId/foto',
  async ({ params, request }) => {
    if (!sessionOpen) return unauthorized();
    const prize = prizes.find((item) => item.id === String(params.premioId));
    if (!prize) return prizeGone();
    if (getMockRaffle(prize.raffleId)?.estado === 'cerrada') return closed();
    const form = await request.formData().catch(() => null);
    const file = form?.get('foto');
    if (typeof file !== 'object' || file === null || !('type' in file))
      return invalid('foto', 'Subí una foto JPEG, PNG o WebP en el campo foto.');
    if (!PHOTO_TYPES.includes(file.type)) {
      return HttpResponse.json(unsupportedPhotoBody, { status: 415, headers });
    }
    photoVersion.set(prize.id, (photoVersion.get(prize.id) ?? 0) + 1);
    return ok(200, 'Foto guardada', 'La foto quedó guardada.', { premio: toPremio(prize) });
  },
);

export const deletePrizePhotoHandler = http.delete('/api/premios/:premioId/foto', ({ params }) => {
  if (!sessionOpen) return unauthorized();
  const prize = prizes.find((item) => item.id === String(params.premioId));
  if (!prize) return prizeGone();
  if (getMockRaffle(prize.raffleId)?.estado === 'cerrada') return closed();
  photoVersion.delete(prize.id);
  return ok(200, 'Foto eliminada', 'El premio quedó sin foto.', { premio: toPremio(prize) });
});

export const prizePhotoHandler = http.get('/api/premios/:premioId/foto', ({ params }) => {
  if (!photoVersion.has(String(params.premioId))) {
    return HttpResponse.json(
      {
        message: 'Subí una foto para este premio.',
        data: null,
        title: 'El premio no tiene foto',
        success: false,
        statusCode: 404,
      },
      { status: 404, headers },
    );
  }
  return new HttpResponse(
    '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><rect width="100%" height="100%" fill="#005895"/></svg>',
    { headers: { 'Content-Type': 'image/svg+xml' } },
  );
});

export const rafflesHandlers = [
  listRafflesHandler,
  createRaffleHandler,
  getRaffleHandler,
  updateRaffleHandler,
  setRaffleStateHandler,
  deleteRaffleHandler,
  createPrizeHandler,
  updatePrizeHandler,
  deletePrizeHandler,
  reorderPrizesHandler,
  uploadPrizePhotoHandler,
  deletePrizePhotoHandler,
  prizePhotoHandler,
];
