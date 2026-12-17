import type { ReactNode } from 'react';

import { LogoAxis } from '@/components/brand/logo-axis';

/**
 * Layout público (/evento/..., /f/..., /estado): mobile first, cabecera Cobre con el logo de Axis.
 * El contenido usa una columna angosta en móvil y se ensancha en tablet y escritorio.
 */
export function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-[calc(100svh-var(--env-banner-h))] flex-col bg-background">
      <header className="sticky top-(--env-banner-h) z-40 border-b-[5px] border-brand-accent bg-brand text-brand-foreground">
        <div className="mx-auto flex h-16 w-full max-w-5xl items-center justify-between gap-3 px-4 md:px-8">
          <LogoAxis size="sm" />
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 md:px-8 md:py-10">{children}</main>
    </div>
  );
}
