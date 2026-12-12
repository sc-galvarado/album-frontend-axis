/** Adónde va el Admin después de entrar si no hay un `redirect` válido. */
export const DEFAULT_ADMIN_ROUTE = '/admin/eventos';

/** Rutas internas de gestión: `/admin` o `/tombola`, seguidas de nada, `/`, `?` o `#`. */
const INTERNAL_ADMIN_ROUTE = /^\/(?:admin|tombola)(?=$|[/?#])/;
const LOGIN_ROUTE = /^\/admin\/login(?=$|[/?#])/;

/**
 * Devuelve la ruta a la que volver después del login: el `redirect` de la URL solo si es una
 * ruta interna de gestión (`/admin…` o `/tombola…`, nunca otro sitio ni el propio login);
 * si no, `/admin/eventos`.
 */
export function resolveLoginRedirect(redirect: string | undefined): string {
  if (!redirect) return DEFAULT_ADMIN_ROUTE;
  // Barras invertidas o espacios (tab, salto de línea): los navegadores pueden leer "/\x" como "//x".
  if (/[\\\s]/.test(redirect)) return DEFAULT_ADMIN_ROUTE;
  if (!INTERNAL_ADMIN_ROUTE.test(redirect) || LOGIN_ROUTE.test(redirect)) {
    return DEFAULT_ADMIN_ROUTE;
  }
  return redirect;
}
