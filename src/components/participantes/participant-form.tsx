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
import { applyValidationErrors } from '@/features/axios/helpers/apply-validation-errors.helper';
import { handleIdentidadChange, IDENTIDAD_MAX_LENGTH } from '@/lib/identidad';
import { applyIdentityConflict } from '@/lib/participant-errors';
import { participantFormSchema } from '@/schemas/participants/event-participants.schema';
import type {
  ParticipanteBody,
  ParticipantFormValues,
} from '@/types/participants/event-participants.type';

interface ParticipantFormProps {
  defaultValues?: ParticipantFormValues;
  submitLabel: string;
  pendingLabel: string;
  /** Manda el participante. Si falla, el 400 y el 409 de identidad se ponen en su campo. */
  onSubmit: (values: ParticipanteBody) => Promise<unknown>;
  /** Todo error que no es de un campo (404, sin conexión…). */
  onError?: (error: unknown) => void;
  /** Se llama con el participante ya guardado. */
  onSuccess?: () => void;
}

/**
 * Nombre e identidad (texto libre, como en el registro) de un participante. Lo usan el
 * modal de alta y el de edición. La identidad se escribe con guiones (`handleIdentidadChange`) y
 * el esquema la manda sin ellos.
 */
export function ParticipantForm({
  defaultValues = { name: '', identidad: '' },
  submitLabel,
  pendingLabel,
  onSubmit,
  onError,
  onSuccess,
}: ParticipantFormProps) {
  const form = useForm<ParticipantFormValues, unknown, ParticipanteBody>({
    resolver: zodResolver(participantFormSchema),
    defaultValues,
  });

  const submit = async (values: ParticipanteBody) => {
    try {
      await onSubmit(values);
    } catch (error) {
      if (applyValidationErrors(error, form.setError)) return;
      if (applyIdentityConflict(error, form.setError)) return;
      onError?.(error);
      return;
    }
    onSuccess?.();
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
          name="name"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Nombre</FormLabel>
              <FormControl>
                <Input
                  {...field}
                  type="text"
                  autoComplete="off"
                  autoCapitalize="words"
                  placeholder="Nombre y apellido"
                  className="h-11"
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="identidad"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Identidad</FormLabel>
              <FormControl>
                <Input
                  {...field}
                  type="text"
                  inputMode="text"
                  autoComplete="off"
                  maxLength={IDENTIDAD_MAX_LENGTH}
                  placeholder="Número de identidad"
                  className="h-11 tracking-wider"
                  onChange={(event) => handleIdentidadChange(event, field.value, field.onChange)}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <Button type="submit" disabled={form.formState.isSubmitting} className="w-full">
          {form.formState.isSubmitting ? pendingLabel : submitLabel}
        </Button>
      </form>
    </Form>
  );
}
