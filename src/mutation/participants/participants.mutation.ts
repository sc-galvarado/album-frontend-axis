import { useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';

import { participantKeys } from '@/queries/participants/participants.queries';
import {
  create,
  remove,
  setAttendance,
  update,
} from '@/services/participants/participants.service';
import type {
  ParticipanteBody,
  ParticipanteEvento,
  ParticipantePatchBody,
  ParticipantesData,
} from '@/types/participants/event-participants.type';

/** Avisos de la API (nombre conservado, persona en otros eventos): un Sonner informativo, que dura más. */
function toastWarnings(warnings: string[]): void {
  for (const warning of warnings) toast.info(warning, { duration: 10_000 });
}

/**
 * Cada mutación invalida la lista **de ese evento** (y con ella el resumen). Los errores (409, 400)
 * los maneja la pantalla junto al campo o en un diálogo: `showToast: false` apaga el toast global.
 */
function useInvalidateEvent(eventoId: string) {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: participantKeys.event(eventoId) });
}

export function useCreateParticipantMutation(eventoId: string) {
  const invalidate = useInvalidateEvent(eventoId);
  return useMutation({
    mutationFn: (body: ParticipanteBody) => create(eventoId, body),
    meta: { showToast: false },
    onSuccess: async ({ warnings }) => {
      toast.success('Participante agregado');
      toastWarnings(warnings);
      await invalidate();
    },
  });
}

export function useUpdateParticipantMutation(eventoId: string) {
  const invalidate = useInvalidateEvent(eventoId);
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: ParticipantePatchBody }) =>
      update(eventoId, id, body),
    meta: { showToast: false },
    onSuccess: async ({ warnings }) => {
      toast.success('Participante actualizado');
      toastWarnings(warnings);
      await invalidate();
    },
    // Un 404 (lo quitaron de la lista) también refresca.
    onError: () => invalidate(),
  });
}

export function useRemoveParticipantMutation(eventoId: string) {
  const invalidate = useInvalidateEvent(eventoId);
  return useMutation({
    mutationFn: (id: string) => remove(eventoId, id),
    // El 409 se muestra en el diálogo: lo decide la pantalla.
    meta: { showToast: false },
    onSuccess: async () => {
      toast.success('Participante quitado de la lista');
      await invalidate();
    },
    onError: () => invalidate(),
  });
}

// ---------------------------------------------------------------------------
// Asistencia (actualización optimista)
// ---------------------------------------------------------------------------

type ListSnapshot = [readonly unknown[], ParticipantesData | undefined][];

/** El participante con la asistencia cambiada, como la dejaría el servidor (y el resumen ajustado). */
export function withAttendance(
  data: ParticipantesData,
  participanteId: string,
  presente: boolean,
  now: string,
): ParticipantesData {
  const target = data.participantes.find((item) => item.id === participanteId);
  if (!target || (target.asistencia === 'presente') === presente) return data;
  const next: ParticipanteEvento = presente
    ? { ...target, asistencia: 'presente', presenteEn: now, presentePor: 'admin' }
    : { ...target, asistencia: 'invitado', presenteEn: null, presentePor: null };
  const delta = presente ? 1 : -1;
  return {
    ...data,
    participantes: data.participantes.map((item) => (item.id === participanteId ? next : item)),
    resumen: {
      ...data.resumen,
      presentes: data.resumen.presentes + delta,
      invitados: data.resumen.invitados - delta,
    },
  };
}

function patchEventLists(
  queryClient: QueryClient,
  eventoId: string,
  change: (data: ParticipantesData) => ParticipantesData,
): void {
  queryClient.setQueriesData<ParticipantesData>(
    { queryKey: participantKeys.event(eventoId) },
    (data) => (data ? change(data) : data),
  );
}

interface AttendanceVariables {
  participanteId: string;
  presente: boolean;
}

/**
 * Pasar lista: cambia al instante (en todas las páginas y filtros ya cargados del evento) y vuelve
 * atrás con el error si falla. Devuelve `markAttendance`, que además avisa con un toast: al marcar,
 * con la acción "Deshacer".
 */
export function useAttendanceMutation(eventoId: string) {
  const queryClient = useQueryClient();
  const invalidate = useInvalidateEvent(eventoId);

  const mutation = useMutation({
    mutationFn: ({ participanteId, presente }: AttendanceVariables) =>
      setAttendance(eventoId, participanteId, { presente }),
    onMutate: async ({ participanteId, presente }) => {
      await queryClient.cancelQueries({ queryKey: participantKeys.event(eventoId) });
      const snapshot: ListSnapshot = queryClient.getQueriesData<ParticipantesData>({
        queryKey: participantKeys.event(eventoId),
      });
      const now = new Date().toISOString();
      patchEventLists(queryClient, eventoId, (data) =>
        withAttendance(data, participanteId, presente, now),
      );
      return { snapshot };
    },
    onError: (_error, _variables, context) => {
      for (const [key, data] of context?.snapshot ?? []) queryClient.setQueryData(key, data);
    },
    onSettled: () => invalidate(),
  });

  const { mutate } = mutation;

  function markAttendance(participanteId: string, presente: boolean): void {
    mutate(
      { participanteId, presente },
      {
        onSuccess: () => {
          if (presente) {
            toast.success('Marcado como presente', {
              action: { label: 'Deshacer', onClick: () => markAttendance(participanteId, false) },
            });
          } else {
            toast.success('Marcado como invitado');
          }
        },
      },
    );
  }

  return { markAttendance, isPending: mutation.isPending };
}
