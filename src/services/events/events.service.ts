import { readBlobError } from '@/features/axios/helpers/api-error.helper';
import { parseApiData, parseApiResponse } from '@/features/axios/helpers/api-response.helper';
import { api } from '@/features/axios/lib/axios.lib';
import { eventoDataSchema, eventosDataSchema } from '@/schemas/events/events.schema';
import type {
  Evento,
  EventoBody,
  EventoData,
  EventoPatchBody,
  EventosData,
  EventQr,
  QrFormat,
  SavedEvento,
} from '@/types/events/events.type';

/** GET /api/eventos: todos, del más reciente al más viejo. */
export async function list(signal?: AbortSignal): Promise<EventosData> {
  const response = await api.get<unknown>('/eventos', { signal });
  return parseApiData(eventosDataSchema, response);
}

/** GET /api/eventos/:id */
export async function get(id: string, signal?: AbortSignal): Promise<EventoData> {
  const response = await api.get<unknown>(`/eventos/${id}`, { signal });
  return parseApiData(eventoDataSchema, response);
}

/** POST /api/eventos (201). 409 si el enlace ya existe. */
export async function create(body: EventoBody): Promise<SavedEvento> {
  const response = await api.post<unknown>('/eventos', body);
  return toSaved(parseApiResponse(eventoDataSchema, response));
}

/** PATCH /api/eventos/:id. `warnings` trae el aviso si cambió el enlace. */
export async function update(id: string, body: Partial<EventoBody>): Promise<SavedEvento> {
  const response = await api.patch<unknown>(`/eventos/${id}`, body satisfies EventoPatchBody);
  return toSaved(parseApiResponse(eventoDataSchema, response));
}

/** El evento y el título y mensaje de la API (para el toast). */
export interface EventoChange {
  evento: Evento;
  title: string;
  message: string;
}

function toChange(parsed: { data: EventoData; title: string; message: string }): EventoChange {
  return { evento: parsed.data.evento, title: parsed.title, message: parsed.message };
}

/** POST /api/eventos/:id/finalizar: ya no se suben fotos ni se editan descripciones. */
export async function finalize(id: string): Promise<EventoChange> {
  const response = await api.post<unknown>(`/eventos/${id}/finalizar`, {});
  return toChange(parseApiResponse(eventoDataSchema, response));
}

/** POST /api/eventos/:id/reabrir */
export async function reopen(id: string): Promise<EventoChange> {
  const response = await api.post<unknown>(`/eventos/${id}/reabrir`, {});
  return toChange(parseApiResponse(eventoDataSchema, response));
}

/** DELETE /api/eventos/:id. 409 si ya tiene participantes, fotos o sorteos. */
export async function remove(id: string): Promise<void> {
  await api.delete<unknown>(`/eventos/${id}`);
}

function toSaved(parsed: { data: EventoData; warnings: unknown[] }): SavedEvento {
  return {
    evento: parsed.data.evento,
    warnings: parsed.warnings.filter((warning): warning is string => typeof warning === 'string'),
  };
}

/** Nombre de archivo del `Content-Disposition: attachment; filename="qr-<slug>.png"`. */
export function filenameFromDisposition(header: unknown, fallback: string): string {
  if (typeof header !== 'string') return fallback;
  const match = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(header);
  return match?.[1] ? decodeURIComponent(match[1]) : fallback;
}

/**
 * GET /api/eventos/:id/qr?formato=png|svg: la única respuesta que no es `ApiResponse` (binaria).
 * Los errores sí llegan como `ApiError` JSON: como se pidió un `blob`, se leen de vuelta para que
 * `getApiErrorInfo` y el interceptor de 401 los vean como siempre.
 */
export async function downloadQr(id: string, format: QrFormat = 'png'): Promise<EventQr> {
  try {
    const response = await api.get<Blob>(`/eventos/${id}/qr`, {
      params: { formato: format },
      responseType: 'blob',
      headers: { Accept: '*/*' },
    });
    return {
      blob: response.data,
      filename: filenameFromDisposition(
        (response.headers as Record<string, unknown>)['content-disposition'],
        `qr-evento.${format}`,
      ),
    };
  } catch (error) {
    throw await readBlobError(error);
  }
}
