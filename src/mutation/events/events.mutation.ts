import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';

import { eventKeys } from '@/queries/events/events.queries';
import {
  create,
  downloadQr,
  finalize,
  remove,
  reopen,
  update,
  type EventoChange,
} from '@/services/events/events.service';
import type { EventoBody, QrFormat } from '@/types/events/events.type';

/**
 * Mutaciones de los eventos. Cada una invalida la lista. Los errores (409, 400) los maneja la
 * pantalla junto al campo o en un diálogo: `showToast: false` apaga el toast global.
 */
function useInvalidateEvents() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: eventKeys.lists() });
}

export function useCreateEventMutation() {
  const invalidate = useInvalidateEvents();
  return useMutation({
    mutationFn: (body: EventoBody) => create(body),
    meta: { showToast: false },
    onSuccess: async () => {
      toast.success('Evento creado');
      await invalidate();
    },
  });
}

export function useUpdateEventMutation() {
  const invalidate = useInvalidateEvents();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: Partial<EventoBody> }) => update(id, body),
    meta: { showToast: false },
    onSuccess: async ({ warnings }) => {
      toast.success('Evento actualizado');
      // El aviso de la API (cambió el enlace): un Sonner aparte, que dura más.
      for (const warning of warnings) toast.warning(warning, { duration: 10_000 });
      await invalidate();
    },
    // Un 404 (lo eliminaron) también refresca la lista.
    onError: () => invalidate(),
  });
}

/**
 * Finalizar o reabrir un evento: toast con el título y el mensaje de la API y se refresca la lista
 * y el evento (el panel de moderación lo lee por id).
 */
function useChangeEventMutation(action: (id: string) => Promise<EventoChange>) {
  const queryClient = useQueryClient();
  const invalidate = useInvalidateEvents();
  return useMutation({
    mutationFn: (id: string) => action(id),
    onSuccess: async ({ title, message }) => {
      toast.success(title, { description: message });
      await queryClient.invalidateQueries({ queryKey: eventKeys.all });
    },
    // Un 404 (lo eliminaron) también refresca la lista.
    onError: () => invalidate(),
  });
}

export function useFinalizeEventMutation() {
  return useChangeEventMutation(finalize);
}

export function useReopenEventMutation() {
  return useChangeEventMutation(reopen);
}

export function useDeleteEventMutation() {
  const invalidate = useInvalidateEvents();
  return useMutation({
    mutationFn: (id: string) => remove(id),
    meta: { showToast: false },
    onSuccess: async () => {
      toast.success('Evento eliminado');
      await invalidate();
    },
    onError: () => invalidate(),
  });
}

/** Descarga del QR en el formato elegido (guarda el archivo con el nombre del servidor). */
export function useDownloadQrMutation() {
  return useMutation({
    mutationFn: ({ id, format }: { id: string; format: QrFormat }) => downloadQr(id, format),
    onSuccess: ({ blob, filename }) => saveBlob(blob, filename),
  });
}

function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
