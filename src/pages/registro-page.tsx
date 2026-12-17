import { zodResolver } from '@hookform/resolvers/zod';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { ArrowRight, CircleAlert, IdCard, Info, type LucideIcon } from 'lucide-react';
import { useState, type CSSProperties, type ReactNode } from 'react';
import { useForm } from 'react-hook-form';

import { LogoAxis } from '@/components/brand/logo-axis';
import { BrandCard } from '@/components/registro/brand-card';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { getApiErrorInfo } from '@/features/axios/helpers/api-error.helper';
import { applyValidationErrors } from '@/features/axios/helpers/apply-validation-errors.helper';
import { handleIdentidadChange, IDENTIDAD_MAX_LENGTH } from '@/lib/identidad';
import { resolveParticipantRedirect } from '@/lib/participant-redirect';
import { cn } from '@/lib/utils';
import { useRegisterMutation } from '@/mutation/participants/register.mutation';
import { registroFormSchema } from '@/schemas/participants/participants.schema';
import type { RegistroBody, RegistroFormValues } from '@/types/participants/participants.type';

interface RegistroAlert {
  title: string;
  message: string;
}

/** Orden de aparición de cada elemento (`anim-item` usa `--i` para el retraso). */
const itemOrder = (index: number) => ({ '--i': index }) as CSSProperties;

/**
 * Campo sin caja, con línea inferior gris que pasa a Jade al enfocar. 16 px de texto
 * (`text-base`): con menos, iOS hace zoom al enfocar. El `placeholder=" "` hace flotar la etiqueta.
 */
const inputClassName =
  'peer field-autofill block w-full appearance-none rounded-none border-0 border-b-2 border-input bg-transparent px-0 py-2.5 text-base text-foreground transition-colors focus:border-secondary focus:ring-0 focus:outline-none aria-invalid:border-destructive';

/** Etiqueta flotante: sobre el campo vacío y, al enfocar o con texto, chica arriba. */
const labelClassName =
  'absolute top-2.5 left-0 -z-10 origin-[0] -translate-y-6 scale-75 gap-2 text-base leading-6 font-normal text-muted-foreground transition duration-300 peer-placeholder-shown:translate-y-0 peer-placeholder-shown:scale-100 peer-focus:-translate-y-6 peer-focus:scale-75 peer-focus:text-secondary data-[error=true]:text-destructive';

const messageClassName = 'text-sm font-medium text-destructive';

function FloatingLabel({ icon: Icon, children }: { icon: LucideIcon; children: ReactNode }) {
  return (
    <FormLabel className={labelClassName}>
      <Icon aria-hidden="true" className="size-4 shrink-0" />
      {children}
    </FormLabel>
  );
}

/**
 * `/` sin registro en el teléfono: identidad (texto libre) en una tarjeta blanca sobre el patrón
 * de Axis (el fondo lo pone `PatternLayout`, en la ruta).
 */
export function RegistroPage() {
  const { redirect } = useSearch({ from: '/' });
  const navigate = useNavigate();
  const registerParticipant = useRegisterMutation();
  const [alert, setAlert] = useState<RegistroAlert | null>(null);

  const form = useForm<RegistroFormValues, unknown, RegistroBody>({
    resolver: zodResolver(registroFormSchema),
    defaultValues: { identidad: '' },
  });

  const onSubmit = async (values: RegistroBody) => {
    setAlert(null);
    try {
      await registerParticipant.mutateAsync(values);
    } catch (error) {
      // 400: cada error a su campo. 429, sin conexión y el resto: alerta en el formulario.
      if (applyValidationErrors(error, form.setError)) return;
      const { title, message, status } = getApiErrorInfo(error);
      // 404: la identidad no está en el sistema. El mensaje va bajo el campo, que queda como estaba.
      if (status === 404) {
        form.setError('identidad', { type: 'server', message });
        return;
      }
      setAlert({ title, message });
      return;
    }
    // Con el registro guardado, vuelve a la página del evento que se quería abrir; si no hay
    // (o no es una página del evento), se queda en `/`, que ahora muestra el listado.
    const target = resolveParticipantRedirect(redirect);
    if (target) await navigate({ href: target, replace: true });
    else if (redirect !== undefined) await navigate({ to: '/', search: {}, replace: true });
  };

  const isPending = registerParticipant.isPending || form.formState.isSubmitting;

  return (
    <BrandCard className="anim-card">
      <div className="text-center">
        <LogoAxis className="anim-logo mb-5" />
        <h1 className="anim-item text-3xl font-bold" style={itemOrder(0)}>
          Registro
        </h1>
        <p
          className="anim-item mt-2 text-sm leading-relaxed text-muted-foreground"
          style={itemOrder(1)}
        >
          Ingresá tu identidad para entrar a los álbumes.
        </p>
      </div>

      <Form {...form}>
        <form
          noValidate
          onSubmit={(event) => void form.handleSubmit(onSubmit)(event)}
          className="space-y-8"
        >
          {alert && (
            <Alert variant="destructive">
              <CircleAlert />
              <AlertTitle>{alert.title}</AlertTitle>
              <AlertDescription>{alert.message}</AlertDescription>
            </Alert>
          )}

          <FormField
            control={form.control}
            name="identidad"
            render={({ field }) => (
              <FormItem className="anim-item relative z-0 gap-1" style={itemOrder(2)}>
                <FormControl>
                  <input
                    {...field}
                    type="text"
                    onChange={(event) => handleIdentidadChange(event, field.value, field.onChange)}
                    inputMode="text"
                    autoComplete="off"
                    maxLength={IDENTIDAD_MAX_LENGTH}
                    placeholder=" "
                    className={cn(inputClassName, 'tracking-wider')}
                  />
                </FormControl>
                <FloatingLabel icon={IdCard}>Número de identidad</FloatingLabel>
                <FormMessage className={messageClassName} />
              </FormItem>
            )}
          />

          <Button
            type="submit"
            size="lg"
            disabled={isPending}
            className="anim-item group w-full"
            style={itemOrder(3)}
          >
            {isPending ? 'Registrando…' : 'Registrarse'}
            {!isPending && (
              <ArrowRight
                aria-hidden="true"
                className="size-5 transition-transform group-hover:translate-x-1"
              />
            )}
          </Button>
        </form>
      </Form>

      <p
        className="anim-item flex items-start justify-center gap-2 text-center text-xs leading-snug text-muted-foreground"
        style={itemOrder(4)}
      >
        <Info aria-hidden="true" className="mt-px size-4 shrink-0" />
        Las fotos que compartas serán visibles para los asistentes de los eventos.
      </p>
    </BrandCard>
  );
}
