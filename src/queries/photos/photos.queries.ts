import type { PhotoState, PresentationSource } from '@/types/photos/photos.type';
import { infiniteQueryOptions, queryOptions } from '@tanstack/react-query';

import { ADMIN_PAGE_LIMIT, ALBUM_PAGE_LIMIT } from '@/schemas/photos/photos.schema';
import {
  getAdminPresentation,
  getAlbumPresentation,
  getConfig,
  getPhoto,
  getPhotoRanking,
  listAdminPhotos,
  listAlbum,
} from '@/services/photos/photos.service';

/** Query keys de las fotos (único lugar donde se definen). */
export const photoKeys = {
  all: ['photos'] as const,
  config: () => [...photoKeys.all, 'config'] as const,
  album: (slug: string) => [...photoKeys.all, 'album', slug] as const,
  admin: (eventoId: string) => [...photoKeys.all, 'admin', eventoId] as const,
  adminList: (eventoId: string, estado: PhotoState) =>
    [...photoKeys.admin(eventoId), 'list', estado] as const,
  adminSummary: (eventoId: string) => [...photoKeys.admin(eventoId), 'summary'] as const,
  adminRanking: (eventoId: string) => [...photoKeys.admin(eventoId), 'ranking'] as const,
  detail: (fotoId: string) => [...photoKeys.all, 'detail', fotoId] as const,
  presentation: (source: PresentationSource) =>
    [
      ...photoKeys.all,
      'presentation',
      source.kind,
      source.kind === 'admin' ? source.eventoId : source.slug,
    ] as const,
};

/** Configuración del álbum (peso máximo y formatos). Casi nunca cambia. Sin toast: la pantalla usa valores por defecto si falla. */
export function albumConfigOptions() {
  return queryOptions({
    queryKey: photoKeys.config(),
    queryFn: ({ signal }) => getConfig(signal),
    staleTime: 60 * 60 * 1000,
    meta: { showToast: false },
  });
}

/**
 * El álbum del evento con cursor. Nunca se refresca solo (el tiempo real lo mantiene al día y
 * `reset` lo recarga): refrescar páginas en segundo plano movería las fotos ya puestas.
 */
export function albumOptions(slug: string) {
  return infiniteQueryOptions({
    queryKey: photoKeys.album(slug),
    queryFn: ({ pageParam, signal }) =>
      listAlbum(slug, { cursor: pageParam, limite: ALBUM_PAGE_LIMIT }, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.siguienteCursor,
    staleTime: Infinity,
    gcTime: 30 * 60 * 1000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    meta: { showToast: false },
  });
}

/** El detalle de una foto (con anteriorId/siguienteId). Sin toast: la pantalla muestra su error. */
export function photoDetailOptions(fotoId: string) {
  return queryOptions({
    queryKey: photoKeys.detail(fotoId),
    queryFn: ({ signal }) => getPhoto(fotoId, signal),
    staleTime: 30_000,
    retry: false,
    meta: { showToast: false },
  });
}

/**
 * La lista de moderación de un evento según el filtro, con cursor (de a 50). Como el álbum, no se
 * refresca sola: el canal en vivo y las mutaciones la mantienen, así las filas no saltan.
 */
export function adminPhotosOptions(eventoId: string, estado: PhotoState) {
  return infiniteQueryOptions({
    queryKey: photoKeys.adminList(eventoId, estado),
    queryFn: ({ pageParam, signal }) =>
      listAdminPhotos(eventoId, { estado, cursor: pageParam, limite: ADMIN_PAGE_LIMIT }, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.siguienteCursor,
    staleTime: Infinity,
    gcTime: 10 * 60 * 1000,
    refetchOnWindowFocus: false,
    meta: { showToast: false },
  });
}

/**
 * Los contadores del segmentado (`resumen`): una sola fuente para las tres listas. Se lee con una
 * página de una foto y se vuelve a pedir cuando algo cambia (un evento en vivo o una mutación).
 */
export function adminSummaryOptions(eventoId: string) {
  return queryOptions({
    queryKey: photoKeys.adminSummary(eventoId),
    queryFn: async ({ signal }) => {
      const data = await listAdminPhotos(eventoId, { estado: 'todas', limite: 1 }, signal);
      return { resumen: data.resumen, ultimoCambio: data.ultimoCambio };
    },
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    meta: { showToast: false },
  });
}

/** El top 10 de quienes más fotos subieron. Lo vuelve a pedir la moderación con los eventos en vivo. */
export function photoRankingOptions(eventoId: string) {
  return queryOptions({
    queryKey: photoKeys.adminRanking(eventoId),
    queryFn: ({ signal }) => getPhotoRanking(eventoId, signal),
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  });
}

/**
 * La presentación de un evento (todas las fotos visibles). Nunca se refresca sola ni se guarda:
 * el tiempo real la mantiene al día, `reset` la vuelve a pedir y cada apertura parte de cero.
 * Un error lo muestra la pantalla (no el toast).
 */
export function presentationOptions(source: PresentationSource) {
  return queryOptions({
    queryKey: photoKeys.presentation(source),
    queryFn: ({ signal }) =>
      source.kind === 'admin'
        ? getAdminPresentation(source.eventoId, signal)
        : getAlbumPresentation(source.slug, signal),
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    meta: { showToast: false },
  });
}
