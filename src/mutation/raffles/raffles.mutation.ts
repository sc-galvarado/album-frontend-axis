import { useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';

import { moveSlotInDetail, reorderBlocksInDetail } from '@/features/raffles/raffle-detail';
import { raffleKeys } from '@/queries/raffles/raffles.queries';
import {
  createBlock,
  createPrize,
  createRaffle,
  deletePrize,
  deleteBlock,
  deletePrizePhoto,
  deleteRaffle,
  addBlockSlots,
  importPrizes,
  annulBlock,
  deleteSlot,
  drawBlock,
  moveSlot,
  reorderBlocks,
  reorderPrizes,
  setBlockMode,
  setRaffleState,
  splitBlocks,
  updatePrize,
  updateRaffle,
  uploadPrizePhoto,
} from '@/services/raffles/raffles.service';
import type {
  AgregarLugaresBody,
  DividirBody,
  ImportarPremiosBody,
  ModoBloque,
  Premio,
  PremioBody,
  Sorteo,
  SorteoBody,
  SorteoDetalle,
  SorteoEstado,
  SorteoPatchBody,
} from '@/types/raffles/raffles.type';

/**
 * Mutaciones de sorteos y premios. Cada una actualiza la caché del sorteo y de la lista. Los errores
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

/** Pone el sorteo devuelta por el servidor en el detalle cargado (sin esperar al refetch). */
function patchDetailRaffle(queryClient: QueryClient, sorteo: Sorteo) {
  queryClient.setQueryData<SorteoDetalle>(raffleKeys.detail(sorteo.id), (current) =>
    current ? { ...current, sorteo } : current,
  );
}

export function useCreateRaffleMutation(eventoId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: SorteoBody) => createRaffle(eventoId, body),
    meta: QUIET,
    onSuccess: async () => {
      toast.success('Sorteo creado');
      await refreshLists(queryClient);
    },
  });
}

export function useUpdateRaffleMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: SorteoPatchBody }) => updateRaffle(id, body),
    meta: QUIET,
    onSuccess: async (sorteo) => {
      toast.success('Sorteo actualizado');
      patchDetailRaffle(queryClient, sorteo);
      await refreshDetail(queryClient, sorteo.id);
    },
    onError: () => refreshLists(queryClient),
  });
}

export function useSetRaffleStateMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, estado }: { id: string; estado: SorteoEstado }) =>
      setRaffleState(id, estado),
    meta: QUIET,
    onSuccess: async (sorteo) => {
      patchDetailRaffle(queryClient, sorteo);
      await refreshDetail(queryClient, sorteo.id);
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
      toast.success('Sorteo eliminado');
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
 * como estaba. Al terminar se vuelve a pedir el sorteo (el servidor manda).
 */
export function useReorderPrizesMutation(raffleId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (premioIds: string[]) => reorderPrizes(raffleId, premioIds),
    meta: QUIET,
    onMutate: async (premioIds) => {
      await queryClient.cancelQueries({ queryKey: raffleKeys.detail(raffleId) });
      const previous = queryClient.getQueryData<SorteoDetalle>(raffleKeys.detail(raffleId));
      queryClient.setQueryData<SorteoDetalle>(raffleKeys.detail(raffleId), (current) => {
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

// --- Bloques y lugares (fase 2) ----------------------------------------------------
// Cada operación responde con el detalle completo del sorteo: reemplaza la caché del detalle.

function replaceDetail(queryClient: QueryClient, raffleId: string, detail: SorteoDetalle) {
  queryClient.setQueryData(raffleKeys.detail(raffleId), detail);
  return refreshLists(queryClient);
}

export function useSplitBlocksMutation(raffleId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: DividirBody) => splitBlocks(raffleId, body),
    meta: QUIET,
    onSuccess: (detail) => replaceDetail(queryClient, raffleId, detail),
    onError: () => refreshDetail(queryClient, raffleId),
  });
}

export function useCreateBlockMutation(raffleId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => createBlock(raffleId),
    meta: QUIET,
    onSuccess: (detail) => replaceDetail(queryClient, raffleId, detail),
    onError: () => refreshDetail(queryClient, raffleId),
  });
}

export function useDeleteBlockMutation(raffleId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (blockId: string) => deleteBlock(blockId),
    meta: QUIET,
    onSuccess: (detail) => replaceDetail(queryClient, raffleId, detail),
    onError: () => refreshDetail(queryClient, raffleId),
  });
}

/** Agregar premios a un bloque: responde con el detalle completo. El error lo muestra el diálogo. */
export function useAddSlotsMutation(raffleId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      blockId,
      premios,
    }: {
      blockId: string;
      premios: AgregarLugaresBody['premios'];
    }) => addBlockSlots(blockId, { premios }),
    meta: QUIET,
    retry: false,
    onSuccess: (detail) => replaceDetail(queryClient, raffleId, detail),
    onError: () => refreshDetail(queryClient, raffleId),
  });
}

