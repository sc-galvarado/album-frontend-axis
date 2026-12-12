/**
 * Esquemas de los participantes de un evento (módulo Core), copiados de
 * `album-backend/docs/api/contratos.md`, sección "Feature 2, fase 2: participantes del evento".
 * El nombre y la identidad reutilizan los del registro (`schemas/participants/participants.schema`),
 * que son los mismos del backend: la regla no se duplica.
 * Si el contrato cambia, se actualiza esta copia (y los mocks de
 * src/mocks/handlers/event-participants.handlers.ts).
 */
import { z } from 'zod';

import { contactNameSchema, identidadSchema } from '@/schemas/participants/participants.schema';

// ---------------------------------------------------------------------------
// Participante, lista y filtros
// ---------------------------------------------------------------------------

export const ATTENDANCE_STATES = ['invitado', 'presente'] as const;
export const PRESENCE_SOURCES = ['admin', 'qr'] as const;
export const PARTICIPANT_ORIGINS = ['importacion', 'manual', 'qr'] as const;

export const participanteEventoSchema = z.object({
  id: z.uuid(),
  boleto: z.number().int().min(1),
  persona: z.object({
    id: z.uuid(),
    name: z.string(),
    identidad: z.string().regex(/^\d{4}-\d{4}-\d{5}$/),
  }),
  asistencia: z.enum(ATTENDANCE_STATES),
  presenteEn: z.iso.datetime().nullable(),
  presentePor: z.enum(PRESENCE_SOURCES).nullable(),
  excluido: z.boolean(),
  exclusion: z.object({ motivo: z.string(), fecha: z.iso.datetime() }).nullable(),
  agregadoPor: z.enum(PARTICIPANT_ORIGINS),
  createdAt: z.iso.datetime(),
});

export const paginacionSchema = z.object({
  pagina: z.number().int(),
  porPagina: z.number().int(),
  total: z.number().int(),
  totalPaginas: z.number().int(),
});

/** Resumen del evento completo (no depende de la búsqueda ni del filtro). */
export const resumenSchema = z.object({
  total: z.number().int(),
  invitados: z.number().int(),
  presentes: z.number().int(),
  excluidos: z.number().int(),
});

/** `data` de GET /api/eventos/:eventoId/participantes */
export const participantesDataSchema = z.object({
  participantes: z.array(participanteEventoSchema),
  resumen: resumenSchema,
  paginacion: paginacionSchema,
});

/** `data` de POST /, PATCH /:participanteId, PUT /asistencia y PUT /exclusion */
export const participanteDataSchema = z.object({ participante: participanteEventoSchema });

/** Filtros del listado (los que entiende `GET /participantes`). */
export const PARTICIPANT_FILTERS = ['todos', 'invitados', 'presentes', 'excluidos'] as const;

/**
 * Lo que se elige en la pantalla: los filtros del listado más **Ganadores**, que no es del listado
 * sino de `GET /api/eventos/:eventoId/ganadores` (Core no lee las tablas de Sorteos).
 */
export const PARTICIPANT_VIEWS = [...PARTICIPANT_FILTERS, 'ganadores'] as const;

/** Query de GET /api/eventos/:eventoId/participantes */
export const participantesQuerySchema = z.object({
  buscar: z.string().trim().max(100).optional(),
  estado: z.enum(PARTICIPANT_FILTERS).default('todos'),
  pagina: z.number().int().min(1).default(1),
  porPagina: z.number().int().min(1).max(100).default(50),
});

// ---------------------------------------------------------------------------
// Bodies
// ---------------------------------------------------------------------------

/** Body de POST /api/eventos/:eventoId/participantes y del formulario de alta y de edición. */
export const participanteBodySchema = z.object({
  name: contactNameSchema,
  identidad: identidadSchema,
});

/** Body de PATCH /:participanteId (al menos uno). */
export const participantePatchBodySchema = participanteBodySchema
  .partial()
  .refine((value) => value.name !== undefined || value.identidad !== undefined);

/** Body de PUT /:participanteId/asistencia */
export const asistenciaBodySchema = z.object({ presente: z.boolean() });

export const EXCLUSION_REASON_MESSAGE = 'Escribí el motivo (3 a 200 caracteres).';

export const exclusionMotivoSchema = z
  .string({ message: EXCLUSION_REASON_MESSAGE })
  .trim()
  .min(3, { message: EXCLUSION_REASON_MESSAGE })
  .max(200, { message: EXCLUSION_REASON_MESSAGE });

/** Body de PUT /:participanteId/exclusion: `motivo` es obligatorio al excluir. */
export const exclusionBodySchema = z.discriminatedUnion('excluido', [
  z.object({ excluido: z.literal(true), motivo: exclusionMotivoSchema }),
  z.object({ excluido: z.literal(false) }),
]);

