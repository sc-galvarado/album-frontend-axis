import { http, HttpResponse, delay } from 'msw';
import { sse } from 'msw/sse';

import { buildImportMessage } from '@/lib/import-message';
import {
  asistenciaBodySchema,
  exclusionBodySchema,
  importBodySchema,
  participanteBodySchema,
  participantePatchBodySchema,
  participantesQuerySchema,
} from '@/schemas/participants/event-participants.schema';
import { identidadSchema } from '@/schemas/participants/participants.schema';
import type {
  ImportAviso,
  ImportBody,
  Importacion,
  ParticipanteEvento,
} from '@/types/participants/event-participants.type';

/**
 * Handlers de los participantes de un evento (Admin), con los ejemplos de
 * `docs/api/contratos.md#feature-2-fase-2-participantes-del-evento`. Todo en memoria: la lista de
 * cada evento con búsqueda (sin tildes, por nombre, identidad sin guiones o boleto), filtro, orden
 * por boleto y paginación; alta (con boleto consecutivo, `409` si ya está, `warnings` si la persona
 * existía con otro nombre), edición (con `warnings` si está en varios eventos), asistencia,
 * exclusión, quitar de la lista, y la importación `202` / `409` con su stream SSE.
 * Exigen la sesión del Admin como el backend (`requireAdmin`): sin ella, 401.
 */

const headers = { 'x-request-id': '4f3c2a1e-9b7d-4c1a-8e2f-0a1b2c3d4e5f' };
const NOW = '2026-12-09T01:42:00.000Z';

/** Eventos de `events.handlers.ts` con lista: la "Fiesta de fin de año" y el "Día de la familia UNO". */
export const MOCK_EVENT_ID = '00000000-0000-4000-8000-000000000e01';
export const MOCK_OTHER_EVENT_ID = '00000000-0000-4000-8000-000000000e02';

// --- Estado simulado ---------------------------------------------------------

interface Persona {
  id: string;
  name: string;
  identidad: string;
}

const persona = (n: number, name: string, identidad: string): Persona => ({
  id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
  name,
  identidad,
});

export const MOCK_PERSONAS = {
  ana: persona(1, 'Ana Torres', '0801-1990-01234'),
  beto: persona(2, 'Beto Mejía', '0801-1985-05678'),
  carla: persona(3, 'Carla Ramos', '0801-1992-09876'),
  diego: persona(4, 'Diego Paz', '0801-1988-02468'),
  elena: persona(5, 'Elena Cruz', '0801-1997-04643'),
  jose: persona(6, 'José Ramírez', '0801-1994-03579'),
};

function entry(
  eventoId: string,
  boleto: number,
  who: Persona,
  extra: Partial<ParticipanteEvento> = {},
): ParticipanteEvento & { eventoId: string } {
  return {
    eventoId,
    id: `00000000-0000-4000-9000-${String(Number(eventoId.slice(-2)) * 1000 + boleto).padStart(12, '0')}`,
    boleto,
    persona: who,
    asistencia: 'invitado',
    presenteEn: null,
    presentePor: null,
    excluido: false,
    exclusion: null,
    agregadoPor: 'importacion',
    createdAt: NOW,
    ...extra,
  };
}

type Entry = ParticipanteEvento & { eventoId: string };

function initialEntries(): Entry[] {
  const P = MOCK_PERSONAS;
  return [
    entry(MOCK_EVENT_ID, 1, P.ana),
    entry(MOCK_EVENT_ID, 2, P.beto, {
      asistencia: 'presente',
      presenteEn: '2026-12-09T01:15:00.000Z',
      presentePor: 'admin',
      agregadoPor: 'manual',
    }),
    entry(MOCK_EVENT_ID, 3, P.carla, {
      asistencia: 'presente',
      presenteEn: '2026-12-09T01:42:00.000Z',
      presentePor: 'qr',
      agregadoPor: 'qr',
    }),
    entry(MOCK_EVENT_ID, 4, P.diego, {
      excluido: true,
      exclusion: { motivo: 'Organizador del evento', fecha: '2026-12-08T15:30:00.000Z' },
    }),
    entry(MOCK_EVENT_ID, 5, P.elena),
    // El otro evento: Ana también está (para el aviso de edición en varios eventos).
    entry(MOCK_OTHER_EVENT_ID, 1, P.ana),
    entry(MOCK_OTHER_EVENT_ID, 2, P.jose, {
      asistencia: 'presente',
      presenteEn: '2026-10-04T23:00:00.000Z',
      presentePor: 'admin',
    }),
  ];
}

