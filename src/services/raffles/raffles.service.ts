import { parseApiData } from '@/features/axios/helpers/api-response.helper';
import { api } from '@/features/axios/lib/axios.lib';
import {
  prizeDataSchema,
  raffleDataSchema,
  raffleDetailDataSchema,
  rafflesDataSchema,
} from '@/schemas/raffles/raffles.schema';
import type {
  Premio,
  PremioBody,
  Rifa,
  RifaBody,
  RifaDetalle,
  RifaEstado,
  RifaPatchBody,
} from '@/types/raffles/raffles.type';

/** Timeout de la subida de la foto de un premio (hasta 15 MB). */
export const PRIZE_PHOTO_TIMEOUT = 120_000;

const id = encodeURIComponent;

/** GET /api/eventos/:eventoId/rifas (Admin): de la más nueva a la más vieja. */
export async function listRaffles(eventoId: string, signal?: AbortSignal): Promise<Rifa[]> {
  const response = await api.get<unknown>(`/eventos/${id(eventoId)}/rifas`, { signal });
  return parseApiData(rafflesDataSchema, response).rifas;
}

/** POST /api/eventos/:eventoId/rifas */
export async function createRaffle(eventoId: string, body: RifaBody): Promise<Rifa> {
  const response = await api.post<unknown>(`/eventos/${id(eventoId)}/rifas`, body);
  return parseApiData(raffleDataSchema, response).rifa;
}

/** GET /api/rifas/:rifaId: la rifa con su evento, sus premios en orden y el resumen. */
export async function getRaffle(raffleId: string, signal?: AbortSignal): Promise<RifaDetalle> {
  const response = await api.get<unknown>(`/rifas/${id(raffleId)}`, { signal });
  return parseApiData(raffleDetailDataSchema, response);
}

/** PATCH /api/rifas/:rifaId */
export async function updateRaffle(raffleId: string, body: RifaPatchBody): Promise<Rifa> {
  const response = await api.patch<unknown>(`/rifas/${id(raffleId)}`, body);
  return parseApiData(raffleDataSchema, response).rifa;
}

/** PUT /api/rifas/:rifaId/estado (idempotente). */
export async function setRaffleState(raffleId: string, estado: RifaEstado): Promise<Rifa> {
  const response = await api.put<unknown>(`/rifas/${id(raffleId)}/estado`, { estado });
  return parseApiData(raffleDataSchema, response).rifa;
}

/** DELETE /api/rifas/:rifaId: la rifa con sus premios y sus fotos. */
export async function deleteRaffle(raffleId: string): Promise<void> {
  await api.delete(`/rifas/${id(raffleId)}`);
}

/** POST /api/rifas/:rifaId/premios: va al final del orden. */
export async function createPrize(raffleId: string, body: PremioBody): Promise<Premio> {
  const response = await api.post<unknown>(`/rifas/${id(raffleId)}/premios`, body);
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

/** PUT /api/rifas/:rifaId/premios/orden: el orden completo (exactamente los premios de la rifa). */
export async function reorderPrizes(raffleId: string, premioIds: string[]): Promise<void> {
  await api.put(`/rifas/${id(raffleId)}/premios/orden`, { premioIds });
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
