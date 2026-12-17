import type { ReactNode } from 'react';

import { LogoAxis } from '@/components/brand/logo-axis';
import { UploadPill } from '@/components/evento/upload-pill';
import { Skeleton } from '@/components/ui/skeleton';
import { formatDate } from '@/lib/format';
import type { EventoParticipante } from '@/types/participants/participants.type';

/**
 * Layout de todas las páginas del evento: cabecera Cobre con el logo (en su recuadro blanco), el
 * nombre y la fecha del evento. Mobile first: columna angosta que se ensancha en tablet y
 * escritorio.
 */
export function EventLayout({
  evento,
  children,
}: {
  evento: EventoParticipante;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-[calc(100svh-var(--env-banner-h))] flex-col bg-background">
      <header className="sticky top-(--env-banner-h) z-40 border-b-[5px] border-brand-accent bg-brand text-brand-foreground">
        <div className="mx-auto flex min-h-16 w-full max-w-5xl items-center gap-3 px-4 py-2 md:px-8">
          <LogoAxis size="sm" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-base leading-tight font-bold">{evento.name}</p>
            <p className="truncate text-xs leading-tight opacity-85">
              {formatDate(evento.eventDate)}
            </p>
          </div>
        </div>
        <UploadPill slug={evento.slug} />
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 md:px-8 md:py-10">{children}</main>
    </div>
  );
}

/** Mientras la ruta del evento pregunta a la API si la persona está en la lista. */
export function EventLayoutSkeleton() {
  return (
    <div
      role="status"
      aria-label="Cargando el evento"
      className="flex min-h-[calc(100svh-var(--env-banner-h))] flex-col bg-background"
    >
      <header className="border-b-[5px] border-brand-accent bg-brand">
        <div className="mx-auto flex min-h-16 w-full max-w-5xl items-center gap-3 px-4 py-2 md:px-8">
          <Skeleton className="h-10.5 w-[6.4rem] shrink-0 rounded-lg bg-brand-foreground/20" />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <Skeleton className="h-4 w-40 bg-brand-foreground/20" />
            <Skeleton className="h-3 w-28 bg-brand-foreground/20" />
          </div>
        </div>
      </header>
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-4 px-4 py-6 md:px-8 md:py-10">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-40 w-full rounded-xl" />
      </div>
    </div>
  );
}
