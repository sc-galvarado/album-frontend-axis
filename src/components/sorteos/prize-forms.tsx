import { zodResolver } from '@hookform/resolvers/zod';
import { Plus } from 'lucide-react';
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
import { applyValidationErrors } from '@/features/axios/helpers/apply-validation-errors.helper';
import { prizeFormSchema } from '@/schemas/raffles/raffles.schema';
import type { PremioBody, PremioFormOutput, PremioFormValues } from '@/types/raffles/raffles.type';

/**
 * Nombre y cantidad de un premio. Para agregar (`compact`: el nombre en su fila y, abajo, cantidad y el botón "Agregar
 * premio") y para editar (en el diálogo, con "Guardar cambios").
 */
export function PrizeForm({
  initial,
  compact = false,
  submitLabel,
  onSubmit,
  onError,
  onSuccess,
}: {
  initial?: PremioBody;
  compact?: boolean;
  submitLabel: string;
  onSubmit: (body: PremioBody) => Promise<unknown>;
  onError: (error: unknown) => void;
  onSuccess?: () => void;
}) {
  const form = useForm<PremioFormValues, unknown, PremioFormOutput>({
    resolver: zodResolver(prizeFormSchema),
    defaultValues: {
      nombre: initial?.nombre ?? '',
      cantidad: initial ? String(initial.cantidad) : '1',
    },
  });

  const submit = async (values: PremioFormOutput) => {
    try {
      await onSubmit({ nombre: values.nombre, cantidad: Number(values.cantidad) });
    } catch (error) {
      if (applyValidationErrors(error, form.setError)) return;
      onError(error);
      return;
    }
    if (!initial) form.reset({ nombre: '', cantidad: '1' });
    onSuccess?.();
  };

  return (
    <Form {...form}>
      <form
        noValidate
        onSubmit={(event) => void form.handleSubmit(submit)(event)}
        className={compact ? 'flex flex-col gap-3' : 'flex flex-col gap-4'}
      >
        <FormField
          control={form.control}
          name="nombre"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Premio</FormLabel>
              <FormControl>
                <Input
                  {...field}
                  type="text"
                  autoComplete="off"
                  placeholder="Ej.: Televisor 50 pulgadas"
                  className="h-11"
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        {/* Compacto: el nombre va solo, a todo el ancho; abajo, la cantidad y el botón en una fila. */}
        <div
          className={compact ? 'flex flex-col gap-3 md:flex-row md:items-start' : 'contents'}
          data-testid={compact ? 'prize-form-second-row' : undefined}
        >
          <FormField
            control={form.control}
            name="cantidad"
            render={({ field }) => (
              <FormItem className={compact ? 'md:w-28' : undefined}>
                <FormLabel>Cantidad</FormLabel>
                <FormControl>
                  <Input
                    {...field}
                    type="text"
                    inputMode="numeric"
                    autoComplete="off"
                    className="h-11"
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <Button
            type="submit"
            size="lg"
            disabled={form.formState.isSubmitting}
            className={compact ? 'h-11 md:mt-[1.375rem] md:flex-1' : 'w-full'}
          >
            {compact && <Plus />}
            {form.formState.isSubmitting ? 'Guardando…' : submitLabel}
          </Button>
        </div>
      </form>
    </Form>
  );
}
