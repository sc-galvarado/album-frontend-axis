import {
  parseApiData,
  parseApiResponse,
  type ParsedApiResponse,
} from '@/features/axios/helpers/api-response.helper';
import { api } from '@/features/axios/lib/axios.lib';
import {
  annulDataSchema,
  drawResultDataSchema,
  drawScreenDataSchema,
  eventWinnersDataSchema,
  prizeDataSchema,
  raffleDataSchema,
  raffleDetailDataSchema,
  rafflesDataSchema,
  resultsDataSchema,
} from '@/schemas/raffles/raffles.schema';
import type {
  AgregarLugaresBody,
  AnulacionSorteo,
  DividirBody,
  GanadoresEvento,
  ImportarPremiosBody,
  ModoBloque,
  PantallaTombola,
  Premio,
  PremioBody,
  ResultadoSorteo,
  ResultadosSorteo,
  Sorteo,
  SorteoBody,
  SorteoDetalle,
  SorteoEstado,
  SorteoPatchBody,
} from '@/types/raffles/raffles.type';

/** Timeout de la subida de la foto de un premio (hasta 15 MB). */
export const PRIZE_PHOTO_TIMEOUT = 120_000;

/** Timeout de la importación de premios (hasta 20.000 filas). */
export const IMPORT_PRIZES_TIMEOUT = 60_000;

const id = encodeURIComponent;

/** GET /api/eventos/:eventoId/sorteos (Admin): del más nuevo al más viejo. */
export async function listRaffles(eventoId: string, signal?: AbortSignal): Promise<Sorteo[]> {
  const response = await api.get<unknown>(`/eventos/${id(eventoId)}/sorteos`, { signal });
  return parseApiData(rafflesDataSchema, response).sorteos;
}

/** POST /api/eventos/:eventoId/sorteos */
export async function createRaffle(eventoId: string, body: SorteoBody): Promise<Sorteo> {
  const response = await api.post<unknown>(`/eventos/${id(eventoId)}/sorteos`, body);
  return parseApiData(raffleDataSchema, response).sorteo;
}

/** GET /api/sorteos/:sorteoId: el sorteo con su evento, sus premios en orden y el resumen. */
export async function getRaffle(raffleId: string, signal?: AbortSignal): Promise<SorteoDetalle> {
  const response = await api.get<unknown>(`/sorteos/${id(raffleId)}`, { signal });
  return parseApiData(raffleDetailDataSchema, response);
}

/** PATCH /api/sorteos/:sorteoId */
export async function updateRaffle(raffleId: string, body: SorteoPatchBody): Promise<Sorteo> {
  const response = await api.patch<unknown>(`/sorteos/${id(raffleId)}`, body);
  return parseApiData(raffleDataSchema, response).sorteo;
}

/** PUT /api/sorteos/:sorteoId/estado (idempotente). */
export async function setRaffleState(raffleId: string, estado: SorteoEstado): Promise<Sorteo> {
  const response = await api.put<unknown>(`/sorteos/${id(raffleId)}/estado`, { estado });
  return parseApiData(raffleDataSchema, response).sorteo;
}

/** DELETE /api/sorteos/:sorteoId: el sorteo con sus premios y sus fotos. */
export async function deleteRaffle(raffleId: string): Promise<void> {
  await api.delete(`/sorteos/${id(raffleId)}`);
}

/** POST /api/sorteos/:sorteoId/premios: va al final del orden. */
export async function createPrize(raffleId: string, body: PremioBody): Promise<Premio> {
  const response = await api.post<unknown>(`/sorteos/${id(raffleId)}/premios`, body);
  return parseApiData(prizeDataSchema, response).premio;
}

/** PATCH /api/premios/:premioId */
export async function updatePrize(prizeId: string, body: Partial<PremioBody>): Promise<Premio> {
  const response = await api.patch<unknown>(`/premios/${id(prizeId)}`, body);
  return parseApiData(prizeDataSchema, response).premio;
}

/** DELETE /api/premios/:premioId: borra el premio y su foto; el orden se recompacta. */
export async function deletePrize(prizeId: string): Promise<void> {
  await api.delete(`/premios/${id(prizeId)}`);
}

/** PUT /api/sorteos/:sorteoId/premios/orden: el orden completo (exactamente los premios del sorteo). */
export async function reorderPrizes(raffleId: string, premioIds: string[]): Promise<void> {
  await api.put(`/sorteos/${id(raffleId)}/premios/orden`, { premioIds });
}

