import { http, HttpResponse } from 'msw';

import { getEventMock } from '@/mocks/handlers/events.handlers';
import { headers } from '@/mocks/handlers/participants.handlers';
import {
  crearPremio,
  editarPremio,
  editarSorteo,
  type MockBlock,
  type MockPrize,
  type MockSlot,
  type MockRaffle,
} from '@/mocks/handlers/raffles.validators';
import {
  addSlotsBodySchema,
  blockModeBodySchema,
  importPrizesBodySchema,
  splitBodySchema,
} from '@/schemas/raffles/raffles.schema';
import type { Premio, Sorteo } from '@/types/raffles/raffles.type';

/**
 * Handlers de sorteos e inventario (feature 4, fase 1), con los ejemplos de
 * `docs/api/contratos.md#feature-4-fase-1-sorteos-e-inventario`. Todo en memoria:
 * - sorteos por evento (el más nuevo primero), alta con la fecha del evento por defecto, edición,
 *   estado (idempotente) y baja;
 * - premios con orden 1..n, recompactado al borrar, y `PUT .../orden` que exige exactamente los
 *   premios del sorteo (`400` en `premioIds`);
 * - foto: `PUT` (`415` si no es JPEG, PNG o WebP), `DELETE` y `GET` (una imagen de mentira);
 * - un sorteo `cerrado` responde `409 El sorteo está cerrado` a todo cambio de datos o inventario.
 */

export const MOCK_ELEGIBLES = 87;
let elegibles = MOCK_ELEGIBLES;

/** Cambia los elegibles del mock (para probar el aviso de bloques con más lugares que elegibles). */
export function setMockElegibles(value: number): void {
  elegibles = value;
}

export const raffleClosedBody = {
  message: 'Volvé a abrirlo para cambiar el inventario.',
  data: null,
  title: 'El sorteo está cerrado',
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
  title: 'Sorteo no encontrada',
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
let blocks: MockBlock[] = [];
let slots: MockSlot[] = [];
let seq = 0;
let sessionOpen = true;
/** Fotos de los premios (por id): se mantiene aparte para que `fotoUrl` cambie con cada subida. */
const photoVersion = new Map<string, number>();

export function resetRafflesMock(): void {
  raffles = [];
  prizes = [];
  blocks = [];
  slots = [];
  elegibles = MOCK_ELEGIBLES;
  seq = 0;
  sessionOpen = true;
  photoVersion.clear();
  orderRequests.length = 0;
  blockRequests.length = 0;
  winners = [];
  drawRequests.length = 0;
  annulRequests.length = 0;
  drawLost = false;
}

/** Simula que venció la sesión del Admin (todas las rutas responden 401). */
export function setRafflesSessionOpen(open: boolean): void {
  sessionOpen = open;
}

function uuid(kind: number): string {
  seq += 1;
  return `00000000-0000-4000-8000-${String(kind).padStart(3, '0')}${String(seq).padStart(9, '0')}`;
}

/** Siembra un sorteo (el más nuevo va primero en la lista, como en la API). */
export function seedRaffle(
  eventoId: string,
  data: Partial<Pick<MockRaffle, 'nombre' | 'descripcion' | 'fecha' | 'estado'>> = {},
): MockRaffle {
  const event = getEventMock(eventoId);
  const raffle: MockRaffle = {
    id: uuid(1),
    eventoId,
    nombre: data.nombre ?? 'Sorteo de cierre',
    descripcion: data.descripcion ?? null,
    fecha: data.fecha ?? event?.eventDate ?? '2026-12-20',
    estado: data.estado ?? 'borrador',
  };
  raffles.unshift(raffle);
  return raffle;
}

/** Siembra un premio al final del orden del sorteo. */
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
  addSlots(raffleId, prize.id, cantidad);
  if (options.foto) photoVersion.set(prize.id, 1);
  return prize;
}

function addSlots(raffleId: string, prizeId: string, count: number): void {
  for (let index = 0; index < count; index += 1) {
    slots.push({ id: uuid(3), raffleId, prizeId, blockId: null });
  }
}

/** Siembra un bloque al final (pendiente o sorteado), con lugares ya repartidos si se pide. */
export function seedBlock(
  raffleId: string,
  options: {
    estado?: 'pendiente' | 'sorteado';
    lugares?: Array<[prizeId: string, count: number]>;
    modo?: 'completo' | 'uno-a-uno' | 'cinco-a-cinco';
  } = {},
): MockBlock {
  const block: MockBlock = {
    id: uuid(4),
    raffleId,
    position: blocksOf(raffleId).length + 1,
    estado: options.estado ?? 'pendiente',
    modo: options.modo ?? 'completo',
  };
  blocks.push(block);
  for (const [prizeId, count] of options.lugares ?? []) {
    let left = count;
    for (const slot of slots) {
      if (left > 0 && slot.prizeId === prizeId && slot.blockId === null) {
        slot.blockId = block.id;
        left -= 1;
      }
    }
  }
  return block;
}

export function getMockBlocks(raffleId: string): MockBlock[] {
  return blocksOf(raffleId);
}

function blocksOf(raffleId: string): MockBlock[] {
  return blocks
    .filter((item) => item.raffleId === raffleId)
    .sort((a, b) => a.position - b.position);
}

/** Los lugares de un bloque (o sin asignar con `null`), agrupados por el orden del inventario. */
function slotsIn(raffleId: string, blockId: string | null): MockSlot[] {
  const order = new Map(prizesOf(raffleId).map((item) => [item.id, item.orden]));
  return slots
    .filter((item) => item.raffleId === raffleId && item.blockId === blockId)
    .sort((a, b) => (order.get(a.prizeId) ?? 0) - (order.get(b.prizeId) ?? 0));
}

export function getMockRaffle(id: string): MockRaffle | undefined {
  return raffles.find((item) => item.id === id);
}

function prizesOf(raffleId: string): MockPrize[] {
  return prizes.filter((item) => item.raffleId === raffleId).sort((a, b) => a.orden - b.orden);
}

function toPremio(prize: MockPrize): Premio {
  const version = photoVersion.get(prize.id);
  const own = slots.filter((item) => item.prizeId === prize.id);
  const inBlocks = own.filter((item) => item.blockId !== null).length;
  return {
    enBloques: inBlocks,
    libres: own.length - inBlocks,
    id: prize.id,
    nombre: prize.nombre,
    cantidad: prize.cantidad,
    orden: prize.orden,
    fotoUrl: version ? `/api/premios/${prize.id}/foto?v=${version}` : null,
  };
}

