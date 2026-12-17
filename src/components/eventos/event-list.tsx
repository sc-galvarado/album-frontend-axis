import { Pencil, QrCode } from 'lucide-react';

import { FinalizedChip } from '@/components/evento/finalized-chip';
import { EventActions } from '@/components/eventos/event-actions';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { dateBlockParts, splitEvents, todayIso } from '@/lib/event-date';
import { formatDate } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { Evento } from '@/types/events/events.type';

export interface EventCardHandlers {
  onQr: (evento: Evento) => void;
  onEdit: (evento: Evento) => void;
  onDelete: (evento: Evento) => void;
  onFinalize: (evento: Evento) => void;
  onReopen: (evento: Evento) => void;
}

/** Columnas por ancho disponible (no por el de la ventana: el sidebar se come 256 px). */
const GRID = 'grid grid-cols-[repeat(auto-fill,minmax(min(20rem,100%),1fr))] gap-4';

/** Ruta pública del evento (`/evento/slug`), sin el dominio. */
function publicPath(evento: Evento): string {
  return `/evento/${evento.slug}`;
}

/**
 * Bloque de fecha: el día grande, el mes abreviado y el año si no es el actual. Amarillo con texto
 * azul UNO en los próximos; hielo en los anteriores. Es decorativo: la fecha completa va en `sr-only`.
 */
export function DateBlock({
  eventDate,
  upcoming,
  today,
}: {
  eventDate: string;
  upcoming: boolean;
  today?: string;
}) {
  const { day, month, year } = dateBlockParts(eventDate, today);
  return (
    <>
      <div
        aria-hidden
        className={cn(
          'flex size-16 shrink-0 flex-col items-center justify-center rounded-[10px] leading-none',
          upcoming ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground',
        )}
      >
        <span className="text-2xl font-black tabular-nums">{day}</span>
        <span className="mt-0.5 text-xs font-bold tracking-wider">{month}</span>
        {year && <span className="text-[10px] font-bold tabular-nums">{year}</span>}
      </div>
      <span className="sr-only">{formatDate(eventDate)}</span>
    </>
  );
}

function EventCard({
  evento,
  upcoming,
  onQr,
  onEdit,
  onDelete,
  onFinalize,
  onReopen,
}: EventCardHandlers & { evento: Evento; upcoming: boolean }) {
  return (
    <li className="flex">
      <Card className="w-full gap-3 py-5">
        <CardHeader className="px-5">
          <div className="flex items-start gap-3">
            <DateBlock eventDate={evento.eventDate} upcoming={upcoming} />
            <CardTitle className="min-w-0 flex-1 pt-1 leading-snug break-words">
              {evento.name}
            </CardTitle>
            <Button
              variant="ghost"
              size="icon"
              className="size-11 shrink-0 text-muted-foreground hover:text-foreground"
              aria-label={`Editar ${evento.name}`}
              onClick={() => onEdit(evento)}
            >
              <Pencil className="size-[18px]" />
            </Button>
          </div>
        </CardHeader>
        <CardContent className="flex flex-1 flex-col gap-2 px-5">
          {evento.finalizadoEn && <FinalizedChip finalizadoEn={evento.finalizadoEn} withDate />}
          {evento.description && <p className="line-clamp-3 text-sm">{evento.description}</p>}
          <a
            href={evento.url}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Abrir ${evento.name} en otra pestaña`}
            className="mt-auto w-fit rounded-sm text-sm font-medium break-all text-secondary outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring"
          >
            {publicPath(evento)}
          </a>
        </CardContent>
        <CardFooter className="items-center justify-between gap-2 px-5">
          <Button variant="outline" className="h-11" onClick={() => onQr(evento)}>
            <QrCode /> Ver QR
          </Button>
          <EventActions
            evento={evento}
            onDelete={onDelete}
            onFinalize={onFinalize}
            onReopen={onReopen}
          />
        </CardFooter>
      </Card>
    </li>
  );
}

function EventSection({
  title,
  eventos,
  upcoming,
  ...handlers
}: EventCardHandlers & { title: string; eventos: Evento[]; upcoming: boolean }) {
  if (eventos.length === 0) return null;
  return (
    <section className="flex flex-col gap-3" aria-label={title}>
      <h2 className="text-xs font-bold tracking-widest text-muted-foreground uppercase">
        {title} · {eventos.length}
      </h2>
      <ul className={GRID} aria-label={title}>
        {eventos.map((evento) => (
          <EventCard key={evento.id} evento={evento} upcoming={upcoming} {...handlers} />
        ))}
      </ul>
    </section>
  );
}

/** Próximos (del más cercano) y Anteriores (del más reciente), cada uno en su grilla por ancho disponible (hasta 3 columnas). */
export function EventList({ eventos, ...handlers }: EventCardHandlers & { eventos: Evento[] }) {
  const { proximos, anteriores } = splitEvents(eventos, todayIso());
  return (
    <div className="flex flex-col gap-8">
      <EventSection title="Próximos" eventos={proximos} upcoming {...handlers} />
      <EventSection title="Anteriores" eventos={anteriores} upcoming={false} {...handlers} />
    </div>
  );
}

/** Carga inicial: tres tarjetas fantasma en la misma cuadrícula. */
export function EventListSkeleton() {
  return (
    <div className={GRID} role="status" aria-label="Cargando eventos">
      {Array.from({ length: 3 }, (_, index) => (
        <Skeleton key={index} className="h-52 w-full rounded-xl" />
      ))}
    </div>
  );
}
