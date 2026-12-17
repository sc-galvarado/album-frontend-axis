import type { ReactNode } from 'react';

import { cn } from '@/lib/utils';

/**
 * Fondo de marca: el patrón del mural de Axis sobre Mármol (`bg-patron-axis`), fijo a la ventana
 * (debajo de la franja de ambiente). Es decorativo y queda detrás del contenido: el padre tiene
 * que crear su propio contexto de apilamiento (`isolate`).
 */
export function PatternBackground({
  animated = false,
}: {
  /** Entrada suave del fondo (la del registro); respeta `prefers-reduced-motion`. */
  animated?: boolean;
}) {
  return (
    <div
      aria-hidden="true"
      data-testid="pattern-background"
      className="pointer-events-none fixed inset-x-0 top-(--env-banner-h) bottom-0 -z-10 overflow-hidden bg-muted"
    >
      <div className={cn('absolute inset-0 bg-patron-axis', animated && 'anim-bg')} />
    </div>
  );
}

/**
 * Pantalla completa de `/` (registro y listado), de las pantallas de entrada al evento y del login
 * del admin: el patrón de fondo y el contenido centrado. Ocupa `100svh` menos la franja de
 * ambiente. Usa `min-h` (no un alto fijo ni `overflow-hidden`) para que, si el teclado del celular
 * tapa la tarjeta, se pueda hacer scroll. Al vivir en la ruta, el fondo no se vuelve a montar (ni
 * a animar) al pasar del registro al listado.
 */
export function PatternLayout({ children }: { children: ReactNode }) {
  return (
    <main className="relative isolate flex min-h-[calc(100svh-var(--env-banner-h))] items-center justify-center p-4">
      <PatternBackground animated />
      {children}
    </main>
  );
}