function toSorteo(raffle: MockRaffle): Sorteo {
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

export const listRafflesHandler = http.get('/api/eventos/:eventoId/sorteos', ({ params }) => {
  if (!sessionOpen) return unauthorized();
  const eventoId = String(params.eventoId);
  if (!getEventMock(eventoId))
    return HttpResponse.json(eventNotFoundBody, { status: 404, headers });
  return ok(200, 'Sorteos', 'Sorteos del evento.', {
    sorteos: raffles.filter((item) => item.eventoId === eventoId).map(toSorteo),
  });
});

export const createRaffleHandler = http.post(
  '/api/eventos/:eventoId/sorteos',
  async ({ params, request }) => {
    if (!sessionOpen) return unauthorized();
    const eventoId = String(params.eventoId);
    const event = getEventMock(eventoId);
    if (!event) return HttpResponse.json(eventNotFoundBody, { status: 404, headers });
    const body = (await request.json()) as Record<string, unknown>;
    const nombre = typeof body.nombre === 'string' ? body.nombre.trim() : '';
    if (nombre.length < 3 || nombre.length > 120) {
      return invalid('nombre', 'Escribí el nombre del sorteo (3 a 120 caracteres).');
    }
    const raffle = seedRaffle(eventoId, {
      nombre,
      descripcion:
        typeof body.descripcion === 'string' && body.descripcion.trim() !== ''
          ? body.descripcion.trim()
          : null,
      fecha: typeof body.fecha === 'string' ? body.fecha : event.eventDate,
    });
    return ok(201, 'Sorteo creado', 'El sorteo quedó en borrador.', { sorteo: toSorteo(raffle) });
  },
);

function toDetail(raffle: MockRaffle) {
  const event = getEventMock(raffle.eventoId);
  const own = prizesOf(raffle.id);
  const ownBlocks = blocksOf(raffle.id);
  const firstPending = ownBlocks.find((item) => item.estado === 'pendiente');
  const free = slotsIn(raffle.id, null);
  return {
    sorteo: toSorteo(raffle),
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
      elegibles,
      bloques: ownBlocks.length,
      sorteados: ownBlocks.filter((item) => item.estado === 'sorteado').length,
      sinAsignar: free.length,
    },
    bloques: ownBlocks.map((item, index) => ({
      id: item.id,
      numero: index + 1,
      estado: item.estado,
      sorteadoEn: item.estado === 'sorteado' ? '2026-12-20T21:00:00.000Z' : null,
      lugares: slotsIn(raffle.id, item.id).map((slot) => ({ id: slot.id, premioId: slot.prizeId })),
      siguiente: item.id === firstPending?.id,
      modo: item.modo ?? 'completo',
      ganadores: toGanadores(item),
    })),
    sinAsignar: free.map((slot) => ({ id: slot.id, premioId: slot.prizeId })),
  };
}

export const getRaffleHandler = http.get('/api/sorteos/:sorteoId', ({ params }) => {
  if (!sessionOpen) return unauthorized();
  const raffle = getMockRaffle(String(params.sorteoId));
  if (!raffle) return raffleGone();
  return ok(200, 'Sorteo', 'Detalle del sorteo.', toDetail(raffle));
});

export const updateRaffleHandler = http.patch(
  '/api/sorteos/:sorteoId',
  async ({ params, request }) => {
    if (!sessionOpen) return unauthorized();
    const raffle = getMockRaffle(String(params.sorteoId));
    if (!raffle) return raffleGone();
    if (raffle.estado === 'cerrado') return closed();
    const result = editarSorteo(await request.json(), raffle);
    if (result.error) return invalid(result.error.path, result.error.message);
    return ok(200, 'Sorteo guardado', 'Los cambios quedaron guardados.', {
      sorteo: toSorteo(raffle),
    });
  },
);

export const setRaffleStateHandler = http.put(
  '/api/sorteos/:sorteoId/estado',
  async ({ params, request }) => {
    if (!sessionOpen) return unauthorized();
    const raffle = getMockRaffle(String(params.sorteoId));
    if (!raffle) return raffleGone();
    const { estado } = (await request.json()) as { estado?: unknown };
    if (estado !== 'borrador' && estado !== 'abierto' && estado !== 'cerrado') {
      return invalid('estado', 'El estado tiene que ser borrador, abierto o cerrado.');
    }
    raffle.estado = estado;
    return ok(200, 'Estado actualizado', `El sorteo quedó ${estado}.`, {
      sorteo: toSorteo(raffle),
    });
  },
);

export const deleteRaffleHandler = http.delete('/api/sorteos/:sorteoId', ({ params }) => {
  if (!sessionOpen) return unauthorized();
  const raffle = getMockRaffle(String(params.sorteoId));
  if (!raffle) return raffleGone();
  if (raffle.estado === 'cerrado') return closed();
  raffles = raffles.filter((item) => item.id !== raffle.id);
  prizes = prizes.filter((item) => item.raffleId !== raffle.id);
  blocks = blocks.filter((item) => item.raffleId !== raffle.id);
  slots = slots.filter((item) => item.raffleId !== raffle.id);
  return ok(200, 'Sorteo eliminado', 'El sorteo se eliminó con su inventario.', null);
});

export const createPrizeHandler = http.post(
  '/api/sorteos/:sorteoId/premios',
  async ({ params, request }) => {
    if (!sessionOpen) return unauthorized();
    const raffle = getMockRaffle(String(params.sorteoId));
    if (!raffle) return raffleGone();
    if (raffle.estado === 'cerrado') return closed();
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
    if (raffle?.estado === 'cerrado') return closed();
    const result = editarPremio(await request.json(), { ...prize });
    if (result.error) return invalid(result.error.path, result.error.message);
    const target = result.value.cantidad;
    if (target < prize.cantidad) {
      const free = slots.filter((item) => item.prizeId === prize.id && item.blockId === null);
      const toRemove = prize.cantidad - target;
      if (free.length < toRemove) {
        return conflict(
          'Hay lugares en bloques',
          `Quitá ${toRemove - free.length} lugar(es) de "${prize.nombre}" de los bloques antes de bajar la cantidad.`,
        );
      }
      const drop = new Set(free.slice(0, toRemove).map((item) => item.id));
      slots = slots.filter((item) => !drop.has(item.id));
    } else if (target > prize.cantidad) {
      addSlots(prize.raffleId, prize.id, target - prize.cantidad);
    }
    prize.nombre = result.value.nombre;
    prize.cantidad = target;
    return ok(200, 'Premio guardado', 'Los cambios quedaron guardados.', {
      premio: toPremio(prize),
    });
  },
);

export const deletePrizeHandler = http.delete('/api/premios/:premioId', ({ params }) => {
  if (!sessionOpen) return unauthorized();
  const prize = prizes.find((item) => item.id === String(params.premioId));
  if (!prize) return prizeGone();
  if (getMockRaffle(prize.raffleId)?.estado === 'cerrado') return closed();
  if (
    slots.some(
      (slot) =>
        slot.prizeId === prize.id &&
        blocks.find((item) => item.id === slot.blockId)?.estado === 'sorteado',
    )
  ) {
    return HttpResponse.json(
      {
        message: 'Tiene lugares en un bloque sorteado.',
        data: null,
        title: 'El premio ya se sorteó',
        success: false,
        statusCode: 409,
      },
      { status: 409, headers },
    );
  }
  prizes = prizes.filter((item) => item.id !== prize.id);
  slots = slots.filter((item) => item.prizeId !== prize.id);
  photoVersion.delete(prize.id);
  compact(prize.raffleId);
  return ok(200, 'Premio eliminado', 'El premio se quitó del inventario.', null);
});