let entries: Entry[] = initialEntries();
let lastTicket = new Map<string, number>();
let nextId = 1000;
let sessionOpen = true;

interface MockImport extends Importacion {
  warnings: ImportAviso[];
  /** `true` hasta que el stream llega al `fin`. */
  running: boolean;
}

let imports = new Map<string, MockImport>();
let runningImportId: string | null = null;

function syncTickets(): void {
  lastTicket = new Map();
  for (const item of entries) {
    lastTicket.set(item.eventoId, Math.max(lastTicket.get(item.eventoId) ?? 0, item.boleto));
  }
}
syncTickets();

/** Vuelve al estado inicial (sin participantes extra ni importaciones). */
export function resetEventParticipantsMock(): void {
  entries = initialEntries();
  syncTickets();
  nextId = 1000;
  imports = new Map();
  runningImportId = null;
  sessionOpen = true;
}

/** Cambia la lista de un evento (las pruebas arman la que necesitan). */
export function setEventParticipantsMock(eventoId: string, next: ParticipanteEvento[]): void {
  entries = [
    ...entries.filter((item) => item.eventoId !== eventoId),
    ...next.map((item) => ({ ...item, eventoId })),
  ];
  syncTickets();
}

/** Un participante de ejemplo para armar listas en las pruebas. */
export function mockParticipante(
  boleto: number,
  name: string,
  identidad: string,
  extra: Partial<ParticipanteEvento> = {},
): ParticipanteEvento {
  const { eventoId: _eventoId, ...rest } = entry(
    MOCK_EVENT_ID,
    boleto,
    persona(5000 + boleto, name, identidad),
    extra,
  );
  return rest;
}

/** Agrega `count` invitados a un evento (para probar la paginación). */
export function addManyParticipantsMock(eventoId: string, count: number): void {
  const start = lastTicket.get(eventoId) ?? 0;
  const extra = Array.from({ length: count }, (_, index) =>
    entry(
      eventoId,
      start + index + 1,
      persona(
        10_000 + index,
        `Invitado ${String(index + 1).padStart(3, '0')}`,
        `0901-2000-${String(index).padStart(5, '0')}`,
      ),
    ),
  );
  entries = [...entries, ...extra];
  syncTickets();
}

/** Marca una importación como "en curso" en un evento para probar el 409 (devuelve su id). */
export function setRunningImportMock(id: string, eventoId: string, total = 100): void {
  imports.set(id, {
    id,
    eventoId,
    avisosOmitidos: 0,
    estado: 'procesando',
    total,
    procesadas: 0,
    agregados: 0,
    personasNuevas: 0,
    yaEnLista: 0,
    invalidas: 0,
    repetidas: 0,
    warnings: [],
    running: true,
  });
  runningImportId = id;
}

/** Simula que venció la sesión del Admin: todas las rutas responden 401. */
export function setEventParticipantsSessionOpen(open: boolean): void {
  sessionOpen = open;
}

// --- Utilidades ----------------------------------------------------------------

const unauthorizedBody = {
  message: 'Tu sesión terminó. Iniciá sesión nuevamente.',
  data: null,
  title: 'Sesión expirada',
  success: false,
  statusCode: 401,
} as const;

