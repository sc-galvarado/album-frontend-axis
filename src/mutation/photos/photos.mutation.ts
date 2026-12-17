import { useMutation, useQueryClient } from '@tanstack/react-query';

import { applyAlbumChange, type AlbumData } from '@/features/album/album-cache';
import { getApiErrorInfo } from '@/features/axios/helpers/api-error.helper';
import { participantKeys } from '@/queries/participants/participants.queries';
import { photoKeys } from '@/queries/photos/photos.queries';
import { updateDescription } from '@/services/photos/photos.service';
import type { DescripcionBody, FotoDetalle } from '@/types/photos/photos.type';

/**
 * Edita la descripción de la foto (solo quien la subió). Los errores se muestran en el modal (no
 * como toast). Al guardar actualiza el detalle y la grilla en la caché; el canal en vivo también
 * avisa (`foto-actualizada`) y no duplica nada.
 */
export function useUpdateDescriptionMutation(slug: string, fotoId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: DescripcionBody) => updateDescription(slug, fotoId, body),
    meta: { showToast: false },
    // El evento se finalizó mientras se editaba: se vuelve a pedir para esconder el botón de editar
    // (el modal sigue abierto con el mensaje de la API).
    onError: (error) => {
      if (getApiErrorInfo(error).status === 409) {
        void queryClient.invalidateQueries({ queryKey: participantKeys.myEvent(slug) });
      }
    },
    onSuccess: (foto) => {
      queryClient.setQueryData<FotoDetalle>(photoKeys.detail(fotoId), (current) =>
        current ? { ...current, foto } : current,
      );
      queryClient.setQueryData<AlbumData>(photoKeys.album(slug), (current) =>
        current
          ? applyAlbumChange(
              current,
              { type: 'foto-actualizada', foto, total: current.pages[0]?.total ?? 0 },
              null,
            ).data
          : current,
      );
    },
  });
}