/** Pedidos de reordenamiento recibidos (las pruebas verifican que se manda el orden completo). */
export const orderRequests: string[][] = [];

export const reorderPrizesHandler = http.put(
  '/api/sorteos/:sorteoId/premios/orden',
  async ({ params, request }) => {
    if (!sessionOpen) return unauthorized();
    const raffle = getMockRaffle(String(params.sorteoId));
    if (!raffle) return raffleGone();
    if (raffle.estado === 'cerrado') return closed();
    const { premioIds } = (await request.json()) as { premioIds?: unknown };
    const own = prizesOf(raffle.id);
    const ids = Array.isArray(premioIds) ? premioIds.map(String) : [];
    orderRequests.push(ids);
    const exact =
      ids.length === own.length &&
      new Set(ids).size === ids.length &&
      own.every((item) => ids.includes(item.id));
    if (!exact)
      return invalid('premioIds', 'Mandá exactamente los premios del sorteo, sin repetir ninguno.');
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
    if (getMockRaffle(prize.raffleId)?.estado === 'cerrado') return closed();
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
  if (getMockRaffle(prize.raffleId)?.estado === 'cerrado') return closed();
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

// --- Bloques y lugares (fase 2): todas responden con el detalle completo ---------------

const detailOk = (raffle: MockRaffle, title: string, message: string, status = 200) =>
  ok(status, title, message, toDetail(raffle));

function renumber(raffleId: string): void {
  blocksOf(raffleId).forEach((item, index) => {
    item.position = index + 1;
  });
}

function conflict(title: string, message: string) {
  return HttpResponse.json(
    { message, data: null, title, success: false, statusCode: 409 },
    { status: 409, headers },
  );
}

/** Pedidos recibidos a las rutas de bloques y lugares (las pruebas revisan lo que se mandó). */
export const blockRequests: Array<{ route: string; body: unknown }> = [];

export const splitBlocksHandler = http.post(
  '/api/sorteos/:sorteoId/bloques/dividir',
  async ({ params, request }) => {
    if (!sessionOpen) return unauthorized();
    const raffle = getMockRaffle(String(params.sorteoId));
    if (!raffle) return raffleGone();
    if (raffle.estado === 'cerrado') return closed();
    const raw = (await request.json().catch(() => ({}))) as unknown;
    blockRequests.push({ route: 'dividir', body: raw });
    const parsed = splitBodySchema.safeParse(raw);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return invalid(
        issue?.path.join('.') || 'escalones',
        issue?.message ?? 'Mandá los escalones y el modo de los sobrantes.',
      );
    }
    const drawnIds = new Set(
      blocksOf(raffle.id)
        .filter(
          (item) => item.estado === 'sorteado' || winners.some((win) => win.blockId === item.id),
        )
        .map((item) => item.id),
    );
    const order = new Map(prizesOf(raffle.id).map((item) => [item.id, item.orden]));
    const toSplit = slots
      .filter(
        (item) => item.raffleId === raffle.id && !(item.blockId && drawnIds.has(item.blockId)),
      )
      .sort((a, b) => (order.get(a.prizeId) ?? 0) - (order.get(b.prizeId) ?? 0));
    if (toSplit.length === 0)
      return conflict(
        'No hay premios para repartir',
        'Agregá premios al inventario antes de armar los bloques.',
      );
    blocks = blocks.filter((item) => item.raffleId !== raffle.id || drawnIds.has(item.id));
    toSplit.forEach((slot) => {
      slot.blockId = null;
    });
    // La cascada: cada escalón arma bloques mientras alcancen los lugares; lo que queda, un bloque.
    let start = 0;
    const makeBlock = (size: number, modo: 'completo' | 'uno-a-uno' | 'cinco-a-cinco') => {
      const block = seedBlock(raffle.id, { modo });
      toSplit.slice(start, start + size).forEach((slot) => {
        slot.blockId = block.id;
      });
      start += size;
    };
    for (const step of parsed.data.escalones) {
      while (toSplit.length - start >= step.tamano) makeBlock(step.tamano, step.modo);
    }
    if (toSplit.length - start > 0) makeBlock(toSplit.length - start, parsed.data.sobrantes);
    return detailOk(raffle, 'Bloques armados', 'Los bloques quedaron armados.');
  },
);

export const createBlockHandler = http.post('/api/sorteos/:sorteoId/bloques', ({ params }) => {
  if (!sessionOpen) return unauthorized();
  const raffle = getMockRaffle(String(params.sorteoId));
  if (!raffle) return raffleGone();
  if (raffle.estado === 'cerrado') return closed();
  blockRequests.push({ route: 'crear', body: null });
  seedBlock(raffle.id);
  return detailOk(raffle, 'Bloque agregado', 'El bloque quedó al final.');
});

export const deleteBlockHandler = http.delete('/api/bloques/:bloqueId', ({ params }) => {
  if (!sessionOpen) return unauthorized();
  const block = blocks.find((item) => item.id === String(params.bloqueId));
  const raffle = block && getMockRaffle(block.raffleId);
  if (!block || !raffle) {
    return HttpResponse.json(
      {
        message: 'Puede que lo hayan eliminado. Actualizá la lista.',
        data: null,
        title: 'Bloque no encontrado',
        success: false,
        statusCode: 404,
      },
      { status: 404, headers },
    );
  }
  if (raffle.estado === 'cerrado') return closed();
  if (block.estado === 'sorteado')
    return conflict(
      'El bloque ya se sorteó',
      'Los lugares de un bloque sorteado no se pueden cambiar.',
    );
  blockRequests.push({ route: 'borrar', body: block.id });
  slots.forEach((slot) => {
    if (slot.blockId === block.id) slot.blockId = null;
  });
  blocks = blocks.filter((item) => item.id !== block.id);
  renumber(raffle.id);
  return detailOk(raffle, 'Bloque eliminado', 'Sus premios volvieron a Sin asignar.');
});

export const reorderBlocksHandler = http.put(
  '/api/sorteos/:sorteoId/bloques/orden',
  async ({ params, request }) => {
    if (!sessionOpen) return unauthorized();
    const raffle = getMockRaffle(String(params.sorteoId));
    if (!raffle) return raffleGone();
    if (raffle.estado === 'cerrado') return closed();
    const { bloqueIds } = (await request.json()) as { bloqueIds?: unknown };
    const ids = Array.isArray(bloqueIds) ? bloqueIds.map(String) : [];
    blockRequests.push({ route: 'orden', body: ids });
    const own = blocksOf(raffle.id);
    const pending = own.filter((item) => item.estado === 'pendiente');
    const exact =
      ids.length === pending.length &&
      new Set(ids).size === ids.length &&
      pending.every((item) => ids.includes(item.id));
    if (!exact) {
      return invalid('bloqueIds', 'Mandá exactamente los bloques pendientes, sin repetir ninguno.');
    }
    const drawn = own.filter((item) => item.estado === 'sorteado');
    [...drawn, ...ids.flatMap((id) => pending.find((item) => item.id === id) ?? [])].forEach(
      (item, index) => {
        item.position = index + 1;
      },
    );
    return detailOk(raffle, 'Orden guardado', 'El orden de los bloques quedó guardado.');
  },
);

export const moveSlotHandler = http.put(
  '/api/lugares/:lugarId/bloque',
  async ({ params, request }) => {
    if (!sessionOpen) return unauthorized();
    const slot = slots.find((item) => item.id === String(params.lugarId));
    const raffle = slot && getMockRaffle(slot.raffleId);
    if (!slot || !raffle) {
      return HttpResponse.json(
        {
          message: 'Puede que lo hayan eliminado. Actualizá la lista.',
          data: null,
          title: 'Lugar no encontrado',
          success: false,
          statusCode: 404,
        },
        { status: 404, headers },
      );
    }
    if (raffle.estado === 'cerrado') return closed();
    const { bloqueId } = (await request.json()) as { bloqueId?: unknown };
    blockRequests.push({ route: 'mover', body: { lugar: slot.id, bloqueId } });
    const target =
      typeof bloqueId === 'string' ? blocks.find((item) => item.id === bloqueId) : null;
    if (typeof bloqueId === 'string' && target?.raffleId !== raffle.id) {
      return HttpResponse.json(
        {
          message: 'Puede que lo hayan eliminado. Actualizá la lista.',
          data: null,
          title: 'Bloque no encontrado',
          success: false,
          statusCode: 404,
        },
        { status: 404, headers },
      );
    }
    const from = blocks.find((item) => item.id === slot.blockId);
    if (from?.estado === 'sorteado' || target?.estado === 'sorteado') {
      return conflict(
        'El bloque ya se sorteó',
        'Los lugares de un bloque sorteado no se pueden cambiar.',
      );
    }
    slot.blockId = target?.id ?? null;
    return detailOk(raffle, 'Lugar movido', 'El lugar quedó en su nuevo bloque.');
  },
);

/** `POST /api/bloques/:id/lugares` (feature 5, fase 4): varios premios de una vez, todo o nada. */
export const addSlotsHandler = http.post(
  '/api/bloques/:bloqueId/lugares',
  async ({ params, request }) => {
    if (!sessionOpen) return unauthorized();
    const block = blocks.find((item) => item.id === String(params.bloqueId));
    const raffle = block && getMockRaffle(block.raffleId);
    if (!block || !raffle) {
      return HttpResponse.json(
        {
          message: 'Puede que lo hayan eliminado. Actualizá la lista.',
          data: null,
          title: 'Bloque no encontrado',
          success: false,
          statusCode: 404,
        },
        { status: 404, headers },
      );
    }
    const body = (await request.json().catch(() => ({}))) as { premios?: unknown };
    blockRequests.push({ route: 'lugares', body });
    const parsed = addSlotsBodySchema.safeParse(body);
    if (!parsed.success) return invalid('premios', 'Mandá los premios y sus cantidades.');
    if (raffle.estado === 'cerrado') return closed();
    if (block.estado === 'sorteado')
      return conflict(
        'El bloque ya se sorteó',
        'Los lugares de un bloque sorteado no se pueden cambiar.',
      );
    if (winners.some((item) => item.blockId === block.id))
      return conflict('El bloque ya empezó a sortearse', 'El bloque ya empezó a sortearse.');
    const wanted = parsed.data.premios;
    for (const item of wanted) {
      if (!prizes.some((prize) => prize.id === item.premioId && prize.raffleId === raffle.id)) {
        return HttpResponse.json(
          {
            message: 'Puede que lo hayan eliminado. Actualizá la lista.',
            data: null,
            title: 'Premio no encontrado',
            success: false,
            statusCode: 404,
          },
          { status: 404, headers },
        );
      }
    }
    for (const item of wanted) {
      const free = slots.filter(
        (slot) => slot.prizeId === item.premioId && slot.blockId === null,
      ).length;
      if (item.cantidad > free) {
        const name = prizes.find((prize) => prize.id === item.premioId)?.nombre ?? 'Premio';
        return conflict('No alcanzan los premios', `De "${name}" quedan ${free} sin asignar.`);
      }
    }
    let total = 0;
    for (const item of wanted) {
      let left = item.cantidad;
      for (const slot of slots) {
        if (left > 0 && slot.prizeId === item.premioId && slot.blockId === null) {
          slot.blockId = block.id;
          left -= 1;
          total += 1;
        }
      }
    }
    return detailOk(
      raffle,
      'Premios agregados',
      `Agregamos ${total} ${total === 1 ? 'premio' : 'premios'} al bloque.`,
    );
  },
);

export const deleteSlotHandler = http.delete('/api/lugares/:lugarId', ({ params }) => {
  if (!sessionOpen) return unauthorized();
  const slot = slots.find((item) => item.id === String(params.lugarId));
  const raffle = slot && getMockRaffle(slot.raffleId);
  if (!slot || !raffle) {
    return HttpResponse.json(
      {
        message: 'Puede que lo hayan eliminado. Actualizá la lista.',
        data: null,
        title: 'Lugar no encontrado',
        success: false,
        statusCode: 404,
      },
      { status: 404, headers },
    );
  }
  if (raffle.estado === 'cerrado') return closed();
  if (slot.blockId !== null)
    return conflict(
      'Sacalo del bloque primero',
      'Solo se puede eliminar un lugar que no está en un bloque.',
    );
  blockRequests.push({ route: 'quitar-lugar', body: slot.id });
  slots = slots.filter((item) => item.id !== slot.id);
  const prize = prizes.find((item) => item.id === slot.prizeId);
  if (prize) {
    prize.cantidad -= 1;
    if (prize.cantidad === 0) {
      prizes = prizes.filter((item) => item.id !== prize.id);
      photoVersion.delete(prize.id);
      compact(raffle.id);
    }
  }
  return detailOk(raffle, 'Lugar eliminado', 'Se quitó del inventario.');
});

// --- Sorteo (fase 3) ----------------------------------------------------------------------
// El mock no elige nada al azar: reparte siempre igual (la prueba necesita saber qué sale). El
// backend real es quien sortea con `crypto.randomInt`.

interface MockWinner {
  blockId: string;
  slotId: string;
  prizeId: string;
  orden: number;
  boleto: number;
  nombre: string;
  /** El participante del evento que ganó (`GET /eventos/:id/ganadores`). */
  participantId: string;
}

let winners: MockWinner[] = [];
let drawLost = false;

/** Pedidos de `POST /api/bloques/:id/sortear` (una prueba revisa que no se manden dos). */
export const drawRequests: string[] = [];

/** El próximo `sortear` guarda el resultado pero la respuesta "se pierde" (error de red). */
export function setMockDrawLost(value: boolean): void {
  drawLost = value;
}

const NAMES = [
  'Ana Torres',
  'Luis Hernández',
  'María López',
  'Carlos Ramírez',
  'Sofía Martínez',
  'Jorge Castillo',
  'Valeria Gómez',
  'Diego Flores',
  'Fernanda Ruiz',
  'Ricardo Medina',
  'Paola Sánchez',
  'Andrés Vega',
];

/** Los ganadores de un bloque sorteado (si no se sortearon por la API, se inventan los guardados). */
function winnersOf(block: MockBlock): MockWinner[] {
  const own = winners.filter((item) => item.blockId === block.id);
  if (block.estado !== 'sorteado' || own.length > 0) return own.sort((a, b) => a.orden - b.orden);
  recordWinners(block, slotsIn(block.raffleId, block.id));
  return winners.filter((item) => item.blockId === block.id).sort((a, b) => a.orden - b.orden);
}

function recordWinners(block: MockBlock, blockSlots: MockSlot[]): void {
  blockSlots.forEach((slot, index) => {
    const count = winners.length;
    winners.push({
      blockId: block.id,
      slotId: slot.id,
      prizeId: slot.prizeId,
      orden: index + 1,
      boleto: ((count * 37 + 46) % 400) + 1,
      nombre: `${NAMES[count % NAMES.length] ?? 'Ganador'}${count >= NAMES.length ? ` ${Math.floor(count / NAMES.length) + 1}` : ''}`,
      participantId: `00000000-0000-4000-a000-${String(count + 1).padStart(12, '0')}`,
    });
  });
}

function toGanadores(block: MockBlock) {
  return winnersOf(block).map((item) => {
    const prize = prizes.find((candidate) => candidate.id === item.prizeId);
    return {
      orden: item.orden,
      boleto: item.boleto,
      nombre: item.nombre,
      premio: {
        id: item.prizeId,
        nombre: prize?.nombre ?? 'Premio',
        fotoUrl: prize ? toPremio(prize).fotoUrl : null,
      },
    };
  });
}

function winnersCount(raffleId: string): number {
  return blocksOf(raffleId).reduce((sum, item) => sum + winnersOf(item).length, 0);
}

/** El boleto más alto del evento en el mock: define los rodillos (#047 = 3). */
export const MOCK_MAX_TICKET = 400;

/** El próximo lugar sin ganador de un bloque 1 a 1 no terminado; `null` en los demás. */
function nextPrize(block: MockBlock) {
  if (block.modo !== 'uno-a-uno' || block.estado === 'sorteado') return null;
  const all = slotsIn(block.raffleId, block.id);
  const next = all.find((slot) => !winners.some((winner) => winner.slotId === slot.id));
  const prize = next && prizes.find((candidate) => candidate.id === next.prizeId);
  if (!next || !prize) return null;
  return {
    lugarId: next.id,
    premio: { id: prize.id, nombre: prize.nombre, fotoUrl: toPremio(prize).fotoUrl },
    numero:
      all.length - all.filter((slot) => !winners.some((w) => w.slotId === slot.id)).length + 1,
    total: all.length,
  };
}

/** La próxima tirada de un bloque 5 a 5 no terminado; `null` en los demás. No adelanta premios. */
function nextRound(block: MockBlock) {
  if (block.modo !== 'cinco-a-cinco' || block.estado === 'sorteado') return null;
  const places = slotsIn(block.raffleId, block.id).length;
  const won = winners.filter((item) => item.blockId === block.id).length;
  const left = places - won;
  if (left <= 0) return null;
  return {
    numero: Math.floor(won / 5) + 1,
    total: Math.ceil(places / 5),
    cantidad: Math.min(5, left),
  };
}

function toDrawScreen(raffle: MockRaffle) {
  const event = getEventMock(raffle.eventoId);
  const ownBlocks = blocksOf(raffle.id);
  const firstPending = ownBlocks.find((item) => item.estado === 'pendiente');
  const pendingIds = new Set(
    ownBlocks.filter((item) => item.estado === 'pendiente').map((item) => item.id),
  );
  const pendingSlots = slots.filter(
    (item) =>
      item.blockId !== null &&
      pendingIds.has(item.blockId) &&
      !winners.some((winner) => winner.slotId === item.id),
  ).length;
  const won = winnersCount(raffle.id);
  return {
    sorteo: {
      id: raffle.id,
      nombre: raffle.nombre,
      fecha: raffle.fecha,
      estado: raffle.estado,
    },
    evento: { id: raffle.eventoId, nombre: event?.name ?? 'Evento' },
    elegibles,
    boletoMaximo: MOCK_MAX_TICKET,
    premiosPorSortear: pendingSlots,
    ganadoresTotal: won,
    bloques: ownBlocks.map((item, index) => {
      const grouped = new Map<string, number>();
      for (const slot of slotsIn(raffle.id, item.id)) {
        grouped.set(slot.prizeId, (grouped.get(slot.prizeId) ?? 0) + 1);
      }
      const own = winnersOf(item);
      const fromWinners = new Map<string, number>();
      for (const winner of own) {
        fromWinners.set(winner.prizeId, (fromWinners.get(winner.prizeId) ?? 0) + 1);
      }
      const source = item.estado === 'sorteado' ? fromWinners : grouped;
      return {
        id: item.id,
        numero: index + 1,
        estado: item.estado,
        sorteadoEn: item.estado === 'sorteado' ? '2026-12-20T21:00:00.000Z' : null,
        siguiente: item.id === firstPending?.id,
        modo: item.modo ?? 'completo',
        siguientePremio: nextPrize(item),
        siguienteTirada: nextRound(item),
        premios: prizesOf(raffle.id)
          .filter((prize) => source.has(prize.id))
          .map((prize) => ({
            premioId: prize.id,
            nombre: prize.nombre,
            fotoUrl: toPremio(prize).fotoUrl,
            cantidad: source.get(prize.id) ?? 0,
          })),
        ganadores: toGanadores(item),
      };
    }),
  };
}

export const getDrawScreenHandler = http.get('/api/sorteos/:sorteoId/tombola', ({ params }) => {
  if (!sessionOpen) return unauthorized();
  const raffle = getMockRaffle(String(params.sorteoId));
  if (!raffle) return raffleGone();
  return ok(200, 'Tómbola', 'Datos de la tómbola.', toDrawScreen(raffle));
});

function pushOneWinner(block: MockBlock, slot: MockSlot, orden: number): void {
  const count = winners.length;
  winners.push({
    blockId: block.id,
    slotId: slot.id,
    prizeId: slot.prizeId,
    orden,
    boleto: ((count * 37 + 46) % MOCK_MAX_TICKET) + 1,
    nombre: `${NAMES[count % NAMES.length] ?? 'Ganador'}${count >= NAMES.length ? ` ${Math.floor(count / NAMES.length) + 1}` : ''}`,
    participantId: `00000000-0000-4000-a000-${String(count + 1).padStart(12, '0')}`,
  });
}

/** Deja un bloque 1 a 1 a medias: ya salieron los primeros `count` premios (en el orden del inventario). */
export function seedOneByOneProgress(block: MockBlock, count: number): void {
  slotsIn(block.raffleId, block.id)
    .slice(0, count)
    .forEach((slot, index) => pushOneWinner(block, slot, index + 1));
  elegibles -= count;
}

/**
 * Una tirada 5 a 5: toma los siguientes `min(5, restantes)` lugares sin ganador, en el orden del
 * inventario, y los reparte entre los ganadores. El mock no usa el azar: el ganador `i` se lleva el
 * lugar `(i + 1) % cantidad` (así una prueba ve que el premio sale del ganador y no del orden).
 */
function drawFive(block: MockBlock, blockSlots: MockSlot[], raffle: MockRaffle) {
  const own = winners.filter((item) => item.blockId === block.id);
  const pending = blockSlots.filter((slot) => !own.some((item) => item.slotId === slot.id));
  const take = pending.slice(0, 5);
  if (take.length === 0)
    return conflict('El bloque ya se sorteó', 'Anulá el sorteo del bloque para repetirlo.');
  if (elegibles < take.length) {
    return HttpResponse.json(
      {
        message: `Hay ${take.length} premios y solo ${elegibles} participantes elegibles.`,
        data: { premios: take.length, elegibles },
        title: 'Faltan participantes',
        success: false,
        statusCode: 409,
      },
      { status: 409, headers },
    );
  }
  take.forEach((_, index) => {
    const slot = take[(index + 1) % take.length];
    if (slot) pushOneWinner(block, slot, own.length + index + 1);
  });
  elegibles -= take.length;
  const remaining = pending.length - take.length;
  if (remaining === 0) block.estado = 'sorteado';
  const numero = blocksOf(raffle.id).findIndex((item) => item.id === block.id) + 1;
  const fresh = toGanadores(block).filter((item) => item.orden > own.length);
  if (drawLost) {
    drawLost = false;
    return HttpResponse.error();
  }
  return ok(200, 'Tirada sorteada', `Sorteamos una tirada del bloque ${numero}.`, {
    bloque: { id: block.id, numero, sorteadoEn: '2026-12-20T21:00:00.000Z' },
    ganadores: fresh,
    elegibles,
    terminado: remaining === 0,
    restantes: remaining,
  });
}

/** Cuántas tiradas 1 a 1 se pueden hacer todavía (las pruebas fuerzan "sin elegibles" con 0). */
function drawOne(block: MockBlock, blockSlots: MockSlot[], raffle: MockRaffle) {
  if (elegibles < 1) return conflict('No hay elegibles', 'No quedan participantes elegibles.');
  const own = winners.filter((item) => item.blockId === block.id);
  const slot = blockSlots.find((candidate) => !own.some((item) => item.slotId === candidate.id));
  if (!slot)
    return conflict('El bloque ya se sorteó', 'Anulá el sorteo del bloque para repetirlo.');
  pushOneWinner(block, slot, own.length + 1);
  elegibles -= 1;
  const remaining = blockSlots.length - own.length - 1;
  if (remaining === 0) block.estado = 'sorteado';
  const numero = blocksOf(raffle.id).findIndex((item) => item.id === block.id) + 1;
  const lastWinner = winners[winners.length - 1];
  const ganador = toGanadores(block).find((item) => item.orden === lastWinner?.orden);
  if (drawLost) {
    drawLost = false;
    return HttpResponse.error();
  }
  return ok(200, 'Premio sorteado', `Sorteamos un premio del bloque ${numero}.`, {
    bloque: { id: block.id, numero, sorteadoEn: '2026-12-20T21:00:00.000Z' },
    ganadores: ganador ? [ganador] : [],
    elegibles,
    terminado: remaining === 0,
    restantes: remaining,
  });
}

export const drawBlockHandler = http.post('/api/bloques/:bloqueId/sortear', ({ params }) => {
  if (!sessionOpen) return unauthorized();
  const block = blocks.find((item) => item.id === String(params.bloqueId));
  const raffle = block && getMockRaffle(block.raffleId);
  if (!block || !raffle) {
    return HttpResponse.json(
      {
        message: 'Puede que lo hayan eliminado. Actualizá la lista.',
        data: null,
        title: 'Bloque no encontrado',
        success: false,
        statusCode: 404,
      },
      { status: 404, headers },
    );
  }
  drawRequests.push(block.id);
  if (raffle.estado !== 'abierto')
    return conflict('El sorteo no está abierto', 'Abrilo para sortear.');
  if (block.estado !== 'pendiente')
    return conflict(
      'El bloque ya se sorteó',
      'Los lugares de un bloque sorteado no se pueden cambiar.',
    );
  const blockSlots = slotsIn(raffle.id, block.id);
  if (blockSlots.length === 0)
    return conflict('El bloque está vacío', 'Agregá lugares al bloque antes de sortearlo.');
  if (block.modo === 'uno-a-uno') return drawOne(block, blockSlots, raffle);
  if (block.modo === 'cinco-a-cinco') return drawFive(block, blockSlots, raffle);
  if (blockSlots.length > elegibles) {
    return HttpResponse.json(
      {
        message: `Hay ${blockSlots.length} premios y solo ${elegibles} participantes elegibles.`,
        data: { premios: blockSlots.length, elegibles },
        title: 'Faltan participantes',
        success: false,
        statusCode: 409,
      },
      { status: 409, headers },
    );
  }
  const blockNumber = blocksOf(raffle.id).findIndex((item) => item.id === block.id) + 1;
  block.estado = 'sorteado';
  recordWinners(block, blockSlots);
  elegibles -= blockSlots.length;
  if (drawLost) {
    drawLost = false;
    return HttpResponse.error();
  }
  return ok(200, 'Bloque sorteado', `Sorteamos el bloque ${blockNumber}.`, {
    bloque: {
      id: block.id,
      numero: blockNumber,
      sorteadoEn: '2026-12-20T21:00:00.000Z',
    },
    ganadores: toGanadores(block),
    elegibles,
  });
});

/**
 * Siembra un bloque sorteado con ganadores que son participantes del evento (para probar la marca
 * "Ganó" de Participantes). Cada uno recibe un lugar del premio, en ese orden.
 */
export function seedDrawnBlock(
  raffleId: string,
  prizeId: string,
  people: Array<{ participantId: string; boleto: number; nombre: string }>,
): MockBlock {
  const block = seedBlock(raffleId, { estado: 'sorteado', lugares: [[prizeId, people.length]] });
  slotsIn(raffleId, block.id).forEach((slot, index) => {
    const person = people[index];
    if (!person) return;
    winners.push({
      blockId: block.id,
      slotId: slot.id,
      prizeId,
      orden: index + 1,
      boleto: person.boleto,
      nombre: person.nombre,
      participantId: person.participantId,
    });
  });
  return block;
}

// --- Resultados y volver a sortear (fase 4) ------------------------------------------------

export const annulRequests: string[] = [];

export const annulBlockHandler = http.post('/api/bloques/:bloqueId/anular', ({ params }) => {
  if (!sessionOpen) return unauthorized();
  const block = blocks.find((item) => item.id === String(params.bloqueId));
  const raffle = block && getMockRaffle(block.raffleId);
  if (!block || !raffle) {
    return HttpResponse.json(
      {
        message: 'Puede que lo hayan eliminado. Actualizá la lista.',
        data: null,
        title: 'Bloque no encontrado',
        success: false,
        statusCode: 404,
      },
      { status: 404, headers },
    );
  }
  annulRequests.push(block.id);
  if (raffle.estado !== 'abierto')
    return conflict('El sorteo no está abierto', 'Abrilo para sortear.');
  if (block.estado !== 'sorteado' && !winners.some((item) => item.blockId === block.id))
    return conflict(
      'El bloque no está sorteado',
      'Solo se puede volver a sortear un bloque sorteado.',
    );
  const own = winnersOf(block);
  winners = winners.filter((item) => item.blockId !== block.id);
  block.estado = 'pendiente';
  elegibles += own.length;
  return ok(
    200,
    'Sorteo anulado',
    `Anulamos el sorteo del bloque ${blocksOf(raffle.id).findIndex((item) => item.id === block.id) + 1}.`,
    {
      bloque: {
        id: block.id,
        numero: blocksOf(raffle.id).findIndex((item) => item.id === block.id) + 1,
      },
      elegibles,
    },
  );
});

function toResults(raffle: MockRaffle) {
  const event = getEventMock(raffle.eventoId);
  const own = blocksOf(raffle.id);
  const drawn = own.filter(
    (item) => item.estado === 'sorteado' || winners.some((winner) => winner.blockId === item.id),
  );
  const drawnIds = new Set(drawn.map((item) => item.id));
  const raffleSlots = slots.filter((item) => item.raffleId === raffle.id);
  const left = raffleSlots.filter(
    (item) =>
      !(item.blockId && drawnIds.has(item.blockId)) &&
      !winners.some((winner) => winner.slotId === item.id),
  );
  const counts = new Map<string, number>();
  for (const slot of left) counts.set(slot.prizeId, (counts.get(slot.prizeId) ?? 0) + 1);
  const byPrize = prizesOf(raffle.id);
  const won = drawn.reduce((sum, item) => sum + winnersOf(item).length, 0);
  return {
    sorteo: { id: raffle.id, nombre: raffle.nombre, fecha: raffle.fecha, estado: raffle.estado },
    evento: { id: raffle.eventoId, nombre: event?.name ?? 'Evento' },
    totales: {
      premios: raffleSlots.length,
      sorteados: won,
      sinSortear: raffleSlots.length - won,
      ganadores: won,
    },
    bloques: drawn.map((item) => ({
      id: item.id,
      numero: own.findIndex((candidate) => candidate.id === item.id) + 1,
      sorteadoEn: item.estado === 'sorteado' ? '2026-12-20T21:00:00.000Z' : null,
      completo: item.estado === 'sorteado',
      total: slotsIn(raffle.id, item.id).length,
      ganadores: toGanadores(item).map((ganador) => ({
        ...ganador,
        identidad: `0801-1990-${String(ganador.boleto).padStart(5, '0')}`,
      })),
    })),
    sinSortear: byPrize
      .filter((prize) => counts.has(prize.id))
      .map((prize) => ({
        premioId: prize.id,
        nombre: prize.nombre,
        cantidad: counts.get(prize.id) ?? 0,
      })),
  };
}

export const getResultsHandler = http.get('/api/sorteos/:sorteoId/resultados', ({ params }) => {
  if (!sessionOpen) return unauthorized();
  const raffle = getMockRaffle(String(params.sorteoId));
  if (!raffle) return raffleGone();
  return ok(200, 'Resultados', 'Resultados del sorteo.', toResults(raffle));
});

export const getResultsCsvHandler = http.get(
  '/api/sorteos/:sorteoId/resultados.csv',
  ({ params }) => {
    if (!sessionOpen) return unauthorized();
    const raffle = getMockRaffle(String(params.sorteoId));
    if (!raffle) return raffleGone();
    const lines = ['bloque,orden,boleto,nombre,identidad,premio,sorteado'];
    for (const block of toResults(raffle).bloques) {
      for (const winner of block.ganadores) {
        lines.push(
          [
            block.numero,
            winner.orden,
            winner.boleto,
            winner.nombre,
            winner.identidad,
            winner.premio.nombre,
            block.sorteadoEn,
          ].join(','),
        );
      }
    }
    return new HttpResponse(`\uFEFF${lines.join('\n')}\n`, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="sorteo-resultados.csv"',
      },
    });
  },
);

