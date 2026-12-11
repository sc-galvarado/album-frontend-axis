import { queryOptions } from '@tanstack/react-query';

import { getRaffle, listRaffles } from '@/services/raffles/raffles.service';

/** Query keys de las rifas (único lugar donde se definen). */
export const raffleKeys = {
  all: ['raffles'] as const,
  lists: () => [...raffleKeys.all, 'list'] as const,
  list: (eventoId: string) => [...raffleKeys.lists(), eventoId] as const,
  details: () => [...raffleKeys.all, 'detail'] as const,
  detail: (raffleId: string) => [...raffleKeys.details(), raffleId] as const,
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
