import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';

import { Button } from '@/components/ui/button';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { ResponsiveModal } from '@/components/ui/responsive-modal';
import { Textarea } from '@/components/ui/textarea';
import { applyValidationErrors } from '@/features/axios/helpers/apply-validation-errors.helper';
import { getApiErrorInfo } from '@/features/axios/helpers/api-error.helper';
import { toastApiError } from '@/features/tanstack-query/query-client';
import {
  useCreateRaffleMutation,
  useUpdateRaffleMutation,
} from '@/mutation/raffles/raffles.mutation';
import { raffleFormSchema } from '@/schemas/raffles/raffles.schema';
import type {
  Sorteo,
  SorteoBody,
  SorteoFormOutput,
  SorteoFormValues,
  SorteoPatchBody,
} from '@/types/raffles/raffles.type';

function RaffleForm({
  sorteo,
  defaultDate,
  onSubmitCreate,
  onSubmitUpdate,
  onSuccess,
  onError,
}: {
  sorteo?: Sorteo;
  /** La fecha por defecto de un sorteo nuevo: la del evento. */
  defaultDate: string;
  onSubmitCreate: (body: SorteoBody) => Promise<unknown>;
  onSubmitUpdate: (body: SorteoPatchBody) => Promise<unknown>;
  onSuccess: () => void;
  onError: (error: unknown) => void;
}) {
  const form = useForm<SorteoFormValues, unknown, SorteoFormOutput>({
    resolver: zodResolver(raffleFormSchema),
    defaultValues: sorteo
      ? { nombre: sorteo.nombre, descripcion: sorteo.descripcion ?? '', fecha: sorteo.fecha }
      : { nombre: '', descripcion: '', fecha: defaultDate },
  });

  const submit = async (values: SorteoFormOutput) => {
    try {
      if (sorteo) {
        const body: SorteoPatchBody = {};
        if (values.nombre !== sorteo.nombre) body.nombre = values.nombre;
        if (values.descripcion !== (sorteo.descripcion ?? '')) {
          body.descripcion = values.descripcion === '' ? null : values.descripcion;
        }
        if (values.fecha !== sorteo.fecha) body.fecha = values.fecha;
        // Sin cambios: no hay nada que mandar.
        if (Object.keys(body).length > 0) await onSubmitUpdate(body);
      } else {
        await onSubmitCreate({
          nombre: values.nombre,
          fecha: values.fecha,
          ...(values.descripcion ? { descripcion: values.descripcion } : {}),
        });
      }
    } catch (error) {
      if (applyValidationErrors(error, form.setError)) return;
      onError(error);
      return;
    }
    onSuccess();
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
          name="nombre"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Nombre</FormLabel>
              <FormControl>
                <Input
                  {...field}
                  type="text"
                  autoComplete="off"
                  placeholder="Sorteo de fin de año"
                  className="h-11"
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="descripcion"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Descripción (opcional)</FormLabel>
              <FormControl>
                <Textarea {...field} rows={3} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="fecha"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Fecha</FormLabel>
              <FormControl>
                <Input {...field} type="date" className="h-11" />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <Button type="submit" size="lg" disabled={form.formState.isSubmitting} className="w-full">
          {form.formState.isSubmitting ? 'Guardando…' : sorteo ? 'Guardar cambios' : 'Crear sorteo'}
        </Button>
      </form>
    </Form>
  );
}

/** Crear (`sorteo` en `null`) o editar un sorteo, en `Dialog` / `Sheet`. */
export function RaffleFormDialog({
  open,
  sorteo,
  eventoId,
  eventDate,
  onClose,
}: {
  open: boolean;
  sorteo: Sorteo | null;
  eventoId: string;
  eventDate: string;
  onClose: () => void;
}) {
  const create = useCreateRaffleMutation(eventoId);
  const update = useUpdateRaffleMutation();

  return (
    <ResponsiveModal
      open={open}
      onOpenChange={(next) => !next && onClose()}
      title={sorteo ? 'Editar sorteo' : 'Nuevo sorteo'}
      description={
        sorteo ? 'Cambiá los datos del sorteo.' : 'La fecha es, por defecto, la del evento.'
      }
    >
      <RaffleForm
        key={sorteo?.id ?? 'nueva'}
        sorteo={sorteo ?? undefined}
        defaultDate={eventDate}
        onSubmitCreate={(body) => create.mutateAsync(body)}
        onSubmitUpdate={(body) => update.mutateAsync({ id: sorteo?.id ?? '', body })}
        onSuccess={onClose}
        onError={(error) => {
          toastApiError(error);
          // 404 (la borraron) o 409 (cerrada): la lista ya se refrescó.
          const status = getApiErrorInfo(error).status;
          if (status === 404 || status === 409) onClose();
        }}
      />
    </ResponsiveModal>
  );
}
