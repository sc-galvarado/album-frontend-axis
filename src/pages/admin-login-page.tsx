import { zodResolver } from '@hookform/resolvers/zod';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { CircleAlert, Eye, EyeOff } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';

import { LogoAxis } from '@/components/brand/logo-axis';
import { BrandCard } from '@/components/registro/brand-card';
import { PatternLayout } from '@/components/registro/pattern-layout';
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
import { Input } from '@/components/ui/input';
import { getApiErrorInfo } from '@/features/axios/helpers/api-error.helper';
import { applyValidationErrors } from '@/features/axios/helpers/apply-validation-errors.helper';
import { resolveLoginRedirect } from '@/lib/login-redirect';
import { useLoginMutation } from '@/mutation/auth/login.mutation';
import { loginBodySchema } from '@/schemas/auth/auth.schema';
import type { LoginBody, LoginFormValues } from '@/types/auth/auth.type';

interface LoginAlert {
  title: string;
  message: string;
}

/**
 * /admin/login: fuera del panel, mobile first, con la marca Axis: el mismo fondo del registro
 * (patrón sobre Mármol) y una tarjeta blanca con el logo.
 */
export function AdminLoginPage() {
  const { redirect } = useSearch({ from: '/admin/login' });
  const navigate = useNavigate();
  const login = useLoginMutation();
  const [showPassword, setShowPassword] = useState(false);
  const [alert, setAlert] = useState<LoginAlert | null>(null);

  const form = useForm<LoginFormValues, unknown, LoginBody>({
    resolver: zodResolver(loginBodySchema),
    defaultValues: { username: '', password: '' },
  });

  const onSubmit = async (values: LoginBody) => {
    setAlert(null);
    try {
      await login.mutateAsync(values);
    } catch (error) {
      // 400: cada error a su campo. 401, 429, sin conexión y el resto: alerta en la tarjeta.
      if (applyValidationErrors(error, form.setError)) return;
      const { title, message } = getApiErrorInfo(error);
      setAlert({ title, message });
      return;
    }
    await navigate({ href: resolveLoginRedirect(redirect), replace: true });
  };

  const isPending = login.isPending || form.formState.isSubmitting;
  const PasswordIcon = showPassword ? EyeOff : Eye;

  return (
    <PatternLayout>
      <BrandCard className="px-5 py-7 sm:px-7">
        <header className="flex flex-col items-center gap-1 text-center">
          <LogoAxis className="mb-4" />
          <h1 className="text-2xl font-black tracking-wide text-brand uppercase">Ingresar</h1>
          <p className="text-sm text-muted-foreground">Panel de administración</p>
        </header>
        <Form {...form}>
          <form
            noValidate
            onSubmit={(event) => void form.handleSubmit(onSubmit)(event)}
            className="flex flex-col gap-5"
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
              name="username"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Usuario</FormLabel>
                  <FormControl>
                    <Input
                      {...field}
                      autoComplete="username"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      className="h-11 text-base"
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="password"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Contraseña</FormLabel>
                  <div className="relative">
                    <FormControl>
                      <Input
                        {...field}
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="current-password"
                        className="h-11 pr-12 text-base"
                      />
                    </FormControl>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                      aria-pressed={showPassword}
                      onClick={() => setShowPassword((value) => !value)}
                      className="absolute top-0 right-0 text-muted-foreground"
                    >
                      <PasswordIcon />
                    </Button>
                  </div>
                  <FormMessage />
                </FormItem>
              )}
            />

            <Button type="submit" size="lg" disabled={isPending} className="w-full">
              {isPending ? 'Ingresando…' : 'Iniciar sesión'}
            </Button>
          </form>
        </Form>
      </BrandCard>
    </PatternLayout>
  );
}
