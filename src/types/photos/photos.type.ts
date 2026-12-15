import type { z } from 'zod';

import type {
  adminFotoEventSchema,
  fotoAdminSchema,
  fotosAdminDataSchema,
  PHOTO_STATES,
  resumenFotosSchema,
  albumConfigDataSchema,
  albumFotoEventSchema,
  albumIdEventSchema,
  albumPageDataSchema,
  fotoDetalleDataSchema,
  descripcionBodySchema,
  fotoDataSchema,
  fotoSchema,
  presentacionDataSchema,
  rankingDataSchema,
  rankingFilaSchema,
} from '@/schemas/photos/photos.schema';

export type AlbumConfig = z.infer<typeof albumConfigDataSchema>;
export type Foto = z.infer<typeof fotoSchema>;
export type FotoData = z.infer<typeof fotoDataSchema>;
export type AlbumPage = z.infer<typeof albumPageDataSchema>;
export type FotoDetalle = z.infer<typeof fotoDetalleDataSchema>;
export type AlbumFotoEvent = z.infer<typeof albumFotoEventSchema>;
export type AlbumIdEvent = z.infer<typeof albumIdEventSchema>;
/** Un cambio del álbum ya validado, listo para aplicar a la caché. */
export type AlbumFotoChange =
  | ({ type: 'foto-nueva' } & AlbumFotoEvent)
  | ({ type: 'foto-actualizada' } & AlbumFotoEvent)
  | ({ type: 'foto-visible' } & AlbumFotoEvent);
export type AlbumIdChange =
  ({ type: 'foto-oculta' } & AlbumIdEvent) | ({ type: 'foto-eliminada' } & AlbumIdEvent);
export type AlbumChange = AlbumFotoChange | AlbumIdChange;
/** Body de PATCH /api/album/:slug/fotos/:fotoId (la descripción ya normalizada). */
export type DescripcionBody = z.output<typeof descripcionBodySchema>;

/** Lo que necesita `upload`. */
export interface UploadPhotoInput {
  slug: string;
  uploadId: string;
  file: Blob;
  /** Descripción ya recortada; vacía o ausente = sin descripción. */
  descripcion?: string;
  signal?: AbortSignal;
  /** Avance de la subida, de 0 a 100. */
  onProgress?: (percent: number) => void;
}

export type FotoAdmin = z.infer<typeof fotoAdminSchema>;
export type ResumenFotos = z.infer<typeof resumenFotosSchema>;
export type FotosAdminData = z.infer<typeof fotosAdminDataSchema>;
export type AdminFotoEvent = z.infer<typeof adminFotoEventSchema>;
/** Filtro de la lista del Admin. */
export type PhotoState = (typeof PHOTO_STATES)[number];
/**
 * Un cambio del canal del Admin, normalizado: `foto` viene en todos menos (a veces) en
 * `foto-oculta` y en `foto-eliminada`, que pueden traer solo el `id`.
 */
export interface AdminChange {
  type: 'foto-nueva' | 'foto-actualizada' | 'foto-visible' | 'foto-oculta' | 'foto-eliminada';
  id: string;
  foto: FotoAdmin | null;
  /** Cantidad de fotos visibles después del cambio. */
}

export type Presentacion = z.infer<typeof presentacionDataSchema>;

/** De dónde sale la presentación: el participante de la lista (por slug) o el Admin (por id). */
export type PresentationSource =
  { kind: 'participante'; slug: string } | { kind: 'admin'; eventoId: string };

/** Un cambio del tiempo real, normalizado para la presentación (sirve para los dos canales). */
export type PresentationChange =
  | { type: 'foto-nueva' | 'foto-visible' | 'foto-actualizada'; foto: Foto }
  | { type: 'foto-oculta' | 'foto-eliminada'; id: string };

export type RankingData = z.infer<typeof rankingDataSchema>;
export type RankingFila = z.infer<typeof rankingFilaSchema>;
