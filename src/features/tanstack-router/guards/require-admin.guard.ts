import type { QueryClient } from '@tanstack/react-query';
import { redirect } from '@tanstack/react-router';

import { getErrorStatus } from '@/features/axios/helpers/api-error.helper';
import { meOptions } from '@/queries/auth/auth.queries';
import { useAuthStore } from '@/store/auth.store';
import type { AuthSessionData } from '@/types/auth/auth.type';

/**
 * Guard de las rutas de gestión (`/admin/_panel` y `/admin/presentacion`), para su `beforeLoad`:
 * pregunta la sesión con `ensureQueryData(meOptions())` (usa la caché si ya la tiene) y,
 * ante un 401, redirige a `/admin/login?redirect=<ruta pedida>`.
 */
export async function requireAdminSession(
  queryClient: QueryClient,
  href: string,
): Promise<AuthSessionData> {
  try {
    const session = await queryClient.ensureQueryData(meOptions());
    useAuthStore.getState().setAdmin(session.admin);
    return session;
  } catch (error) {
    if (getErrorStatus(error) === 401) {
      useAuthStore.getState().clearAdmin();
      throw redirect({ to: '/admin/login', search: { redirect: href } });
    }
    throw error;
  }
}

/** Para el `beforeLoad` de /admin/login: la sesión actual, o `null` si no hay (o no se pudo saber). */
export async function getCurrentAdminSession(
  queryClient: QueryClient,
): Promise<AuthSessionData | null> {
  try {
    const session = await queryClient.ensureQueryData(meOptions());
    useAuthStore.getState().setAdmin(session.admin);
    return session;
  } catch {
    return null;
  }
}