export const getEventWinnersHandler = http.get('/api/eventos/:eventoId/ganadores', ({ params }) => {
  if (!sessionOpen) return unauthorized();
  const eventoId = String(params.eventoId);
  if (!getEventMock(eventoId))
    return HttpResponse.json(eventNotFoundBody, { status: 404, headers });
  const list = raffles
    .filter((raffle) => raffle.eventoId === eventoId)
    .flatMap((raffle) =>
      blocksOf(raffle.id)
        .filter(
          (block) =>
            block.estado === 'sorteado' || winners.some((winner) => winner.blockId === block.id),
        )
        .flatMap((block) =>
          winnersOf(block).map((winner) => {
            const prize = prizes.find((item) => item.id === winner.prizeId);
            return {
              eventParticipantId: winner.participantId,
              boleto: winner.boleto,
              nombre: winner.nombre,
              premio: { id: winner.prizeId, nombre: prize?.nombre ?? 'Premio' },
              sorteo: { id: raffle.id, nombre: raffle.nombre },
              bloque: {
                id: block.id,
                numero: blocksOf(raffle.id).findIndex((item) => item.id === block.id) + 1,
              },
              sorteadoEn: '2026-12-20T21:00:00.000Z',
            };
          }),
        ),
    );
  return ok(200, 'Ganadores del evento', 'Ganadores de todos los sorteos del evento.', {
    ganadores: list,
    total: list.length,
  });
});

