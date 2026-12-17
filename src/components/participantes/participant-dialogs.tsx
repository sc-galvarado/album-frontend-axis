import { useState } from 'react';

import { ParticipantForm } from '@/components/participantes/participant-form';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { ResponsiveModal } from '@/components/ui/responsive-modal';
import { getApiErrorInfo } from '@/features/axios/helpers/api-error.helper';
import { toastApiError } from '@/features/tanstack-query/query-client';
import { formatIdentidad } from '@/lib/identidad';
import {
  useCreateParticipantMutation,
  useRemoveParticipantMutation,
  useUpdateParticipantMutation,
} from '@/mutation/participants/participants.mutation';
import type { ParticipanteEvento } from '@/types/participants/event-participants.type';

/** Agregar a la lista del evento: modal (en móvil, hoja desde abajo) con nombre e identidad. */
export function AddParticipantDialog({
  eventoId,
  open,
  onClose,
}: {
  eventoId: string;
  open: boolean;
  onClose: () => void;
}) {
  const create = useCreateParticipantMutation(eventoId);

  return (
    <ResponsiveModal
      open={open}
      onOpenChange={(next) => !next && onClose()}
      title="Agregar participante"
      description="Se suma a la lista de este evento."
    >
      {open && (
        <ParticipantForm
          submitLabel="Agregar participante"
          pendingLabel="Agregando…"
          onSubmit={(body) => create.mutateAsync(body)}
          onSuccess={onClose}
          onError={toastApiError}
        />
      )}
    </ResponsiveModal>
  );
}

/** Editar: nombre e identidad de la persona (es global: si está en otros eventos, la API avisa). */
export function EditParticipantDialog({
  eventoId,
  participante,
  onClose,
}: {
  eventoId: string;
  participante: ParticipanteEvento | null;
  onClose: () => void;
}) {
  const update = useUpdateParticipantMutation(eventoId);

  return (
    <ResponsiveModal
      open={participante !== null}
      onOpenChange={(open) => !open && onClose()}
      title="Editar participante"
      description="Cambiá el nombre o la identidad."
    >
      {participante && (
        <ParticipantForm
          key={participante.id}
          defaultValues={{
            name: participante.persona.name,
            identidad: formatIdentidad(participante.persona.identidad),
          }}
          submitLabel="Guardar"
          pendingLabel="Guardando…"
          onSubmit={(body) => update.mutateAsync({ id: participante.id, body })}
          onSuccess={onClose}
          onError={(error) => {
            // 404: lo quitaron de la lista. El toast trae el message de la API y la lista ya se refrescó.
            toastApiError(error);
            if (getApiErrorInfo(error).status === 404) onClose();
          }}
        />
      )}
    </ResponsiveModal>
  );
}

/**
 * Quitar de la lista: la persona no se borra (sigue en Contactos). Si la API responde `409`,
 * muestra su `title` y `message`.
 */
export function RemoveParticipantDialog({
  eventoId,
  participante,
  onClose,
}: {
  eventoId: string;
  participante: ParticipanteEvento | null;
  onClose: () => void;
}) {
  const remove = useRemoveParticipantMutation(eventoId);
  const [conflict, setConflict] = useState<{ title: string; message: string } | null>(null);

  const close = () => {
    setConflict(null);
    onClose();
  };

  const confirm = async () => {
    if (!participante) return;
    try {
      await remove.mutateAsync(participante.id);
      close();
    } catch (error) {
      const info = getApiErrorInfo(error);
      if (info.status === 409) {
        setConflict({ title: info.title, message: info.message });
        return;
      }
      toastApiError(error);
      close();
    }
  };

  const name = participante?.persona.name;

  return (
    <AlertDialog open={participante !== null} onOpenChange={(open) => !open && close()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {conflict ? conflict.title : `¿Quitar a ${name} de la lista?`}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {conflict
              ? conflict.message
              : `Se quita a ${name} de la lista de este evento. Ya no va a poder entrar.`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{conflict ? 'Cerrar' : 'Cancelar'}</AlertDialogCancel>
          {!conflict && (
            <AlertDialogAction
              variant="destructive"
              disabled={remove.isPending}
              onClick={(event) => {
                event.preventDefault();
                void confirm();
              }}
            >
              Quitar de la lista
            </AlertDialogAction>
          )}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