function fold(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function ok(status: number, title: string, message: string, data: unknown, warnings?: unknown[]) {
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

function validationFail(issues: { path: PropertyKey[]; message: string }[]) {
  return fail(
    400,
    'Datos inválidos',
    'Revisa los campos marcados.',
    issues.map((issue) => ({ path: issue.path.map(String).join('.'), message: issue.message })),
  );
}

const unauthorized = () => HttpResponse.json(unauthorizedBody, { status: 401, headers });

const eventNotFound = () =>
  fail(404, 'Evento no encontrado', 'Puede que lo hayan eliminado. Actualizá la lista.');

const participantNotFound = () =>
  fail(
    404,
    'Participante no encontrado',
    'Puede que lo hayan quitado de la lista. Actualizá la lista.',
  );

/** Los eventos que conoce el mock de eventos (`events.handlers.ts`) más los que se creen en pruebas. */
function knownEvent(eventoId: string): boolean {
  return eventoId.length > 0 && eventoId !== 'inexistente';
}

function inEvent(eventoId: string): Entry[] {
  return entries.filter((item) => item.eventoId === eventoId);
}

function stripEvent(item: Entry): ParticipanteEvento {
  const { eventoId: _eventoId, ...participante } = item;
  return participante;
}

function summary(eventoId: string) {
  const list = inEvent(eventoId);
  return {
    total: list.length,
    invitados: list.filter((item) => item.asistencia === 'invitado').length,
    presentes: list.filter((item) => item.asistencia === 'presente').length,
    excluidos: list.filter((item) => item.excluido).length,
  };
}

/** Número de boleto de lo escrito (`12`, `012` o `#012`), o `null` si no es un boleto. */
function ticketOf(text: string): number | null {
  const match = /^#?0*(\d{1,9})$/.exec(text.trim());
  return match?.[1] ? Number(match[1]) : null;
}

function takeTicket(eventoId: string): number {
  const next = (lastTicket.get(eventoId) ?? 0) + 1;
  lastTicket.set(eventoId, next);
  return next;
}

/** La unicidad compara sin guiones ni espacios (`0801199704643` = `0801-1997-04643`). */
export const identityKey = (identidad: string): string => identidad.replace(/[-\s]/g, '');

function personFor(identidad: string): Persona | undefined {
  return entries.find((item) => identityKey(item.persona.identidad) === identityKey(identidad))
    ?.persona;
}

function duplicate(owner: Entry) {
  return fail(
    409,
    'Ya está en la lista',
    `${owner.persona.name} ya tiene el boleto #${String(owner.boleto).padStart(3, '0')} en este evento.`,
    { path: ['identidad'] },
  );
}

function replaceEntry(next: Entry): void {
  entries = entries.map((item) => (item.id === next.id ? next : item));
}

// --- Handlers ------------------------------------------------------------------

const BASE = '/api/eventos/:eventoId/participantes';

export const listParticipantsHandler = http.get(BASE, ({ request, params }) => {
  if (!sessionOpen) return unauthorized();
  const eventoId = String(params.eventoId);
  if (!knownEvent(eventoId)) return eventNotFound();
  const raw = Object.fromEntries(new URL(request.url).searchParams);
  const query = participantesQuerySchema.safeParse({
    ...raw,
    pagina: raw.pagina === undefined ? undefined : Number(raw.pagina),
    porPagina: raw.porPagina === undefined ? undefined : Number(raw.porPagina),
  });
  if (!query.success) return validationFail(query.error.issues);
  const { buscar, estado, pagina, porPagina } = query.data;

  const needle = fold(buscar ?? '');
  const digits = (buscar ?? '').replace(/\D/g, '');
  const ticket = ticketOf(buscar ?? '');
  const filtered = inEvent(eventoId)
    .filter((item) => {
      if (estado === 'invitados') return item.asistencia === 'invitado';
      if (estado === 'presentes') return item.asistencia === 'presente';
      if (estado === 'excluidos') return item.excluido;
      return true;
    })
    .filter(
      (item) =>
        !needle ||
        fold(item.persona.name).includes(needle) ||
        (digits !== '' && item.persona.identidad.replaceAll('-', '').includes(digits)) ||
        (ticket !== null && item.boleto === ticket),
    )
    // Orden por boleto; el boleto exacto de la búsqueda va primero.
    .sort((a, b) => {
      if (ticket !== null && (a.boleto === ticket) !== (b.boleto === ticket)) {
        return a.boleto === ticket ? -1 : 1;
      }
      return a.boleto - b.boleto;
    });

  const totalPaginas = Math.ceil(filtered.length / porPagina);
  return ok(200, 'Participantes', 'Lista de participantes del evento.', {
    participantes: filtered.slice((pagina - 1) * porPagina, pagina * porPagina).map(stripEvent),
    resumen: summary(eventoId),
    paginacion: { pagina, porPagina, total: filtered.length, totalPaginas },
  });
});

export const createParticipantHandler = http.post(BASE, async ({ request, params }) => {
  if (!sessionOpen) return unauthorized();
  const eventoId = String(params.eventoId);
  if (!knownEvent(eventoId)) return eventNotFound();
  const body: unknown = await request.json().catch(() => undefined);
  const parsed = participanteBodySchema.safeParse(body);
  if (!parsed.success) return validationFail(parsed.error.issues);

  const owner = inEvent(eventoId).find(
    (item) => identityKey(item.persona.identidad) === identityKey(parsed.data.identidad),
  );
  if (owner) return duplicate(owner);

  const existing = personFor(parsed.data.identidad);
  nextId += 1;
  const who = existing ?? persona(nextId, parsed.data.name, parsed.data.identidad);
  const created = entry(eventoId, takeTicket(eventoId), who, {
    agregadoPor: 'manual',
    createdAt: new Date().toISOString(),
  });
  entries = [...entries, created];
  const warnings =
    existing && existing.name !== parsed.data.name
      ? [`Esa identidad ya estaba registrada como «${existing.name}»; se conservó ese nombre.`]
      : undefined;
  return ok(
    201,
    'Participante agregado',
    'Participante agregado.',
    { participante: stripEvent(created) },
    warnings,
  );
});

export const updateParticipantHandler = http.patch(
  `${BASE}/:participanteId`,
  async ({ request, params }) => {
    if (!sessionOpen) return unauthorized();
    const eventoId = String(params.eventoId);
    if (!knownEvent(eventoId)) return eventNotFound();
    const target = inEvent(eventoId).find((item) => item.id === params.participanteId);
    if (!target) return participantNotFound();
    const body: unknown = await request.json().catch(() => undefined);
    const parsed = participantePatchBodySchema.safeParse(body);
    if (!parsed.success) return validationFail(parsed.error.issues);

    const clash = entries.find(
      (item) =>
        parsed.data.identidad !== undefined &&
        item.persona.id !== target.persona.id &&
        identityKey(item.persona.identidad) === identityKey(parsed.data.identidad),
    );
    if (clash) {
      return fail(
        409,
        'Identidad repetida',
        `Ya hay una persona con esa identidad: ${clash.persona.name}.`,
        { path: ['identidad'] },
      );
    }

    const updatedPerson: Persona = { ...target.persona, ...parsed.data };
    entries = entries.map((item) =>
      item.persona.id === target.persona.id ? { ...item, persona: updatedPerson } : item,
    );
    const events = new Set(
      entries.filter((item) => item.persona.id === target.persona.id).map((item) => item.eventoId),
    );
    const updated = entries.find((item) => item.id === target.id) ?? target;
    return ok(
      200,
      'Participante actualizado',
      'Participante actualizado.',
      { participante: stripEvent(updated) },
      events.size > 1
        ? [`El cambio se ve en los ${events.size} eventos de esta persona.`]
        : undefined,
    );
  },
);

export const setAttendanceHandler = http.put(
  `${BASE}/:participanteId/asistencia`,
  async ({ request, params }) => {
    if (!sessionOpen) return unauthorized();
    const eventoId = String(params.eventoId);
    if (!knownEvent(eventoId)) return eventNotFound();
    const target = inEvent(eventoId).find((item) => item.id === params.participanteId);
    if (!target) return participantNotFound();
    const body: unknown = await request.json().catch(() => undefined);
    const parsed = asistenciaBodySchema.safeParse(body);
    if (!parsed.success) return validationFail(parsed.error.issues);

    // Idempotente: marcar a alguien ya presente no cambia su hora ni su origen.
    const updated: Entry =
      parsed.data.presente === (target.asistencia === 'presente')
        ? target
        : parsed.data.presente
          ? {
              ...target,
              asistencia: 'presente',
              presenteEn: new Date().toISOString(),
              presentePor: 'admin',
            }
          : { ...target, asistencia: 'invitado', presenteEn: null, presentePor: null };
    replaceEntry(updated);
    return ok(
      200,
      parsed.data.presente ? 'Marcado como presente' : 'Marcado como invitado',
      parsed.data.presente ? 'Marcado como presente.' : 'Marcado como invitado.',
      { participante: stripEvent(updated) },
    );
  },
);

export const setExclusionHandler = http.put(
  `${BASE}/:participanteId/exclusion`,
  async ({ request, params }) => {
    if (!sessionOpen) return unauthorized();
    const eventoId = String(params.eventoId);
    if (!knownEvent(eventoId)) return eventNotFound();
    const target = inEvent(eventoId).find((item) => item.id === params.participanteId);
    if (!target) return participantNotFound();
    const body: unknown = await request.json().catch(() => undefined);
    const parsed = exclusionBodySchema.safeParse(body);
    if (!parsed.success) return validationFail(parsed.error.issues);

    const updated: Entry = parsed.data.excluido
      ? {
          ...target,
          excluido: true,
          exclusion: { motivo: parsed.data.motivo, fecha: new Date().toISOString() },
        }
      : { ...target, excluido: false, exclusion: null };
    replaceEntry(updated);
    return ok(
      200,
      parsed.data.excluido ? 'Excluido del sorteo' : 'Incluido en el sorteo',
      parsed.data.excluido ? 'Excluido del sorteo.' : 'Incluido en el sorteo.',
      { participante: stripEvent(updated) },
    );
  },
);

/** Participante que el mock no deja quitar de la lista (ganó un premio: `409`). */
export const MOCK_WINNER_PARTICIPANT_ID = '00000000-0000-4000-9000-000000001005';

export const removeParticipantHandler = http.delete(`${BASE}/:participanteId`, ({ params }) => {
  if (!sessionOpen) return unauthorized();
  const eventoId = String(params.eventoId);
  if (!knownEvent(eventoId)) return eventNotFound();
  const target = inEvent(eventoId).find((item) => item.id === params.participanteId);
  if (!target) return participantNotFound();
  if (target.id === MOCK_WINNER_PARTICIPANT_ID) {
    return fail(409, 'No se puede quitar de la lista', 'Ganó un premio en este evento.');
  }
  entries = entries.filter((item) => item.id !== target.id);
  return ok(200, 'Participante quitado de la lista', 'Participante quitado de la lista.', null);
});

// --- Importación -----------------------------------------------------------------

const MAX_WARNINGS = 1000;

function processImport(eventoId: string, body: ImportBody): MockImport {
  const seen = new Map<string, number>();
  const warnings: ImportAviso[] = [];
  let agregados = 0;
  let personasNuevas = 0;
  let yaEnLista = 0;
  let invalidas = 0;
  let repetidas = 0;

  for (const row of body.filas) {
    const identidad = identidadSchema.safeParse(row.identidad);
    if (!identidad.success || row.name.trim().length < 2) {
      invalidas += 1;
      warnings.push({
        fila: row.fila,
        identidad: row.identidad,
        motivo: identidad.success ? 'Nombre vacío o muy corto' : 'Identidad inválida',
      });
      continue;
    }
    const firstRow = seen.get(identityKey(identidad.data));
    if (firstRow !== undefined) {
      repetidas += 1;
      warnings.push({
        fila: row.fila,
        identidad: row.identidad,
        motivo: `Repetida en la fila ${firstRow}`,
      });
      continue;
    }
    seen.set(identityKey(identidad.data), row.fila);
    if (
      inEvent(eventoId).some(
        (item) => identityKey(item.persona.identidad) === identityKey(identidad.data),
      )
    ) {
      yaEnLista += 1;
      continue;
    }
    const existing = personFor(identidad.data);
    nextId += 1;
    const who = existing ?? persona(nextId, row.name.trim(), identidad.data);
    if (!existing) personasNuevas += 1;
    entries = [...entries, entry(eventoId, takeTicket(eventoId), who)];
    agregados += 1;
  }

  return {
    id: `imp-${nextId}`,
    eventoId,
    estado: 'terminada',
    total: body.filas.length,
    procesadas: body.filas.length,
    agregados,
    personasNuevas,
    yaEnLista,
    invalidas,
    repetidas,
    // Como el backend: hasta 1.000 avisos y el resto se cuenta.
    warnings: warnings.slice(0, MAX_WARNINGS),
    avisosOmitidos: Math.max(0, warnings.length - MAX_WARNINGS),
    running: true,
  };
}

/** `data` de los eventos `progreso`. */
function progressPayload(item: Importacion, processed: number) {
  const { id, eventoId, total, agregados, personasNuevas, yaEnLista, invalidas, repetidas } = item;
  return {
    importacion: {
      id,
      eventoId,
      estado: 'procesando',
      total,
      procesadas: processed,
      agregados,
      personasNuevas,
      yaEnLista,
      invalidas,
      repetidas,
    },
  };
}

/** `data` de `fin` y de GET /importaciones/:id. */
function fullPayload(item: Importacion, extra: Partial<Importacion> = {}) {
  const { warnings: _warnings, running: _running, ...importacion } = item as MockImport;
  return { importacion: { ...importacion, ...extra } };
}

export const startImportHandler = http.post(
  `${BASE}/importaciones`,
  async ({ request, params }) => {
    if (!sessionOpen) return unauthorized();
    const eventoId = String(params.eventoId);
    if (!knownEvent(eventoId)) return eventNotFound();
    const running = runningImportId ? imports.get(runningImportId) : undefined;
    if (running?.running) {
      return fail(409, 'Importación en curso', 'Esperá a que termine la importación anterior.', {
        importacion: { id: running.id, eventoId: running.eventoId },
      });
    }
    const body: unknown = await request.json().catch(() => undefined);
    const parsed = importBodySchema.safeParse(body);
    if (!parsed.success) return validationFail(parsed.error.issues);

    const item = processImport(eventoId, parsed.data);
    imports.set(item.id, item);
    runningImportId = item.id;
    return ok(202, 'Importación iniciada', 'Importación iniciada.', {
      importacion: { id: item.id, eventoId, total: item.total },
    });
  },
);

export const getImportHandler = http.get('/api/participantes/importaciones/:id', ({ params }) => {
  if (!sessionOpen) return unauthorized();
  const item = imports.get(String(params.id));
  if (!item) {
    return fail(
      404,
      'Importación no encontrada',
      'Puede que haya vencido o que el servidor se haya reiniciado.',
    );
  }
  // Mientras el stream no llegó al `fin`, el GET responde "procesando" (con los avisos de la mitad).
  const state = item.running
    ? { estado: 'procesando' as const, procesadas: Math.floor(item.total / 2) }
    : {};
  return ok(
    200,
    'Importación',
    `Procesadas ${state.procesadas ?? item.procesadas} de ${item.total} filas.`,
    fullPayload(item, state),
    item.warnings,
  );
});

const PROGRESS_STEPS = 4;
const STEP_DELAY_MS = 400;

/**
 * Stream de la importación. `sse()` pide `EventSource` al crearse: en jsdom (sin él) no se crea y las
 * pruebas usan un `EventSource` falso (src/test/event-source.ts).
 */
export const createImportEventsHandler = () =>
  sse<{ progreso: string; fin: string }, { id: string }>(
    '/api/participantes/importaciones/:id/eventos',
    async ({ client, params }) => {
      const item = imports.get(String(params.id));
      if (!item || !sessionOpen) {
        client.close();
        return;
      }
      for (let step = 1; step < PROGRESS_STEPS; step += 1) {
        const processed = Math.floor((item.total * step) / PROGRESS_STEPS);
        client.send({
          event: 'progreso',
          data: JSON.stringify({
            statusCode: 200,
            title: 'Importando participantes',
            message: `Procesadas ${processed} de ${item.total} filas.`,
            success: true,
            data: progressPayload(item, processed),
          }),
        });
        await delay(STEP_DELAY_MS);
      }
      item.running = false;
      if (runningImportId === item.id) runningImportId = null;
      client.send({
        event: 'fin',
        data: JSON.stringify({
          statusCode: 200,
          title: 'Importación terminada',
          message: buildImportMessage(item),
          success: true,
          data: fullPayload(item),
          warnings: item.warnings,
        }),
      });
      client.close();
    },
  );

export const eventParticipantsHandlers = [
  listParticipantsHandler,
  createParticipantHandler,
  updateParticipantHandler,
  setAttendanceHandler,
  setExclusionHandler,
  removeParticipantHandler,
  startImportHandler,
  getImportHandler,
  ...(typeof EventSource === 'undefined' ? [] : [createImportEventsHandler()]),
];
