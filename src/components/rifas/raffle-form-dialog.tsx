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
  Rifa,
  RifaBody,
  RifaFormOutput,
  RifaFormValues,
  RifaPatchBody,
} from '@/types/raffles/raffles.type';

function RaffleForm({
  rifa,
  defaultDate,
  onSubmitCreate,
  onSubmitUpdate,
  onSuccess,
  onError,
}: {
  rifa?: Rifa;
  /** La fecha por defecto de una rifa nueva: la del evento. */
  defaultDate: string;
  onSubmitCreate: (body: RifaBody) => Promise<unknown>;
  onSubmitUpdate: (body: RifaPatchBody) => Promise<unknown>;
  onSuccess: () => void;
  onError: (error: unknown) => void;
}) {
  const form = useForm<RifaFormValues, unknown, RifaFormOutput>({
    resolver: zodResolver(raffleFormSchema),
    defaultValues: rifa
      ? { nombre: rifa.nombre, descripcion: rifa.descripcion ?? '', fecha: rifa.fecha }
      : { nombre: '', descripcion: '', fecha: defaultDate },
  });

  const submit = async (values: RifaFormOutput) => {
    try {
      if (rifa) {
        const body: RifaPatchBody = {};
        if (values.nombre !== rifa.nombre) body.nombre = values.nombre;
        if (values.descripcion !== (rifa.descripcion ?? '')) {
          body.descripcion = values.descripcion === '' ? null : values.descripcion;
        }
        if (values.fecha !== rifa.fecha) body.fecha = values.fecha;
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
                  placeholder="Rifa de fin de año"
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
          {form.formState.isSubmitting ? 'Guardando…' : rifa ? 'Guardar cambios' : 'Crear rifa'}
        </Button>
      </form>
    </Form>
  );
}

/** Crear (`rifa` en `null`) o editar una rifa, en `Dialog` / `Sheet`. */
export function RaffleFormDialog({
  open,
  rifa,
  eventoId,
  eventDate,
  onClose,
}: {
  open: boolean;
  rifa: Rifa | null;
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
      title={rifa ? 'Editar rifa' : 'Nueva rifa'}
      description={
        rifa ? 'Cambiá los datos de la rifa.' : 'La fecha es, por defecto, la del evento.'
      }
    >
      <RaffleForm
        key={rifa?.id ?? 'nueva'}
        rifa={rifa ?? undefined}
        defaultDate={eventDate}
        onSubmitCreate={(body) => create.mutateAsync(body)}
        onSubmitUpdate={(body) => update.mutateAsync({ id: rifa?.id ?? '', body })}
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
