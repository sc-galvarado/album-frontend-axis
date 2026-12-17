import type { ComponentProps } from 'react';

import { cn } from '@/lib/utils';

/**
 * Tarjeta blanca sobre el patrón (registro, listado de `/`, pantallas de entrada y login del
 * admin): texto Grafito y sombra suave para despegarla del fondo.
 */
export function BrandCard({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      className={cn(
        'w-full max-w-sm space-y-6 rounded-2xl bg-card p-8 text-card-foreground shadow-xl shadow-grafito/15',
        className,
      )}
      {...props}
    />
  );
}
