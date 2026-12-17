import { z } from 'zod';

import {
  parseApiData,
  parseApiResponse,
  type ParsedApiResponse,
} from '@/features/axios/helpers/api-response.helper';
import { api } from '@/features/axios/lib/axios.lib';
import { normalizeIdentidad } from '@/lib/identidad';
import {
  importAvisoSchema,
  importDataSchema,
  importIniciadaDataSchema,
  participanteDataSchema,
  participantesDataSchema,
} from '@/schemas/participants/event-participants.schema';
import {
  eventoParticipanteDataSchema,
  eventosParticipanteDataSchema,
  participanteMeDataSchema,
  registroDataSchema,
} from '@/schemas/participants/participants.schema';
import type {
  AsistenciaBody,
  ImportAviso,
  ImportBody,
  ImportData,
  ImportIniciadaData,
  ParticipanteBody,
  ParticipantePatchBody,
  ParticipantesData,
  ParticipantesParams,
  SavedParticipante,
} from '@/types/participants/event-participants.type';
import type {
  EventoParticipante,
  MisEventosData,
  ParticipanteMeData,
  RegistroBody,
  RegistroData,
} from '@/types/participants/participants.type';

/**
 * POST /api/participantes/registro: 200 con el contacto de la lista por su identidad (404 si no existe)
 * y devuelve el token del dispositivo.
 */
export async function register(body: RegistroBody): Promise<RegistroData> {
  const response = await api.post<unknown>('/participantes/registro', body);
  return parseApiData(registroDataSchema, response);
}

/** GET /api/participantes/me: el participante del token (`X-Device-Token`), o 401. */
export async function me(signal?: AbortSignal): Promise<ParticipanteMeData> {
  const response = await api.get<unknown>('/participantes/me', { signal });
  return parseApiData(participanteMeDataSchema, response);
}

/** GET /api/participantes/me/eventos: los eventos en cuya lista está la persona (más reciente primero). */
export async function listMyEvents(signal?: AbortSignal): Promise<MisEventosData> {
  const response = await api.get<unknown>('/participantes/me/eventos', { signal });
  return parseApiData(eventosParticipanteDataSchema, response);
}

/**
 * GET /api/participantes/me/eventos/:slug: entra a un evento. 403 si la persona no
 * está en la lista, 404 si el evento no existe (o el slug no es válido), 401 si el token no vale.
 */
export async function getMyEvent(slug: string, signal?: AbortSignal): Promise<EventoParticipante> {
  const response = await api.get<unknown>(`/participantes/me/eventos/${encodeURIComponent(slug)}`, {
    signal,
  });
  return parseApiData(eventoParticipanteDataSchema, response).evento;
}

// ---------------------------------------------------------------------------
// Lista de un evento (Admin)
// ---------------------------------------------------------------------------

const base = (eventoId: string) => `/eventos/${encodeURIComponent(eventoId)}/participantes`;

const warningsSchema = z.array(z.string());

function toSaved(response: Parameters<typeof parseApiResponse>[1]): SavedParticipante {
  const parsed = parseApiResponse(participanteDataSchema, response);
  const warnings = warningsSchema.safeParse(parsed.warnings);
  return {
    participante: parsed.data.participante,
    warnings: warnings.success ? warnings.data : [],
  };
}

/**
 * El texto de búsqueda como va a la API. Si es una identidad de solo dígitos (con guiones o espacios),
 * va sin ellos (`normalizeIdentidad`); un nombre va tal cual. Vacío, no se manda.
 */
function searchTerm(buscar: string | undefined): string | undefined {
  const text = buscar?.trim() ?? '';
  if (text === '') return undefined;
  return /^[\d\s-]+$/.test(text) ? normalizeIdentidad(text) : buscar;
}

/** GET /api/eventos/:eventoId/participantes: lista paginada con el resumen del evento completo. */
export async function list(
  eventoId: string,
  params: ParticipantesParams,
  signal?: AbortSignal,
): Promise<ParticipantesData> {
  const response = await api.get<unknown>(base(eventoId), {
    params: {
      buscar: searchTerm(params.buscar),
      estado: params.estado,
      pagina: params.pagina,
      porPagina: params.porPagina,
    },
    signal,
  });
  return parseApiData(participantesDataSchema, response);
}

/** POST /api/eventos/:eventoId/participantes: alta manual (201). 409 si ya está en la lista. */
export async function create(eventoId: string, body: ParticipanteBody): Promise<SavedParticipante> {
  return toSaved(await api.post<unknown>(base(eventoId), body));
}

/** PATCH /api/eventos/:eventoId/participantes/:id: edita a la persona (es global). */
export async function update(
  eventoId: string,
  id: string,
  body: ParticipantePatchBody,
): Promise<SavedParticipante> {
  return toSaved(await api.patch<unknown>(`${base(eventoId)}/${id}`, body));
}

/** PUT .../:id/asistencia: marca presente o vuelve a invitado (idempotente). */
export async function setAttendance(
  eventoId: string,
  id: string,
  body: AsistenciaBody,
): Promise<SavedParticipante> {
  return toSaved(await api.put<unknown>(`${base(eventoId)}/${id}/asistencia`, body));
}

/** DELETE .../:id: quita de la lista (la persona no se borra). Un 409 trae su motivo. */
export async function remove(eventoId: string, id: string): Promise<void> {
  await api.delete<unknown>(`${base(eventoId)}/${id}`);
}

// ---------------------------------------------------------------------------
// Importación
// ---------------------------------------------------------------------------

/** Avance de la subida (lo que entrega Axios en `onUploadProgress`). */
export interface UploadProgress {
  loaded: number;
  total?: number;
}

/** Timeout de la subida de la importación (hasta 10 MB de JSON): más largo que los 10 s por defecto. */
export const IMPORT_UPLOAD_TIMEOUT = 120_000;

/**
 * POST /api/eventos/:eventoId/participantes/importaciones: manda las filas ya leídas y devuelve
 * `202` con el id de la importación. El procesamiento sigue en el servidor (el avance llega por SSE).
 */
export async function startImport(
  eventoId: string,
  body: ImportBody,
  onUploadProgress?: (event: UploadProgress) => void,
): Promise<ImportIniciadaData> {
  const response = await api.post<unknown>(`${base(eventoId)}/importaciones`, body, {
    timeout: IMPORT_UPLOAD_TIMEOUT,
    onUploadProgress,
  });
  return parseApiData(importIniciadaDataSchema, response);
}

/** Estado de una importación (`GET /api/participantes/importaciones/:id`), con su mensaje y sus avisos. */
export interface ImportStatus {
  message: string;
  data: ImportData;
  warnings: ImportAviso[];
}

/** GET /api/participantes/importaciones/:id: lo usa el frontend si el stream se corta. */
export async function getImport(id: string): Promise<ImportStatus> {
  const response = await api.get<unknown>(`/participantes/importaciones/${encodeURIComponent(id)}`);
  const parsed: ParsedApiResponse<ImportData> = parseApiResponse(importDataSchema, response);
  const warnings = z.array(importAvisoSchema).safeParse(parsed.warnings);
  return {
    message: parsed.message,
    data: parsed.data,
    warnings: warnings.success ? warnings.data : [],
  };
}
