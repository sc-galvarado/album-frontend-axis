import { Link, useLocation } from '@tanstack/react-router';

import { isPending, selectItemsOf, useUploadQueueStore } from '@/store/upload-queue.store';

/**
 * Cuando hay subidas pendientes y la persona está en otra página del evento, una franja bajo la
 * cabecera (`Subiendo 2 fotos…` o `Sin señal · 2 fotos esperando`) que lleva a `/subir`. Jade
 * con texto blanco, para que se distinga de la cabecera Cobre.
 */
export function UploadPill({ slug }: { slug: string }) {
  const items = useUploadQueueStore((state) => state.items);
  const pathname = useLocation({ select: (location) => location.pathname });
  const pending = selectItemsOf(items, slug).filter(isPending);
  if (pending.length === 0 || pathname.endsWith('/subir')) return null;

  const offline = pending.some((item) => item.status === 'reintentando');
  const noun = pending.length === 1 ? 'foto' : 'fotos';
  return (
    <Link
      to="/evento/$slug/subir"
      params={{ slug }}
      aria-live="polite"
      className="flex min-h-11 items-center justify-center bg-secondary px-4 text-sm font-bold text-secondary-foreground outline-none hover:bg-secondary/90 focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50"
    >
      {offline
        ? `Sin señal · ${pending.length} ${noun} esperando`
        : `Subiendo ${pending.length} ${noun}…`}
    </Link>
  );
}