/** PUT /api/premios/:premioId/foto (multipart, campo `foto`): reemplaza la anterior. */
export async function uploadPrizePhoto(prizeId: string, file: File): Promise<Premio> {
  const form = new FormData();
  form.append('foto', file);
  const response = await api.put<unknown>(`/premios/${id(prizeId)}/foto`, form, {
    timeout: PRIZE_PHOTO_TIMEOUT,
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return parseApiData(prizeDataSchema, response).premio;
}

/** DELETE /api/premios/:premioId/foto */
export async function deletePrizePhoto(prizeId: string): Promise<Premio> {
  const response = await api.delete<unknown>(`/premios/${id(prizeId)}/foto`);
  return parseApiData(prizeDataSchema, response).premio;
}

// --- Bloques y lugares (fase 2): cada operación responde con el detalle completo del sorteo ---

/**
 * POST /api/sorteos/:sorteoId/bloques/dividir: rearma los bloques pendientes en cascada (cada
 * escalón con su tamaño y modo; lo que sobra va a un último bloque con el modo de `sobrantes`).
 */
export async function splitBlocks(raffleId: string, body: DividirBody): Promise<SorteoDetalle> {
  const response = await api.post<unknown>(`/sorteos/${id(raffleId)}/bloques/dividir`, body);
  return parseApiData(raffleDetailDataSchema, response);
}

/** POST /api/sorteos/:sorteoId/bloques: un bloque vacío al final. */
export async function createBlock(raffleId: string): Promise<SorteoDetalle> {
  const response = await api.post<unknown>(`/sorteos/${id(raffleId)}/bloques`, {});
  return parseApiData(raffleDetailDataSchema, response);
}

/** DELETE /api/bloques/:bloqueId: sus lugares vuelven a sin asignar. */
export async function deleteBlock(blockId: string): Promise<SorteoDetalle> {
  const response = await api.delete<unknown>(`/bloques/${id(blockId)}`);
  return parseApiData(raffleDetailDataSchema, response);
}

/** PUT /api/sorteos/:sorteoId/bloques/orden: exactamente los bloques pendientes, en el orden nuevo. */
export async function reorderBlocks(raffleId: string, bloqueIds: string[]): Promise<SorteoDetalle> {
  const response = await api.put<unknown>(`/sorteos/${id(raffleId)}/bloques/orden`, { bloqueIds });
  return parseApiData(raffleDetailDataSchema, response);
}

/** PUT /api/lugares/:lugarId/bloque: a un bloque o (con `null`) a sin asignar. */
export async function moveSlot(slotId: string, bloqueId: string | null): Promise<SorteoDetalle> {
  const response = await api.put<unknown>(`/lugares/${id(slotId)}/bloque`, { bloqueId });
  return parseApiData(raffleDetailDataSchema, response);
}

/** DELETE /api/lugares/:lugarId: solo sin asignar; baja la cantidad del premio. */
export async function deleteSlot(slotId: string): Promise<SorteoDetalle> {
  const response = await api.delete<unknown>(`/lugares/${id(slotId)}`);
  return parseApiData(raffleDetailDataSchema, response);
}

/** POST /api/bloques/:bloqueId/lugares: suma lugares sin asignar de varios premios al bloque. */
export async function addBlockSlots(
  blockId: string,
  body: AgregarLugaresBody,
): Promise<SorteoDetalle> {
  const response = await api.post<unknown>(`/bloques/${id(blockId)}/lugares`, body);
  return parseApiData(raffleDetailDataSchema, response);
}

/** PUT /api/bloques/:bloqueId/modo: Completo, 1 a 1 o 5 a 5 (solo sin ganadores). */
export async function setBlockMode(blockId: string, modo: ModoBloque): Promise<SorteoDetalle> {
  const response = await api.put<unknown>(`/bloques/${id(blockId)}/modo`, { modo });
  return parseApiData(raffleDetailDataSchema, response);
}

/**
 * POST /api/sorteos/:sorteoId/premios/importar: la carga inicial de un sorteo sin premios, con las
 * filas crudas que leyó el navegador. Responde con el detalle y los `warnings` (hojas salteadas).
 */
export async function importPrizes(
  raffleId: string,
  body: ImportarPremiosBody,
): Promise<ParsedApiResponse<SorteoDetalle>> {
  const response = await api.post<unknown>(`/sorteos/${id(raffleId)}/premios/importar`, body, {
    timeout: IMPORT_PRIZES_TIMEOUT,
  });
  return parseApiResponse(raffleDetailDataSchema, response);
}

// --- Sorteo (fase 3) -------------------------------------------------------------------

/** GET /api/sorteos/:sorteoId/tombola: lo que necesita la tómbola. */
export async function getDrawScreen(
  raffleId: string,
  signal?: AbortSignal,
): Promise<PantallaTombola> {
  const response = await api.get<unknown>(`/sorteos/${id(raffleId)}/tombola`, { signal });
  return parseApiData(drawScreenDataSchema, response);
}

/**
 * POST /api/bloques/:bloqueId/sortear: el backend elige y guarda a todos los ganadores del bloque (a uno solo en un bloque 1 a 1).
 * Nunca se reintenta: si la respuesta se pierde, se vuelve a pedir la pantalla.
 */
export async function drawBlock(blockId: string): Promise<ResultadoSorteo> {
  const response = await api.post<unknown>(`/bloques/${id(blockId)}/sortear`, {});
  return parseApiData(drawResultDataSchema, response);
}

// --- Resultados y volver a sortear (fase 4) ------------------------------------------------

/** POST /api/bloques/:bloqueId/anular: borra los ganadores del bloque y lo deja pendiente. */
export async function annulBlock(blockId: string): Promise<AnulacionSorteo> {
  const response = await api.post<unknown>(`/bloques/${id(blockId)}/anular`, {});
  return parseApiData(annulDataSchema, response);
}

/** GET /api/sorteos/:sorteoId/resultados */
export async function getResults(
  raffleId: string,
  signal?: AbortSignal,
): Promise<ResultadosSorteo> {
  const response = await api.get<unknown>(`/sorteos/${id(raffleId)}/resultados`, { signal });
  return parseApiData(resultsDataSchema, response);
}

/** GET /api/eventos/:eventoId/ganadores: los ganadores del evento, de todos sus sorteos. */
export async function getEventWinners(
  eventoId: string,
  signal?: AbortSignal,
): Promise<GanadoresEvento> {
  const response = await api.get<unknown>(`/eventos/${id(eventoId)}/ganadores`, { signal });
  return parseApiData(eventWinnersDataSchema, response);
}
