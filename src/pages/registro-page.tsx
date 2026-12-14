import { zodResolver } from '@hookform/resolvers/zod';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { ArrowRight, CircleAlert, IdCard, Info, User, type LucideIcon } from 'lucide-react';
import { useState, type CSSProperties, type ReactNode } from 'react';
import { useForm } from 'react-hook-form';

import { LogoUnoBadge } from '@/components/brand/logo-uno';
import { GlassCard } from '@/components/registro/glass-card';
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
import { filterIdentidad, filterName, IDENTIDAD_MAX_LENGTH } from '@/lib/identidad';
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
 * Campo de vidrio: sin caja, con línea inferior que se pinta al enfocar. 16 px de texto
 * (`text-base`): con menos, iOS hace zoom al enfocar. El `placeholder=" "` hace flotar la etiqueta.
 */
const inputClassName =
  'peer glass-autofill block w-full appearance-none rounded-none border-0 border-b-2 border-white/60 bg-transparent px-0 py-2.5 text-base text-white transition-colors focus:border-brand-accent focus:ring-0 focus:outline-none aria-invalid:border-error-claro';

/** Etiqueta flotante: sobre el campo vacío y, al enfocar o con texto, chica arriba. */
const labelClassName =
  'absolute top-2.5 left-0 -z-10 origin-[0] -translate-y-6 scale-75 gap-2 text-base leading-6 font-normal text-white/85 transition duration-300 peer-placeholder-shown:translate-y-0 peer-placeholder-shown:scale-100 peer-focus:-translate-y-6 peer-focus:scale-75 peer-focus:text-white data-[error=true]:text-error-claro';

const messageClassName = 'text-sm font-medium text-error-claro';

function FloatingLabel({ icon: Icon, children }: { icon: LucideIcon; children: ReactNode }) {
  return (
    <FormLabel className={labelClassName}>
      <Icon aria-hidden="true" className="size-4 shrink-0" />
      {children}
    </FormLabel>
  );
}

/**
 * `/` sin registro en el teléfono: identidad (texto libre) y nombre completo en
 * una tarjeta de vidrio sobre la foto de la estación (el fondo lo pone `SkyLayout`, en la ruta).
 */
export function RegistroPage() {
  const { redirect } = useSearch({ from: '/' });
  const navigate = useNavigate();
  const registerParticipant = useRegisterMutation();
  const [alert, setAlert] = useState<RegistroAlert | null>(null);

  const form = useForm<RegistroFormValues, unknown, RegistroBody>({
    resolver: zodResolver(registroFormSchema),
    defaultValues: { name: '', identidad: '' },
  });

  const onSubmit = async (values: RegistroBody) => {
    setAlert(null);
    try {
      await registerParticipant.mutateAsync(values);
    } catch (error) {
      // 400: cada error a su campo. 429, sin conexión y el resto: alerta en el formulario.
      if (applyValidationErrors(error, form.setError)) return;
      const { title, message } = getApiErrorInfo(error);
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
    <GlassCard className="anim-card">
      <div className="text-center">
        <LogoUnoBadge className="anim-logo mb-4" />
        <h1 className="anim-item text-3xl font-bold" style={itemOrder(0)}>
          Registro
        </h1>
        <p className="anim-item mt-2 text-sm leading-relaxed text-white/85" style={itemOrder(1)}>
          Ingresá tu identidad y tu nombre para entrar a los álbumes.
        </p>
      </div>

      <Form {...form}>
        <form
          noValidate
          onSubmit={(event) => void form.handleSubmit(onSubmit)(event)}
          className="space-y-8"
        >
          {alert && (
            <Alert
              variant="destructive"
              className="border-error-claro/50 bg-noche/50 text-error-claro *:data-[slot=alert-description]:text-white"
            >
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
                    onChange={(event) => field.onChange(filterIdentidad(event.target.value))}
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

          <FormField
            control={form.control}
            name="name"
            render={({ field }) => (
              <FormItem className="anim-item relative z-0 gap-1" style={itemOrder(3)}>
                <FormControl>
                  <input
                    {...field}
                    type="text"
                    onChange={(event) => field.onChange(filterName(event.target.value))}
                    autoComplete="name"
                    autoCapitalize="words"
                    placeholder=" "
                    className={inputClassName}
                  />
                </FormControl>
                <FloatingLabel icon={User}>Nombre completo</FloatingLabel>
                <FormMessage className={messageClassName} />
              </FormItem>
            )}
          />

          <Button
            type="submit"
            variant="secondary"
            size="lg"
            disabled={isPending}
            className="anim-item group w-full"
            style={itemOrder(4)}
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
        className="anim-item flex items-start justify-center gap-2 text-center text-xs leading-snug text-white/85"
        style={itemOrder(5)}
      >
        <Info aria-hidden="true" className="mt-px size-4 shrink-0" />
        Las fotos que compartas serán visibles para los asistentes de los eventos.
      </p>
    </GlassCard>
  );
}
