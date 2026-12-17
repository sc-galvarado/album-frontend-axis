import { toast } from 'sonner';
import { z } from 'zod';

import { validationIssueSchema } from '@/features/axios/helpers/api-response.helper';
import {
  getApiErrorInfo,
  getRetryAfterMs,
  isRequestCancelled,
} from '@/features/axios/helpers/api-error.helper';
import { retryDelay } from '@/features/tanstack-query/query-client';
import {
  NOT_AN_IMAGE_MESSAGE,
  NotAnImageError,
  prepareImage,
  UNREADABLE_IMAGE_MESSAGE,
  type PreparedImage,
} from '@/lib/image-prepare';
import { newUploadId } from '@/lib/upload-id';
import { upload, updateDescription } from '@/services/photos/photos.service';
import {
  isPending,
  useUploadQueueStore,
  type UploadItem,
  type UploadQueueStore,
} from '@/store/upload-queue.store';
import type { Foto, UploadPhotoInput } from '@/types/photos/photos.type';

/** Lo que el runner necesita del mundo (se reemplaza en las pruebas). */
export interface UploadRunnerDeps {
  prepare: (file: File) => Promise<PreparedImage>;
  upload: (input: UploadPhotoInput) => Promise<Foto>;
  updateDescription: (
    slug: string,
    fotoId: string,
    body: { descripcion: string | null },
  ) => Promise<Foto>;
  newUploadId: () => string;
  createObjectURL: (blob: Blob) => string;
  revokeObjectURL: (url: string) => void;
  /** Espera antes del reintento número `attempt` (0, 1, 2…). */
  retryDelay: (attempt: number) => number;
  /** Avisos al usuario. */
  notify: {
    shared: (count: number) => void;
    rejected: (message: string) => void;
  };
}

export const defaultUploadRunnerDeps: UploadRunnerDeps = {
  prepare: (file) => prepareImage(file),
  upload,
  updateDescription,
  newUploadId: () => newUploadId(),
  createObjectURL: (blob) => URL.createObjectURL(blob),
  revokeObjectURL: (url) => URL.revokeObjectURL(url),
  retryDelay,
  notify: {
    shared: (count) =>
      toast.success(
        count === 1 ? '1 foto compartida · puedes seguir navegando' : `${count} fotos compartidas`,
      ),
    rejected: (message) => toast.error(message),
  },
};

/** Las fotos de una subida: lo que no va en el store (los archivos no son estado de la pantalla). */
interface Payload {
  file: File;
  blob: Blob | null;
}

/** Estados de una foto ya achicada que está por subirse, subiéndose o esperando para reintentar. */
const ACTIVE: ReadonlyArray<UploadItem['status']> = ['en-cola', 'subiendo', 'reintentando'];

/** Título del `409` al subir con el evento finalizado: no se reintenta y avisa a la pantalla. */
export const EVENT_FINALIZED_TITLE = 'Evento finalizado';

type Outcome =
  | { kind: 'retry'; delayMs: number }
  | { kind: 'fail'; message: string; needsNewUploadId: boolean; finalized?: boolean }
  | { kind: 'unauthorized' };

function normalizeDescription(text: string): string | null {
  const trimmed = text.trim();
  return trimmed === '' ? null : trimmed;
}

/**
 * La cola de subidas en segundo plano. No depende de ningún componente: la pantalla de subir solo
 * lee el store y llama a estas acciones. Reglas:
 * - De a una subida por vez (con poca señal, en paralelo es peor) y de a una foto por vez al
 *   achicar (un teléfono viejo no aguanta varios bitmaps grandes).
 * - Reintentos solos ante errores de red, 5xx, 408 y 429 (respeta `Retry-After`), con espera
 *   creciente y sin límite de intentos; el evento `online` reintenta de inmediato.
 * - Errores definitivos (400, 403, 404, 409, 413, 415): la foto queda en `error` con el mensaje de
 *   la API; `retry` la vuelve a la cola con el mismo ID de subida (el `409` genera uno nuevo).
 * - Un 401 borra la cola (el interceptor de Axios ya borró el registro del teléfono).
 */