/** `data` del 409 "Ya está en la lista" y del 409 de identidad repetida: el campo donde mostrarlo. */
export const conflictoCampoDataSchema = z.object({ path: z.array(z.string()) });

// ---------------------------------------------------------------------------
// Importación
// ---------------------------------------------------------------------------

export const MAX_IMPORT_ROWS = 50_000;
export const MAX_IMPORT_FILE_BYTES = 10 * 1024 * 1024;

/**
 * Una fila del archivo, cruda: el backend valida cada valor. `fila` es la de la planilla
 * (encabezado = 1). El contrato admite texto, número o `null` en las celdas; el navegador siempre
 * las manda como texto.
 */
export const importFilaSchema = z.object({
  fila: z.number().int().min(1),
  name: z.string(),
  identidad: z.string(),
});

/** Body de POST /api/eventos/:eventoId/participantes/importaciones */
export const importBodySchema = z.object({
  filas: z.array(importFilaSchema).min(1).max(MAX_IMPORT_ROWS),
});

export const IMPORT_STATES = ['procesando', 'terminada', 'fallida'] as const;

/** `data.importacion` de los eventos `progreso`. */
export const importacionProgresoSchema = z.object({
  id: z.string(),
  eventoId: z.uuid(),
  estado: z.enum(IMPORT_STATES),
  total: z.number().int(),
  procesadas: z.number().int(),
  agregados: z.number().int(),
  personasNuevas: z.number().int(),
  yaEnLista: z.number().int(),
  invalidas: z.number().int(),
  repetidas: z.number().int(),
});

/** `data.importacion` de `fin`, `fallo` y de GET /api/participantes/importaciones/:id. */
export const importacionSchema = importacionProgresoSchema.extend({
  /** Avisos que no entraron en `warnings` por pasar el máximo de 1.000. */
  avisosOmitidos: z.number().int(),
});

/** `data` de POST .../importaciones (202). */
export const importIniciadaDataSchema = z.object({
  importacion: z.object({ id: z.string(), eventoId: z.uuid(), total: z.number().int() }),
});

/** `data` del 409 "Importación en curso": la que corre (de este u otro evento) y su evento. */
export const importEnCursoDataSchema = z.object({
  importacion: z.object({ id: z.string(), eventoId: z.uuid() }),
});

/** Aviso de una fila inválida o repetida (las que ya estaban en la lista solo se cuentan). */
export const importAvisoSchema = z.object({
  fila: z.number().int(),
  identidad: z.string(),
  motivo: z.string(),
});

export const importDataSchema = z.object({ importacion: importacionSchema });
export const importProgresoDataSchema = z.object({ importacion: importacionProgresoSchema });

// Eventos SSE: el `data` de cada evento es el cuerpo de un ApiResponse / ApiError.
const eventEnvelope = {
  statusCode: z.number().int(),
  title: z.string(),
  message: z.string(),
};

export const progresoEventSchema = z.object({
  ...eventEnvelope,
  success: z.literal(true),
  data: importProgresoDataSchema,
});

export const finEventSchema = z.object({
  ...eventEnvelope,
  success: z.literal(true),
  data: importDataSchema,
  warnings: z.array(importAvisoSchema).optional(),
});

export const falloEventSchema = z.object({
  ...eventEnvelope,
  success: z.literal(false),
  /** `ImportacionData` con lo agregado hasta ahí. */
  data: z.unknown(),
});

// ---------------------------------------------------------------------------
// Propios del frontend (no son del contrato)
// ---------------------------------------------------------------------------

/** Formulario de alta y de edición: el body del contrato. */
export const participantFormSchema = participanteBodySchema;

/** Formulario del diálogo "Excluir del sorteo". */
export const exclusionFormSchema = z.object({ motivo: exclusionMotivoSchema });

/**
 * Search params de `/admin/participantes`: el evento, la búsqueda, el filtro y la página viven en
 * la URL. Todos son opcionales y lo inválido se ignora: nunca rompe la pantalla.
 */
export const participantesSearchSchema = z.object({
  evento: z
    .union([z.string(), z.number()])
    .transform(String)
    .pipe(z.string().max(100))
    .optional()
    .catch(undefined),
  // El router parsea la URL como JSON: `?buscar=123` llega como número.
  buscar: z
    .union([z.string(), z.number()])
    .transform(String)
    .pipe(z.string().max(100))
    .optional()
    .catch(undefined),
  estado: z.enum(PARTICIPANT_VIEWS).optional().catch(undefined),
  pagina: z.number().int().min(1).optional().catch(undefined),
});
