import type { z } from 'zod';

import type {
  asistenciaBodySchema,
  exclusionBodySchema,
  exclusionFormSchema,
  falloEventSchema,
  finEventSchema,
  importAvisoSchema,
  importBodySchema,
  importDataSchema,
  importEnCursoDataSchema,
  importFilaSchema,
  importIniciadaDataSchema,
  importProgresoDataSchema,
  importacionProgresoSchema,
  importacionSchema,
  paginacionSchema,
  participanteBodySchema,
  participanteDataSchema,
  participanteEventoSchema,
  participantePatchBodySchema,
  participantFormSchema,
  participantesDataSchema,
  participantesSearchSchema,
  progresoEventSchema,
  resumenSchema,
} from '@/schemas/participants/event-participants.schema';

/** Un participante de la lista de un evento (la persona, su boleto, su asistencia y su exclusión). */
export type ParticipanteEvento = z.infer<typeof participanteEventoSchema>;
export type Paginacion = z.infer<typeof paginacionSchema>;
export type Resumen = z.infer<typeof resumenSchema>;
export type ParticipantesData = z.infer<typeof participantesDataSchema>;
export type ParticipanteData = z.infer<typeof participanteDataSchema>;
export type ParticipanteBody = z.infer<typeof participanteBodySchema>;
export type ParticipantePatchBody = z.infer<typeof participantePatchBodySchema>;
export type ParticipantFormValues = z.input<typeof participantFormSchema>;
export type AsistenciaBody = z.infer<typeof asistenciaBodySchema>;
export type ExclusionBody = z.infer<typeof exclusionBodySchema>;
export type ExclusionFormValues = z.input<typeof exclusionFormSchema>;

/** Participante guardado y los avisos de la API (nombre conservado, persona en otros eventos). */
export interface SavedParticipante {
  participante: ParticipanteEvento;
  warnings: string[];
}

/** Search params de la pantalla (lo que vive en la URL). */
export type ParticipantesSearch = z.infer<typeof participantesSearchSchema>;
/** Lo que se elige en la pantalla (incluye Ganadores). */
export type ParticipantesView = NonNullable<ParticipantesSearch['estado']>;
/** Los filtros del listado de la API. */
export type ParticipantesFilter = Exclude<ParticipantesView, 'ganadores'>;
/** Params de GET /api/eventos/:eventoId/participantes. */
export interface ParticipantesParams {
  buscar?: string;
  estado: ParticipantesFilter;
  pagina: number;
  porPagina?: number;
}

export type ImportFila = z.infer<typeof importFilaSchema>;
export type ImportBody = z.infer<typeof importBodySchema>;
export type Importacion = z.infer<typeof importacionSchema>;
export type ImportacionProgreso = z.infer<typeof importacionProgresoSchema>;
export type ImportProgresoData = z.infer<typeof importProgresoDataSchema>;
export type ImportAviso = z.infer<typeof importAvisoSchema>;
export type ImportData = z.infer<typeof importDataSchema>;
export type ImportIniciadaData = z.infer<typeof importIniciadaDataSchema>;
export type ImportEnCursoData = z.infer<typeof importEnCursoDataSchema>;
export type ProgresoEvent = z.infer<typeof progresoEventSchema>;
export type FinEvent = z.infer<typeof finEventSchema>;
export type FalloEvent = z.infer<typeof falloEventSchema>;