// --- Bloques 1 a 1 (feature 5, fase 1) -----------------------------------------------------

/** `PUT /api/bloques/:id/modo`: el selector; `409` si el sorteo está cerrado o el bloque ya empezó. */
export const setBlockModeHandler = http.put(
  '/api/bloques/:bloqueId/modo',
  async ({ params, request }) => {
    if (!sessionOpen) return unauthorized();
    const block = blocks.find((item) => item.id === String(params.bloqueId));
    const raffle = block && getMockRaffle(block.raffleId);
    if (!block || !raffle) {
      return HttpResponse.json(
        {
          message: 'Puede que lo hayan eliminado. Actualizá la lista.',
          data: null,
          title: 'Bloque no encontrado',
          success: false,
          statusCode: 404,
        },
        { status: 404, headers },
      );
    }
    const body = (await request.json().catch(() => ({}))) as { modo?: unknown };
    blockRequests.push({ route: 'modo', body });
    const parsed = blockModeBodySchema.safeParse(body);
    if (!parsed.success) return invalid('modo', 'Elegí cómo se sortea el bloque.');
    if (raffle.estado === 'cerrado') return closed();
    if (block.estado === 'sorteado' || winners.some((item) => item.blockId === block.id))
      return conflict('El bloque ya empezó a sortearse', 'El bloque ya empezó a sortearse.');
    block.modo = parsed.data.modo;
    return detailOk(raffle, 'Bloque guardado', 'El bloque quedó guardado.');
  },
);

