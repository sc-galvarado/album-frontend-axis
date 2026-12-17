import type { FotoAdmin } from '@/types/photos/photos.type';

/** `Subida por Ana Torres` */
export function authorLine(foto: Pick<FotoAdmin, 'autor'>): string {
  return `Subida por ${foto.autor.nombre}`;
}

/** Ruta del ZIP del álbum: un enlace normal (el navegador maneja la descarga en streaming). */
export function albumZipUrl(eventoId: string): string {
  return `/api/eventos/${encodeURIComponent(eventoId)}/fotos/zip`;
}
