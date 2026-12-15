import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { patchAdminLists } from '@/mutation/photos/moderation.mutation';
import { photoKeys } from '@/queries/photos/photos.queries';
import { streamModeration } from '@/services/photos/moderation-stream.service';
import { useAlbumLiveStore } from '@/store/album-live.store';

/** Espera antes de volver a abrir el canal si el navegador lo dio por perdido (por ejemplo un 401). */
export const MODERATION_REOPEN_MS = 5_000;
/** Espera (debounce) antes de volver a pedir el ranking tras un cambio en vivo. */
export const RANKING_REFRESH_MS = 1_500;

/**
 * El tiempo real de la pantalla de moderación (SSE del Admin con `EventSource` y la cookie). Se abre
 * cuando ya hay una primera página (`desde` = su `ultimoCambio`: sin hueco con la lista). Cada
 * cambio se aplica a las listas cargadas y los contadores se vuelven a pedir; una foto nueva con
 * la persona más abajo va a la píldora. `reset` recarga todo desde cero.
 * El estado (`En vivo` / `Reconectando…`) queda en el store de "en vivo" bajo el id del evento.
 */
export function useModerationStream(
  eventoId: string,
  desde: number | null | undefined,
  enabled: boolean,
): void {
  const queryClient = useQueryClient();
  const [attempt, setAttempt] = useState(0);
  // Solo importa el `desde` de la primera vez: los siguientes cortes los resuelve el navegador.
  const [initialDesde] = useState(desde ?? null);

  useEffect(() => {
    if (!enabled) return undefined;
    const live = useAlbumLiveStore.getState();
    live.setStatus(eventoId, 'conectando');
    let reopen: ReturnType<typeof setTimeout> | undefined;
    let rankingTimer: ReturnType<typeof setTimeout> | undefined;
    const refreshRanking = () => {
      clearTimeout(rankingTimer);
      rankingTimer = setTimeout(
        () => void queryClient.invalidateQueries({ queryKey: photoKeys.adminRanking(eventoId) }),
        RANKING_REFRESH_MS,
      );
    };
    const refreshSummary = () =>
      void queryClient.invalidateQueries({ queryKey: photoKeys.adminSummary(eventoId) });

    const close = streamModeration(eventoId, initialDesde, {
      onOpen: () => useAlbumLiveStore.getState().setStatus(eventoId, 'en-vivo'),
      onReconnecting: () => useAlbumLiveStore.getState().setStatus(eventoId, 'reconectando'),
      onChange: (change) => {
        const store = useAlbumLiveStore.getState();
        if (change.type === 'foto-eliminada' || change.type === 'foto-oculta') {
          store.removePending(eventoId, change.id);
        }
        const enteredTop = patchAdminLists(queryClient, eventoId, change);
        if (enteredTop !== null && !store.atTop) store.addPending(eventoId, enteredTop);
        refreshSummary();
        refreshRanking();
      },
      onReset: () => {
        useAlbumLiveStore.getState().clearPending(eventoId);
        void queryClient.resetQueries({ queryKey: photoKeys.admin(eventoId) });
      },
      onClosed: () => {
        useAlbumLiveStore.getState().setStatus(eventoId, 'reconectando');
        // Preguntar por Axios dice por qué se perdió: un 401 abre el modal "Sesión expirada".
        refreshSummary();
        reopen = setTimeout(() => setAttempt((value) => value + 1), MODERATION_REOPEN_MS);
      },
    });

    return () => {
      clearTimeout(reopen);
      clearTimeout(rankingTimer);
      close();
      useAlbumLiveStore.getState().setStatus(eventoId, 'conectando');
      useAlbumLiveStore.getState().clearPending(eventoId);
    };
  }, [eventoId, enabled, initialDesde, attempt, queryClient]);
}
