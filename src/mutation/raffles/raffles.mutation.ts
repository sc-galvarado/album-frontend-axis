import { useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';

import { raffleKeys } from '@/queries/raffles/raffles.queries';
import {
  createPrize,
  createRaffle,
  deletePrize,
  deletePrizePhoto,
  deleteRaffle,
  reorderPrizes,
  setRaffleState,
  updatePrize,
  updateRaffle,
  uploadPrizePhoto,
} from '@/services/raffles/raffles.service';
import type {
  Premio,
  PremioBody,
  Rifa,
  RifaBody,
  RifaDetalle,
  RifaEstado,
  RifaPatchBody,
} from '@/types/raffles/raffles.type';

/**
 * Mutaciones de rifas y premios. Cada una actualiza la caché de la rifa y de la lista. Los errores
 * (400, 409, 415) los maneja la pantalla junto al campo o en un diálogo: `showToast: false` apaga el
 * toast global. Un error también vuelve a pedir lo que corresponde (por si cambió por otro lado).
 */
const QUIET = { showToast: false } as const;

function refreshLists(queryClient: QueryClient) {
  return queryClient.invalidateQueries({ queryKey: raffleKeys.lists() });
}

function refreshDetail(queryClient: QueryClient, raffleId: string) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: raffleKeys.detail(raffleId) }),
    refreshLists(queryClient),
  ]);
}

/** Pone la rifa devuelta por el servidor en el detalle cargado (sin esperar al refetch). */
function patchDetailRaffle(queryClient: QueryClient, rifa: Rifa) {
  queryClient.setQueryData<RifaDetalle>(raffleKeys.detail(rifa.id), (current) =>
    current ? { ...current, rifa } : current,
  );
}

export function useCreateRaffleMutation(eventoId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: RifaBody) => createRaffle(eventoId, body),
    meta: QUIET,
    onSuccess: async () => {
      toast.success('Rifa creada');
      await refreshLists(queryClient);
    },
  });
}

export function useUpdateRaffleMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: RifaPatchBody }) => updateRaffle(id, body),
    meta: QUIET,
    onSuccess: async (rifa) => {
      toast.success('Rifa actualizada');
      patchDetailRaffle(queryClient, rifa);
      await refreshDetail(queryClient, rifa.id);
    },
    onError: () => refreshLists(queryClient),
  });
}

export function useSetRaffleStateMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, estado }: { id: string; estado: RifaEstado }) => setRaffleState(id, estado),
    meta: QUIET,
    onSuccess: async (rifa) => {
      patchDetailRaffle(queryClient, rifa);
      await refreshDetail(queryClient, rifa.id);
    },
    onError: () => refreshLists(queryClient),
  });
}

export function useDeleteRaffleMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteRaffle(id),
    meta: QUIET,
    onSuccess: async (_data, id) => {
      toast.success('Rifa eliminada');
      queryClient.removeQueries({ queryKey: raffleKeys.detail(id) });
      await refreshLists(queryClient);
    },
    onError: () => refreshLists(queryClient),
  });
}

// --- Premios ------------------------------------------------------------------

export function useCreatePrizeMutation(raffleId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: PremioBody) => createPrize(raffleId, body),
    meta: QUIET,
    onSuccess: () => refreshDetail(queryClient, raffleId),
    onError: () => refreshDetail(queryClient, raffleId),
  });
}

export function useUpdatePrizeMutation(raffleId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: Partial<PremioBody> }) => updatePrize(id, body),
    meta: QUIET,
    onSuccess: () => refreshDetail(queryClient, raffleId),
    onError: () => refreshDetail(queryClient, raffleId),
  });
}

export function useDeletePrizeMutation(raffleId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deletePrize(id),
    meta: QUIET,
    onSuccess: () => {
      toast.success('Premio eliminado');
      return refreshDetail(queryClient, raffleId);
    },
    onError: () => refreshDetail(queryClient, raffleId),
  });
}

/** El orden nuevo de los premios: `orden` 1..n según la lista. */
function renumbered(premios: Premio[]): Premio[] {
  return premios.map((premio, index) => ({ ...premio, orden: index + 1 }));
}

/**
 * Reordenar con ▲▼: el cambio se ve al instante, se manda el orden completo y, si falla, vuelve a
 * como estaba. Al terminar se vuelve a pedir la rifa (el servidor manda).
 */
export function useReorderPrizesMutation(raffleId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (premioIds: string[]) => reorderPrizes(raffleId, premioIds),
    meta: QUIET,
    onMutate: async (premioIds) => {
      await queryClient.cancelQueries({ queryKey: raffleKeys.detail(raffleId) });
      const previous = queryClient.getQueryData<RifaDetalle>(raffleKeys.detail(raffleId));
      queryClient.setQueryData<RifaDetalle>(raffleKeys.detail(raffleId), (current) => {
        if (!current) return current;
        const byId = new Map(current.premios.map((premio) => [premio.id, premio]));
        const ordered = premioIds.flatMap((id) => byId.get(id) ?? []);
        return { ...current, premios: renumbered(ordered) };
      });
      return { previous };
    },
    onError: (_error, _ids, context) => {
      if (context?.previous)
        queryClient.setQueryData(raffleKeys.detail(raffleId), context.previous);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: raffleKeys.detail(raffleId) }),
  });
}

export function useUploadPrizePhotoMutation(raffleId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, file }: { id: string; file: File }) => uploadPrizePhoto(id, file),
    meta: QUIET,
    onSuccess: () => refreshDetail(queryClient, raffleId),
    onError: () => refreshDetail(queryClient, raffleId),
  });
}

export function useDeletePrizePhotoMutation(raffleId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deletePrizePhoto(id),
    meta: QUIET,
    onSuccess: () => refreshDetail(queryClient, raffleId),
    onError: () => refreshDetail(queryClient, raffleId),
  });
}