// --- Importar premios (feature 5, fase 5) --------------------------------------------------

/** Sin mayúsculas, tildes ni espacios repetidos: así se comparan las descripciones. */
function foldName(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function isBlankCell(value: string | number | null | undefined): boolean {
  return value === null || value === undefined || String(value).trim() === '';
}

/** `POST /api/sorteos/:id/premios/importar`: una hoja por bloque, todo o nada. */
export const importPrizesHandler = http.post(
  '/api/sorteos/:sorteoId/premios/importar',
  async ({ params, request }) => {
    if (!sessionOpen) return unauthorized();
    const raffle = getMockRaffle(String(params.sorteoId));
    if (!raffle) return raffleGone();
    const body = (await request.json().catch(() => ({}))) as unknown;
    blockRequests.push({ route: 'importar', body });
    const parsed = importPrizesBodySchema.safeParse(body);
    if (!parsed.success) return invalid('hojas', 'Mandá el archivo con sus hojas.');
    if (raffle.estado === 'cerrado') return closed();
    if (prizesOf(raffle.id).length > 0)
      return conflict(
        'El sorteo ya tiene premios',
        'La importación es para cargar los premios de un sorteo vacío.',
      );

    const errores: Array<{ hoja: string; fila: number; campo: string; mensaje: string }> = [];
    const sheets: Array<{
      nombre: string;
      rows: Array<{ cantidad: number; descripcion: string }>;
    }> = [];
    const warnings: string[] = [];
    for (const hoja of parsed.data.hojas) {
      const rows: Array<{ cantidad: number; descripcion: string }> = [];
      for (const fila of hoja.filas) {
        if (isBlankCell(fila.cantidad) && isBlankCell(fila.descripcion)) continue;
        const quantity = typeof fila.cantidad === 'number' ? fila.cantidad : Number(fila.cantidad);
        const text = String(fila.descripcion ?? '');
        const name = text.trim();
        let failed = false;
        if (
          isBlankCell(fila.cantidad) ||
          !Number.isInteger(quantity) ||
          quantity < 1 ||
          quantity > 500
        ) {
          errores.push({
            hoja: hoja.nombre,
            fila: fila.fila,
            campo: 'cantidad',
            mensaje: 'La cantidad tiene que ser un número entero entre 1 y 500.',
          });
          failed = true;
        }
        if (name.length < 2 || name.length > 120) {
          errores.push({
            hoja: hoja.nombre,
            fila: fila.fila,
            campo: 'descripcion',
            mensaje: 'Escribí el nombre del premio (2 a 120 caracteres).',
          });
          failed = true;
        }
        if (!failed) rows.push({ cantidad: quantity, descripcion: name });
      }
      if (rows.length === 0) {
        warnings.push(`La hoja "${hoja.nombre}" no tiene premios y se salteó.`);
        continue;
      }
      sheets.push({ nombre: hoja.nombre, rows });
    }
    const totalSlots = sheets.reduce(
      (sum, sheet) => sum + sheet.rows.reduce((inner, row) => inner + row.cantidad, 0),
      0,
    );
    if (errores.length === 0 && totalSlots > 10_000) {
      return HttpResponse.json(
        {
          message: `El archivo suma ${totalSlots} premios y el máximo es 10.000.`,
          data: null,
          title: 'Revisá el archivo',
          success: false,
          statusCode: 400,
        },
        { status: 400 },
      );
    }
    if (errores.length > 0) {
      return HttpResponse.json(
        {
          message: 'El archivo tiene filas con errores. No se importó nada.',
          data: { errores: errores.slice(0, 100), totalErrores: errores.length },
          title: 'Revisá el archivo',
          success: false,
          statusCode: 400,
        },
        { status: 400, headers },
      );
    }
    if (sheets.length === 0) {
      return HttpResponse.json(
        {
          message: 'El archivo no tiene premios.',
          data: null,
          title: 'Revisá el archivo',
          success: false,
          statusCode: 400,
        },
        { status: 400, headers },
      );
    }

    const created = new Map<string, MockPrize>();
    for (const sheet of sheets) {
      for (const row of sheet.rows) {
        const key = foldName(row.descripcion);
        if (!created.has(key)) {
          created.set(key, seedPrize(raffle.id, row.descripcion, 0));
        }
      }
    }
    let total = 0;
    for (const sheet of sheets) {
      const block = seedBlock(raffle.id);
      for (const row of sheet.rows) {
        const prize = created.get(foldName(row.descripcion));
        if (!prize) continue;
        prize.cantidad += row.cantidad;
        for (let index = 0; index < row.cantidad; index += 1) {
          slots.push({
            id: uuid(3),
            raffleId: raffle.id,
            prizeId: prize.id,
            blockId: block.id,
          });
        }
        total += row.cantidad;
      }
    }
    const response = HttpResponse.json(
      {
        statusCode: 201,
        title: 'Premios importados',
        message: `Importamos ${total} premios en ${sheets.length} bloques.`,
        success: true,
        data: toDetail(raffle),
        ...(warnings.length > 0 ? { warnings } : {}),
      },
      { status: 201, headers },
    );
    return response;
  },
);

export const rafflesHandlers = [
  setBlockModeHandler,
  importPrizesHandler,
  annulBlockHandler,
  getResultsHandler,
  getResultsCsvHandler,
  getEventWinnersHandler,
  getDrawScreenHandler,
  drawBlockHandler,
  splitBlocksHandler,
  createBlockHandler,
  deleteBlockHandler,
  reorderBlocksHandler,
  moveSlotHandler,
  addSlotsHandler,
  deleteSlotHandler,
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
