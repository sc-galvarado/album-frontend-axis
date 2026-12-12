import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';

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
import { Button } from '@/components/ui/button';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { ResponsiveModal } from '@/components/ui/responsive-modal';
import { Textarea } from '@/components/ui/textarea';
import { applyValidationErrors } from '@/features/axios/helpers/apply-validation-errors.helper';
import { getApiErrorInfo } from '@/features/axios/helpers/api-error.helper';
import { toastApiError } from '@/features/tanstack-query/query-client';
import {
  useCreateParticipantMutation,
  useRemoveParticipantMutation,
  useSetExclusionMutation,
  useUpdateParticipantMutation,
} from '@/mutation/participants/participants.mutation';
import { exclusionFormSchema } from '@/schemas/participants/event-participants.schema';
import { formatTicket } from '@/lib/ticket';
import type {
  ExclusionFormValues,
  ParticipanteEvento,
} from '@/types/participants/event-participants.type';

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
      description="Se suma a la lista de este evento con el siguiente boleto."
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
            identidad: participante.persona.identidad,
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

function ExclusionForm({
  participante,
  eventoId,
  onClose,
}: {
  participante: ParticipanteEvento;
  eventoId: string;
  onClose: () => void;
}) {
  const exclude = useSetExclusionMutation(eventoId);
  const form = useForm<ExclusionFormValues, unknown, { motivo: string }>({
    resolver: zodResolver(exclusionFormSchema),
    defaultValues: { motivo: '' },
  });

  const submit = async ({ motivo }: { motivo: string }) => {
    try {
      await exclude.mutateAsync({ id: participante.id, body: { excluido: true, motivo } });
      onClose();
    } catch (error) {
      if (applyValidationErrors(error, form.setError)) return;
      toastApiError(error);
      if (getApiErrorInfo(error).status === 404) onClose();
    }
  };

  return (
    <Form {...form}>
      <form
        noValidate
        onSubmit={(event) => void form.handleSubmit(submit)(event)}
        className="flex flex-col gap-4"
      >
        <FormField
          control={form.control}
          name="motivo"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Motivo</FormLabel>
              <FormControl>
                <Textarea
                  {...field}
                  rows={3}
                  maxLength={200}
                  placeholder="Por ejemplo: es parte del equipo organizador"
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" disabled={form.formState.isSubmitting}>
            {form.formState.isSubmitting ? 'Excluyendo…' : 'Excluir'}
          </Button>
        </div>
      </form>
    </Form>
  );
}

/**
 * "Excluir del sorteo": el motivo es obligatorio (3 a 200). Cancelar deja todo como estaba (el
 * switch sigue al dato del servidor y vuelve a quedar encendido).
 */
export function ExcludeParticipantDialog({
  eventoId,
  participante,
  onClose,
}: {
  eventoId: string;
  participante: ParticipanteEvento | null;
  onClose: () => void;
}) {
  return (
    <ResponsiveModal
      open={participante !== null}
      onOpenChange={(open) => !open && onClose()}
      title="Excluir del sorteo"
      description={
        participante
          ? `${participante.persona.name} deja de participar en los sorteos de este evento. Escribí el motivo.`
          : undefined
      }
    >
      {participante && (
        <ExclusionForm
          key={participante.id}
          participante={participante}
          eventoId={eventoId}
          onClose={onClose}
        />
      )}
    </ResponsiveModal>
  );
}

/**
 * Quitar de la lista: la persona no se borra, pero su boleto no se vuelve a usar. Si la API
 * responde `409` (ganó un premio), muestra su `title` y `message`.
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
              : participante &&
                `Se quita a ${name} de la lista de este evento. Su boleto ${formatTicket(participante.boleto)} no se vuelve a usar.`}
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
