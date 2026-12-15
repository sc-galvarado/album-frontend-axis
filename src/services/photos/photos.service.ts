import { parseApiData } from '@/features/axios/helpers/api-response.helper';
import { api } from '@/features/axios/lib/axios.lib';
import {
  albumConfigDataSchema,
  albumPageDataSchema,
  fotoDataSchema,
  fotoDetalleDataSchema,
  fotosAdminDataSchema,
  presentacionDataSchema,
  visibilidadDataSchema,
  rankingDataSchema,
} from '@/schemas/photos/photos.schema';
import type {
  AlbumConfig,
  AlbumPage,
  DescripcionBody,
  Foto,
  FotoAdmin,
  FotoDetalle,
  FotosAdminData,
  PhotoState,
  Presentacion,
  UploadPhotoInput,
  RankingData,
} from '@/types/photos/photos.type';

/**
 * Timeout de la subida de una foto: mucho más largo que los 10 s por defecto (con poca señal,
 * 1-2 MB tardan minutos). Si vence, es un error de red y la cola reintenta.
 */
export const UPLOAD_TIMEOUT = 180_000;

/** GET /api/album/config (público): peso máximo y formatos. */
export async function getConfig(signal?: AbortSignal): Promise<AlbumConfig> {
  const response = await api.get<unknown>('/album/config', { signal });
  return parseApiData(albumConfigDataSchema, response);
}

/**
 * POST /api/album/:slug/fotos (multipart: `foto`, `uploadId`, `descripcion`). Una foto por request.
 * `201` la crea y `200` es un reintento con el mismo `uploadId` (devuelve la misma foto): para
 * quien llama es lo mismo. 4xx definitivos: 400, 403, 404, 409, 413, 415; reintentables: 408,
 * 429, 5xx y los errores de red.
 */
export async function upload(input: UploadPhotoInput): Promise<Foto> {
  const form = new FormData();
  form.append('uploadId', input.uploadId);
  if (input.descripcion) form.append('descripcion', input.descripcion);
  form.append('foto', input.file, 'foto.jpg');
  const response = await api.post<unknown>(`/album/${encodeURIComponent(input.slug)}/fotos`, form, {
    timeout: UPLOAD_TIMEOUT,
    // Sin esto, Axios manda el FormData como JSON (la instancia tiene `application/json` por
    // defecto). Con `multipart/form-data` lo deja tal cual y el navegador agrega el `boundary`.
    headers: { 'Content-Type': 'multipart/form-data' },
    signal: input.signal,
    onUploadProgress: (event) => {
      if (event.total)
        input.onProgress?.(Math.min(100, Math.round((event.loaded / event.total) * 100)));
    },
  });
  return parseApiData(fotoDataSchema, response).foto;
}

/** PATCH /api/album/:slug/fotos/:fotoId: cambia la descripción (solo su autor; 403 si no). */
export async function updateDescription(
  slug: string,
  fotoId: string,
  body: DescripcionBody,
): Promise<Foto> {
  const response = await api.patch<unknown>(
    `/album/${encodeURIComponent(slug)}/fotos/${encodeURIComponent(fotoId)}`,
    body,
  );
  return parseApiData(fotoDataSchema, response).foto;
}

/** GET /api/album/:slug/fotos: una página de fotos visibles, del más nuevo al más viejo. */
export async function listAlbum(
  slug: string,
  params: { cursor?: string | null; limite?: number },
  signal?: AbortSignal,
): Promise<AlbumPage> {
  const response = await api.get<unknown>(`/album/${encodeURIComponent(slug)}/fotos`, {
    params: { cursor: params.cursor ?? undefined, limite: params.limite },
    signal,
  });
  return parseApiData(albumPageDataSchema, response);
}

/** GET /api/fotos/:fotoId: el detalle con las fotos vecinas (404 si no existe u oculta). */
export async function getPhoto(fotoId: string, signal?: AbortSignal): Promise<FotoDetalle> {
  const response = await api.get<unknown>(`/fotos/${encodeURIComponent(fotoId)}`, { signal });
  return parseApiData(fotoDetalleDataSchema, response);
}

// --- Admin: moderación -------------------------------------------------------

/** GET /api/eventos/:eventoId/fotos (Admin): las fotos del evento, visibles y ocultas, con cursor. */
export async function listAdminPhotos(
  eventoId: string,
  params: { estado?: PhotoState; cursor?: string | null; limite?: number },
  signal?: AbortSignal,
): Promise<FotosAdminData> {
  const response = await api.get<unknown>(`/eventos/${encodeURIComponent(eventoId)}/fotos`, {
    params: {
      estado: params.estado === 'todas' ? undefined : params.estado,
      cursor: params.cursor ?? undefined,
      limite: params.limite,
    },
    signal,
  });
  return parseApiData(fotosAdminDataSchema, response);
}

/** PUT /api/fotos/:fotoId/visibilidad (Admin): oculta o vuelve a mostrar (idempotente). */
export async function setPhotoVisibility(fotoId: string, oculta: boolean): Promise<FotoAdmin> {
  const response = await api.put<unknown>(`/fotos/${encodeURIComponent(fotoId)}/visibilidad`, {
    oculta,
  });
  return parseApiData(visibilidadDataSchema, response).foto;
}

/** DELETE /api/fotos/:fotoId (Admin): elimina la foto para siempre (fila y archivos). */
export async function deletePhoto(fotoId: string): Promise<void> {
  await api.delete(`/fotos/${encodeURIComponent(fotoId)}`);
}

// --- Presentación ------------------------------------------------------------

/** GET /api/album/:slug/presentacion (participante): las fotos visibles, de la más vieja a la más nueva. */
export async function getAlbumPresentation(
  slug: string,
  signal?: AbortSignal,
): Promise<Presentacion> {
  const response = await api.get<unknown>(`/album/${encodeURIComponent(slug)}/presentacion`, {
    signal,
  });
  return parseApiData(presentacionDataSchema, response);
}

/** GET /api/eventos/:eventoId/presentacion (Admin): la misma respuesta, sin registrar la computadora. */
export async function getAdminPresentation(
  eventoId: string,
  signal?: AbortSignal,
): Promise<Presentacion> {
  const response = await api.get<unknown>(`/eventos/${encodeURIComponent(eventoId)}/presentacion`, {
    signal,
  });
  return parseApiData(presentacionDataSchema, response);
}

/** GET /api/eventos/:eventoId/fotos/ranking (Admin): el top 10 por fotos visibles. */
export async function getPhotoRanking(
  eventoId: string,
  signal?: AbortSignal,
): Promise<RankingData> {
  const response = await api.get<unknown>(
    `/eventos/${encodeURIComponent(eventoId)}/fotos/ranking`,
    {
      signal,
    },
  );
  return parseApiData(rankingDataSchema, response);
}