export function createUploadRunner(
  deps: UploadRunnerDeps = defaultUploadRunnerDeps,
  store: UploadQueueStore = useUploadQueueStore,
) {
  const payloads = new Map<string, Payload>();
  const controllers = new Map<string, AbortController>();
  /** Esperas de reintento en curso: se pueden despertar (`online`) o cancelar (quitar la foto). */
  const sleepers = new Map<string, () => void>();
  /** Quienes quieren saber que un evento resultó finalizado (para volver a pedirlo). */
  const finalizedListeners = new Set<(slug: string) => void>();
  const syncing = new Set<string>();
  const resync = new Set<string>();
  let preparing = false;
  let uploading = false;
  let sharedSinceNotice = 0;
  let started = false;

  const state = () => store.getState();
  const find = (localId: string): UploadItem | undefined =>
    state().items.find((item) => item.localId === localId);
  const pendingCount = () => state().items.filter(isPending).length;

  // --- Avisos globales ---------------------------------------------------------

  function onBeforeUnload(event: BeforeUnloadEvent): void {
    if (pendingCount() > 0) {
      // El aviso nativo del navegador (el texto no se puede personalizar).
      event.preventDefault();
      event.returnValue = '';
    }
  }

  function onOnline(): void {
    for (const wake of [...sleepers.values()]) wake();
  }

  /** Engancha `beforeunload` y `online` (una sola vez). */
  function start(): void {
    if (started || typeof window === 'undefined') return;
    started = true;
    window.addEventListener('beforeunload', onBeforeUnload);
    window.addEventListener('online', onOnline);
  }

  function dispose(): void {
    reset();
    if (!started) return;
    started = false;
    window.removeEventListener('beforeunload', onBeforeUnload);
    window.removeEventListener('online', onOnline);
  }

  function noticeIfDone(): void {
    if (sharedSinceNotice > 0 && pendingCount() === 0) {
      const count = sharedSinceNotice;
      sharedSinceNotice = 0;
      deps.notify.shared(count);
    }
  }

  // --- Altas y bajas -----------------------------------------------------------

  function release(item: UploadItem): void {
    if (item.previewUrl) deps.revokeObjectURL(item.previewUrl);
  }

  function dropPayload(localId: string): void {
    payloads.delete(localId);
  }

  /**
   * Agrega las fotos elegidas a la pantalla del evento, en `elegida`: esperan a `submit`. No se
   * achican ni se suben. Rechaza lo que no es imagen; no hay tope de cantidad. Devuelve las que
   * quedaron.
   */
  function addFiles(slug: string, files: File[]): UploadItem[] {
    start();
    const images = files.filter((file) => file.type.startsWith('image/'));
    if (images.length < files.length) deps.notify.rejected(NOT_AN_IMAGE_MESSAGE);

    // Sin tope de cantidad (ni por subida ni por persona): todas las imágenes entran.
    const created = images.map<UploadItem>((file) => {
      const localId = deps.newUploadId();
      payloads.set(localId, { file, blob: null });
      return {
        localId,
        // Un ID de subida por archivo, una sola vez: se reutiliza en cada reintento.
        uploadId: deps.newUploadId(),
        slug,
        fileName: file.name,
        // Vista previa liviana: un object URL del archivo, sin achicarlo ni leerlo a memoria.
        previewUrl: deps.createObjectURL(file),
        descripcion: '',
        status: 'elegida',
        progress: 0,
        errorMessage: null,
        needsNewUploadId: false,
        foto: null,
        savedDescripcion: null,
        descriptionSaving: false,
        descriptionError: null,
      };
    });
    if (created.length > 0) state().add(created);
    return created;
  }

  /**
   * "Subir N fotos": pasa todas las `elegida` del evento a la cola normal (achicar de a una,
   * subir de a una, reintentos). Suelta la vista previa del archivo; la miniatura nueva llega al
   * achicarla. Devuelve cuántas pasaron.
   */
  function submit(slug: string): number {
    const chosen = state().items.filter((item) => item.slug === slug && item.status === 'elegida');
    for (const item of chosen) {
      release(item);
      state().patch(item.localId, { status: 'preparando', previewUrl: null });
    }
    if (chosen.length > 0) void prepareLoop();
    return chosen.length;
  }

  /** Quita una foto que todavía no se subió (cancela con `AbortSignal` si estaba subiendo) o un error. */
  function remove(localId: string): void {
    const item = find(localId);
    if (!item) return;
    controllers.get(localId)?.abort();
    controllers.delete(localId);
    sleepers.get(localId)?.();
    release(item);
    dropPayload(localId);
    state().remove(localId);
    noticeIfDone();
  }

  /** Vuelve a la cola una foto en `error`: mismo `uploadId`, salvo tras un `409` (ID nuevo). */
  function retry(localId: string): void {
    const item = find(localId);
    if (!item || item.status !== 'error') return;
    const payload = payloads.get(localId);
    const changes: Partial<UploadItem> = {
      errorMessage: null,
      progress: 0,
      status: payload?.blob ? 'en-cola' : 'preparando',
    };
    if (item.needsNewUploadId) {
      changes.uploadId = deps.newUploadId();
      changes.needsNewUploadId = false;
    }
    state().patch(localId, changes);
    void (payload?.blob ? uploadLoop() : prepareLoop());
  }

  /** Saca de la pantalla las fotos ya compartidas (para subir otras). */
  function clearShared(slug: string): void {
    for (const item of state().items) {
      if (item.slug === slug && item.status === 'compartida') {
        release(item);
        dropPayload(item.localId);
      }
    }
    state().removeWhere((item) => item.slug === slug && item.status === 'compartida');
  }

  /** Vacía todo: aborta lo que sube, cancela las esperas y libera las vistas previas. */
  function reset(): void {
    for (const controller of controllers.values()) controller.abort();
    controllers.clear();
    for (const wake of [...sleepers.values()]) wake();
    for (const item of state().items) release(item);
    payloads.clear();
    syncing.clear();
    resync.clear();
    sharedSinceNotice = 0;
    state().reset();
  }

  // --- Preparar (achicar) ------------------------------------------------------

  async function prepareLoop(): Promise<void> {
    if (preparing) return;
    preparing = true;
    try {
      for (;;) {
        // Solo se achica la foto que sigue cuando la anterior ya se subió: con muchas fotos, un
        // teléfono viejo no puede tener decenas de imágenes achicadas (ni sus vistas previas) a la vez.
        if (state().items.some((candidate) => ACTIVE.includes(candidate.status))) break;
        const item = state().items.find((candidate) => candidate.status === 'preparando');
        if (!item) break;
        const payload = payloads.get(item.localId);
        if (!payload) {
          state().remove(item.localId);
          continue;
        }
        try {
          const prepared = await deps.prepare(payload.file);
          // La quitaron mientras se achicaba: se descarta.
          if (!find(item.localId)) continue;
          // Pasó a error mientras se achicaba (el evento se finalizó): no se encola.
          if (find(item.localId)?.status !== 'preparando') continue;
          payload.blob = prepared.blob;
          state().patch(item.localId, {
            status: 'en-cola',
            previewUrl: prepared.preview ? deps.createObjectURL(prepared.preview) : null,
          });
          void uploadLoop();
        } catch (error) {
          if (!find(item.localId)) continue;
          state().patch(item.localId, {
            status: 'error',
            errorMessage:
              error instanceof NotAnImageError ? NOT_AN_IMAGE_MESSAGE : UNREADABLE_IMAGE_MESSAGE,
          });
          noticeIfDone();
        }
      }
    } finally {
      preparing = false;
    }
  }

  // --- Subir -------------------------------------------------------------------

  function classify(error: unknown): Outcome {
    const info = getApiErrorInfo(error);
    if (info.kind === 'network') return { kind: 'retry', delayMs: -1 };
    if (info.kind === 'server') {
      if (info.status === 401) return { kind: 'unauthorized' };
      if (info.status === 408 || info.status === 429 || info.status >= 500) {
        return { kind: 'retry', delayMs: getRetryAfterMs(error) ?? -1 };
      }
      // Un 400 trae el motivo por campo (`Elegí una foto para subir.`): ese es el mensaje útil.
      const issues = z.array(validationIssueSchema).safeParse(info.data);
      const message =
        info.status === 400 && issues.success && issues.data[0]
          ? issues.data[0].message
          : info.message;
      if (info.status === 409 && info.title === EVENT_FINALIZED_TITLE) {
        return { kind: 'fail', message, needsNewUploadId: false, finalized: true };
      }
      return { kind: 'fail', message, needsNewUploadId: info.status === 409 };
    }
    return { kind: 'fail', message: info.message, needsNewUploadId: false };
  }

  /** Espera `ms`, o hasta que `online` la despierte o quiten la foto. */
  function sleep(localId: string, ms: number): Promise<void> {
    return new Promise((resolve) => {
      const done = () => {
        clearTimeout(timer);
        sleepers.delete(localId);
        resolve();
      };
      const timer = setTimeout(done, ms);
      sleepers.set(localId, done);
    });
  }

  async function uploadLoop(): Promise<void> {
    if (uploading) return;
    uploading = true;
    try {
      for (;;) {
        const next = state().items.find((item) => item.status === 'en-cola');
        if (!next) break;
        await uploadItem(next.localId);
      }
    } finally {
      uploading = false;
    }
    // La cola de subida quedó libre: se achica la que sigue.
    void prepareLoop();
  }

  async function uploadItem(localId: string): Promise<void> {
    let attempt = 0;
    for (;;) {
      const item = find(localId);
      const payload = payloads.get(localId);
      if (!item || !payload?.blob) return;

      const controller = new AbortController();
      controllers.set(localId, controller);
      state().patch(localId, { status: 'subiendo', progress: 0, errorMessage: null });
      try {
        const foto = await deps.upload({
          slug: item.slug,
          uploadId: item.uploadId,
          file: payload.blob,
          // La descripción que haya hasta ahora va en el request; la posterior, con el `PATCH`.
          descripcion: normalizeDescription(find(localId)?.descripcion ?? '') ?? undefined,
          signal: controller.signal,
          onProgress: (percent) => {
            if (find(localId)?.progress !== percent) state().patch(localId, { progress: percent });
          },
        });
        controllers.delete(localId);
        if (!find(localId)) return;
        state().patch(localId, {
          status: 'compartida',
          progress: 100,
          foto,
          savedDescripcion: foto.descripcion,
          errorMessage: null,
        });
        // La imagen ya está en el servidor: se suelta el archivo achicado.
        payload.blob = null;
        sharedSinceNotice += 1;
        void syncDescription(localId);
        noticeIfDone();
        return;
      } catch (error) {
        controllers.delete(localId);
        // La quitaron (o se vació la cola): `abort()` cancela el request.
        if (!find(localId) || isRequestCancelled(error)) return;

        const outcome = classify(error);
        if (outcome.kind === 'unauthorized') {
          // El interceptor ya borró el registro del teléfono: la pantalla vuelve al registro.
          reset();
          return;
        }
        if (outcome.kind === 'fail') {
          state().patch(localId, {
            status: 'error',
            errorMessage: outcome.message,
            needsNewUploadId: outcome.needsNewUploadId,
          });
          if (outcome.finalized) failRemaining(item.slug, outcome.message);
          noticeIfDone();
          return;
        }
        // Reintento solo: sin límite de intentos mientras la página esté abierta.
        state().patch(localId, { status: 'reintentando' });
        const wait = outcome.delayMs >= 0 ? outcome.delayMs : deps.retryDelay(attempt);
        attempt += 1;
        await sleep(localId, wait);
      }
    }
  }

  /**
   * El evento se finalizó mientras se subía: las fotos que faltan quedan en error con el mensaje
   * de la API (sin pegarle al servidor una por una) y se avisa para volver a pedir el evento.
   * Las ya compartidas y las `elegida` no se tocan.
   */
  function failRemaining(slug: string, message: string): void {
    for (const item of state().items) {
      if (item.slug === slug && isPending(item) && item.status !== 'subiendo') {
        state().patch(item.localId, { status: 'error', errorMessage: message });
        sleepers.get(item.localId)?.();
      }
    }
    for (const listener of [...finalizedListeners]) listener(slug);
  }

  /** Avisa cuando una subida resulta rechazada porque el evento está finalizado. */
  function onEventFinalized(listener: (slug: string) => void): () => void {
    finalizedListeners.add(listener);
    return () => finalizedListeners.delete(listener);
  }

  // --- Descripción -------------------------------------------------------------

  function setDescription(localId: string, text: string): void {
    state().patch(localId, { descripcion: text });
  }

  /**
   * Guarda la descripción con el `PATCH` si la foto ya se subió y el texto cambió. Un error se
   * muestra en la fila sin perder lo escrito. Si la foto todavía no salió, no hace nada: el texto
   * va en el request (o en el `PATCH` automático al terminar).
   */
  async function syncDescription(localId: string): Promise<void> {
    const item = find(localId);
    if (!item || item.status !== 'compartida' || !item.foto) return;
    if (syncing.has(localId)) {
      resync.add(localId);
      return;
    }
    const wanted = normalizeDescription(item.descripcion);
    if (wanted === item.savedDescripcion) {
      if (item.descriptionError) state().patch(localId, { descriptionError: null });
      return;
    }
    syncing.add(localId);
    state().patch(localId, { descriptionSaving: true, descriptionError: null });
    try {
      const foto = await deps.updateDescription(item.slug, item.foto.id, { descripcion: wanted });
      if (find(localId)) state().patch(localId, { foto, savedDescripcion: foto.descripcion });
    } catch (error) {
      if (find(localId)) {
        state().patch(localId, { descriptionError: getApiErrorInfo(error).message });
      }
    } finally {
      syncing.delete(localId);
      if (find(localId)) state().patch(localId, { descriptionSaving: false });
      if (resync.delete(localId)) void syncDescription(localId);
    }
  }

  return {
    addFiles,
    submit,
    remove,
    retry,
    clearShared,
    setDescription,
    syncDescription,
    onEventFinalized,
    reset,
    start,
    dispose,
  };
}

export type UploadRunner = ReturnType<typeof createUploadRunner>;

/** El runner de la app (usa el store global y los services reales). */
export const uploadRunner = createUploadRunner();