/** El selector de modo de un bloque (Completo, 1 a 1, 5 a 5): responde con el detalle completo. */
export function useSetBlockModeMutation(raffleId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ blockId, modo }: { blockId: string; modo: ModoBloque }) =>
      setBlockMode(blockId, modo),
    meta: QUIET,
    onSuccess: (detail) => replaceDetail(queryClient, raffleId, detail),
    onError: () => refreshDetail(queryClient, raffleId),
  });
}

/**
 * Importar premios desde Excel (la carga inicial de un sorteo sin premios): reemplaza el detalle en
 * la caché. El error lo muestra el diálogo (la lista del 400 o el mensaje del 409).
 */
export function useImportPrizesMutation(raffleId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: ImportarPremiosBody) => importPrizes(raffleId, body),
    meta: QUIET,
    retry: false,
    onSuccess: ({ data }) => replaceDetail(queryClient, raffleId, data),
    onError: () => refreshDetail(queryClient, raffleId),
  });
}

/** Eliminar un lugar sin asignar del inventario (baja la cantidad del premio). */
export function useDeleteSlotMutation(raffleId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (slotId: string) => deleteSlot(slotId),
    meta: QUIET,
    onSuccess: (detail) => replaceDetail(queryClient, raffleId, detail),
    onError: () => refreshDetail(queryClient, raffleId),
  });
}

/**
 * Optimista: aplica `change` al detalle cargado y, si el servidor rechaza, vuelve a como estaba.
 * Si hay varias seguidas, solo la última respuesta reemplaza la caché (las demás ya se ven).
 */
function optimisticDetail<TVariables>(
  queryClient: QueryClient,
  raffleId: string,
  key: readonly unknown[],
  change: (detail: SorteoDetalle, variables: TVariables) => SorteoDetalle,
) {
  const detailKey = raffleKeys.detail(raffleId);
  return {
    mutationKey: key,
    onMutate: async (variables: TVariables) => {
      await queryClient.cancelQueries({ queryKey: detailKey });
      const previous = queryClient.getQueryData<SorteoDetalle>(detailKey);
      queryClient.setQueryData<SorteoDetalle>(detailKey, (current) =>
        current ? change(current, variables) : current,
      );
      return { previous };
    },
    onError: (_error: unknown, _variables: TVariables, context?: { previous?: SorteoDetalle }) => {
      if (context?.previous) queryClient.setQueryData(detailKey, context.previous);
    },
    onSuccess: (detail: SorteoDetalle) => {
      if (queryClient.isMutating({ mutationKey: key }) <= 1)
        queryClient.setQueryData(detailKey, detail);
    },
    onSettled: () => {
      if (queryClient.isMutating({ mutationKey: key }) <= 1) {
        return Promise.all([
          queryClient.invalidateQueries({ queryKey: detailKey }),
          refreshLists(queryClient),
        ]);
      }
      return undefined;
    },
  };
}

/** Mover un lugar a un bloque pendiente o a sin asignar (`bloqueId: null`). */
export function useMoveSlotMutation(raffleId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ slotId, bloqueId }: { slotId: string; bloqueId: string | null }) =>
      moveSlot(slotId, bloqueId),
    meta: QUIET,
    ...optimisticDetail(
      queryClient,
      raffleId,
      ['raffles', 'slot-move', raffleId],
      (detail, { slotId, bloqueId }: { slotId: string; bloqueId: string | null }) =>
        moveSlotInDetail(detail, slotId, bloqueId),
    ),
  });
}

/** Reordenar los bloques pendientes con ▲▼ (se manda el orden completo de los pendientes). */
export function useReorderBlocksMutation(raffleId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (bloqueIds: string[]) => reorderBlocks(raffleId, bloqueIds),
    meta: QUIET,
    ...optimisticDetail(
      queryClient,
      raffleId,
      ['raffles', 'block-order', raffleId],
      (detail, bloqueIds: string[]) => reorderBlocksInDetail(detail, bloqueIds),
    ),
  });
}

/**
 * Sortear un bloque: el backend elige y guarda a los ganadores; la pantalla solo los muestra.
 * Sin reintentos: un segundo POST nunca puede sortear otra vez (el bloque ya estaría sorteado).
 * El error lo maneja la tómbola (mensaje grande en el centro), no el toast.
 */
export function useDrawBlockMutation(raffleId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (blockId: string) => drawBlock(blockId),
    meta: QUIET,
    retry: false,
    onSettled: () => refreshDetail(queryClient, raffleId),
  });
}

/**
 * Volver a sortear un bloque: anula el bloque completo (se borran sus ganadores, que vuelven a
 * ser elegibles) y queda pendiente. Se vuelve a pedir todo lo que muestra ganadores: la pantalla de
 * sorteo, el detalle del sorteo, los resultados y los ganadores del evento. El error lo maneja
 * quien llama (un mensaje en la tómbola, un toast en el panel).
 */
export function useAnnulBlockMutation(raffleId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (blockId: string) => annulBlock(blockId),
    meta: QUIET,
    retry: false,
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: raffleKeys.detail(raffleId) }),
        queryClient.invalidateQueries({ queryKey: raffleKeys.results(raffleId) }),
        queryClient.invalidateQueries({ queryKey: [...raffleKeys.all, 'winners'] }),
        refreshLists(queryClient),
      ]),
  });
}
