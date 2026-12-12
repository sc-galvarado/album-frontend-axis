import { queryOptions } from '@tanstack/react-query';

import {
  getDrawScreen,
  getEventWinners,
  getRaffle,
  getResults,
  listRaffles,
} from '@/services/raffles/raffles.service';

/** Query keys de las rifas (único lugar donde se definen). */
export const raffleKeys = {
  all: ['raffles'] as const,
  lists: () => [...raffleKeys.all, 'list'] as const,
  list: (eventoId: string) => [...raffleKeys.lists(), eventoId] as const,
  details: () => [...raffleKeys.all, 'detail'] as const,
  detail: (raffleId: string) => [...raffleKeys.details(), raffleId] as const,
  draw: (raffleId: string) => [...raffleKeys.all, 'draw', raffleId] as const,
  results: (raffleId: string) => [...raffleKeys.all, 'results', raffleId] as const,
  winners: (eventoId: string) => [...raffleKeys.all, 'winners', eventoId] as const,
};

/** Las rifas de un evento. Un error lo muestra la pantalla (no el toast). */
export function rafflesListOptions(eventoId: string) {
  return queryOptions({
    queryKey: raffleKeys.list(eventoId),
    queryFn: ({ signal }) => listRaffles(eventoId, signal),
    meta: { showToast: false },
  });
}

/** Una rifa con su inventario. Un 404 lo maneja la pantalla. */
export function raffleDetailOptions(raffleId: string) {
  return queryOptions({
    queryKey: raffleKeys.detail(raffleId),
    queryFn: ({ signal }) => getRaffle(raffleId, signal),
    retry: false,
    meta: { showToast: false },
  });
}

/**
 * La pantalla de sorteo. Siempre se pide de nuevo al abrir (lo que se proyecta no puede estar viejo)
 * y no se renueva sola al volver a la ventana: durante la tómbola no puede cambiar nada.
 */
export function raffleDrawOptions(raffleId: string) {
  return queryOptions({
    queryKey: raffleKeys.draw(raffleId),
    queryFn: ({ signal }) => getDrawScreen(raffleId, signal),
    staleTime: 0,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    meta: { showToast: false },
  });
}

/** Los resultados de una rifa. Siempre al día: se pide de nuevo al abrir. */
export function raffleResultsOptions(raffleId: string) {
  return queryOptions({
    queryKey: raffleKeys.results(raffleId),
    queryFn: ({ signal }) => getResults(raffleId, signal),
    staleTime: 0,
    retry: false,
    meta: { showToast: false },
  });
}

/** Los ganadores de un evento (Participantes: contador, filtro y marca "Ganó"). */
export function eventWinnersOptions(eventoId: string) {
  return queryOptions({
    queryKey: raffleKeys.winners(eventoId),
    queryFn: ({ signal }) => getEventWinners(eventoId, signal),
    staleTime: 0,
    meta: { showToast: false },
  });
}
