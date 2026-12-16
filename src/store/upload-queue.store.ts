import { create } from 'zustand';

import type { Foto } from '@/types/photos/photos.type';

/** Estados de una foto en la cola de subidas. */
export type UploadStatus =
  'elegida' | 'preparando' | 'en-cola' | 'subiendo' | 'reintentando' | 'compartida' | 'error';

/**
 * `elegida`: la persona la eligió pero todavía no tocó "Subir". No se achica ni se sube, y no
 * cuenta como subida pendiente.
 */

/** Estados en los que la foto todavía no terminó (cuentan como "subidas pendientes"). */
const PENDING_STATUSES: readonly UploadStatus[] = [
  'preparando',
  'en-cola',
  'subiendo',
  'reintentando',
];

export interface UploadItem {
  /** Clave local estable (el `uploadId` puede cambiar con un `409`). */
  localId: string;
  /** ID de subida: se genera una sola vez y se reutiliza en cada reintento. */
  uploadId: string;
  /** Slug del evento al que va la foto. */
  slug: string;
  fileName: string;
  /** Vista previa (URL de objeto): del archivo elegido mientras espera y, ya achicada, la miniatura. */
  previewUrl: string | null;
  /** Lo que la persona escribió en "Descripción (opcional)". */
  descripcion: string;
  status: UploadStatus;
  /** Avance de la subida, de 0 a 100. */
  progress: number;
  /** Mensaje de la API (o del navegador) si `status` es `error`. */
  errorMessage: string | null;
  /** Un `409` pide un ID de subida nuevo al reintentar. */
  needsNewUploadId: boolean;
  /** La foto que devolvió la API al terminar. */
  foto: Foto | null;
  /** La descripción que tiene guardada el servidor (para saber si hay que mandar el `PATCH`). */
  savedDescripcion: string | null;
  descriptionSaving: boolean;
  /** Error del `PATCH` de la descripción: se muestra en la fila sin perder lo escrito. */
  descriptionError: string | null;
}

interface UploadQueueState {
  items: UploadItem[];
  add: (items: UploadItem[]) => void;
  patch: (localId: string, changes: Partial<UploadItem>) => void;
  remove: (localId: string) => void;
  removeWhere: (predicate: (item: UploadItem) => boolean) => void;
  reset: () => void;
}

/** Un store nuevo (las pruebas del runner usan uno propio). */
export function createUploadQueueStore() {
  return create<UploadQueueState>()((set) => ({
    items: [],
    add: (items) => set((state) => ({ items: [...state.items, ...items] })),
    patch: (localId, changes) =>
      set((state) => ({
        items: state.items.map((item) =>
          item.localId === localId ? { ...item, ...changes } : item,
        ),
      })),
    remove: (localId) =>
      set((state) => ({ items: state.items.filter((item) => item.localId !== localId) })),
    removeWhere: (predicate) =>
      set((state) => ({ items: state.items.filter((item) => !predicate(item)) })),
    reset: () => set({ items: [] }),
  }));
}

export type UploadQueueStore = ReturnType<typeof createUploadQueueStore>;

/**
 * La cola de subidas de la app. Vive fuera de las pantallas: las fotos siguen subiendo aunque la
 * persona navegue a otra página del evento o al listado. No se persiste (los archivos no se pueden
 * guardar): recargar la página la vacía.
 */
export const useUploadQueueStore = createUploadQueueStore();

export function isPending(item: UploadItem): boolean {
  return PENDING_STATUSES.includes(item.status);
}

export function selectItemsOf(items: UploadItem[], slug: string): UploadItem[] {
  return items.filter((item) => item.slug === slug);
}
