import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Images, RotateCw } from 'lucide-react';
import { useEffect } from 'react';

import { LogoUnoBadge } from '@/components/brand/logo-uno';
import { FinalizedChip } from '@/components/evento/finalized-chip';
import { GlassCard } from '@/components/registro/glass-card';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { getApiErrorInfo } from '@/features/axios/helpers/api-error.helper';
import { dateBlockParts, isPastDate, todayIso } from '@/lib/event-date';
import { formatDate } from '@/lib/format';
import { firstName } from '@/lib/identidad';
import { formatTicket } from '@/lib/ticket';
import { cn } from '@/lib/utils';
import { myEventsOptions, participantKeys } from '@/queries/participants/participants.queries';
import { useParticipantStore } from '@/store/participant.store';
import type { EventoParticipante } from '@/types/participants/participants.type';

/**
 * `/` con el teléfono registrado: el listado de los eventos en cuya lista está la persona
 * (`GET /api/participantes/me/eventos`), en una tarjeta de vidrio sobre el mismo fondo que el
 * registro (`SkyLayout`, en la ruta). Sin la animación de entrada del registro: al registrarse, el
 * fondo sigue montado y la tarjeta solo cambia de contenido.
 */
export function InicioPage() {
  const participante = useParticipantStore((state) => state.participante);
  const clear = useParticipantStore((state) => state.clear);
  const queryClient = useQueryClient();
  const eventos = useQuery(myEventsOptions());

  // "¿No sos vos?": borra el registro del teléfono y `/` vuelve a mostrar el formulario.
  const changePerson = () => {
    queryClient.removeQueries({ queryKey: participantKeys.all });
    clear();
  };

  // Un 401 (el token ya no vale) borra el registro: `/` vuelve a mostrar el formulario.
  const errorStatus = eventos.isError ? getApiErrorInfo(eventos.error).status : 0;
  useEffect(() => {
    if (errorStatus === 401) changePerson();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo cuando aparece el 401
  }, [errorStatus]);

  return (
    <GlassCard className="motion-safe:animate-in motion-safe:fade-in">
      <header className="flex flex-col items-center gap-1 text-center">
        <LogoUnoBadge className="mb-4" />
        <p className="text-xs tracking-[0.28em] text-white/85 uppercase">
          Hola, {firstName(participante?.name ?? '')}
        </p>
        <h1 className="text-3xl font-bold">Álbumes</h1>
      </header>

      {eventos.isPending ? (
        <EventListSkeleton />
      ) : eventos.isError ? (
        <div
          role="alert"
          className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-white/40 bg-white/10 px-6 py-8 text-center"
        >
          <p className="max-w-xs text-sm leading-relaxed text-white/90">
            {getApiErrorInfo(eventos.error).message}
          </p>
          <Button
            type="button"
            onClick={() => void eventos.refetch()}
            disabled={eventos.isFetching}
          >
            <RotateCw />
            Reintentar
          </Button>
        </div>
      ) : eventos.data.eventos.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-white/40 bg-white/10 px-6 py-8 text-center">
          <Images aria-hidden="true" className="size-8 text-white/85" />
          <p className="max-w-xs text-sm leading-relaxed text-white/90">
            Todavía no estás en ningún evento. Cuando el organizador te agregue a uno, aparece acá.
          </p>
        </div>
      ) : (
        <EventList eventos={eventos.data.eventos} />
      )}

      <Button
        type="button"
        variant="link"
        size="sm"
        onClick={changePerson}
        className="mx-auto flex font-normal text-white/85 hover:text-white"
      >
        ¿No sos vos? Cambiar de persona
      </Button>
    </GlassCard>
  );
}

/** Una tarjeta por evento (el orden es el de la API: del más reciente al más viejo). */
function EventList({ eventos }: { eventos: EventoParticipante[] }) {
  const today = todayIso();
  return (
    <ul aria-label="Tus eventos" className="flex flex-col gap-3">
      {eventos.map((evento) => (
        <li key={evento.slug}>
          <EventRow evento={evento} today={today} />
        </li>
      ))}
    </ul>
  );
}

function EventRow({ evento, today }: { evento: EventoParticipante; today: string }) {
  const { day, month, year } = dateBlockParts(evento.eventDate, today);
  const isToday = evento.eventDate === today;
  const past = isPastDate(evento.eventDate, today);
  return (
    <Link
      to="/evento/$slug"
      params={{ slug: evento.slug }}
      className="flex min-h-[4.5rem] items-center gap-3 rounded-xl border border-white/25 bg-white/10 p-2.5 pr-4 outline-none transition-colors hover:bg-white/20 focus-visible:ring-[3px] focus-visible:ring-white/60"
    >
      <div
        aria-hidden
        className={cn(
          'flex size-14 shrink-0 flex-col items-center justify-center rounded-[10px] leading-none',
          past ? 'bg-white/20 text-white' : 'bg-primary text-primary-foreground',
        )}
      >
        <span className="text-xl font-black tabular-nums">{day}</span>
        <span className="mt-0.5 text-[10px] font-bold tracking-wider">{month}</span>
        {year && <span className="text-[9px] font-bold tabular-nums">{year}</span>}
      </div>
      <span className="sr-only">{formatDate(evento.eventDate)}</span>
      <div className="flex min-w-0 flex-1 flex-col items-start gap-1">
        <span className="text-sm leading-snug font-bold break-words">{evento.name}</span>
        {evento.finalizadoEn && <FinalizedChip finalizadoEn={evento.finalizadoEn} />}
        {isToday && (
          <span className="rounded-full bg-primary px-2 py-0.5 text-[11px] leading-none font-bold text-primary-foreground">
            Hoy
          </span>
        )}
      </div>
      <span
        aria-label={`Boleto ${formatTicket(evento.boleto)}`}
        className="shrink-0 text-lg font-black tabular-nums"
      >
        {formatTicket(evento.boleto)}
      </span>
    </Link>
  );
}

function EventListSkeleton() {
  return (
    <div role="status" aria-label="Cargando tus eventos" className="flex flex-col gap-3">
      <Skeleton className="h-[4.5rem] w-full rounded-xl bg-white/20" />
      <Skeleton className="h-[4.5rem] w-full rounded-xl bg-white/20" />
    </div>
  );
}

/** Mientras `/` valida el registro guardado (`GET /api/participantes/me`). */
export function InicioSkeleton() {
  return (
    <GlassCard role="status" aria-label="Cargando">
      <div className="flex flex-col items-center gap-2">
        <Skeleton className="mb-4 size-20 rounded-2xl bg-white/20" />
        <Skeleton className="h-3 w-24 bg-white/20" />
        <Skeleton className="h-8 w-40 bg-white/20" />
      </div>
      <Skeleton className="h-36 w-full rounded-xl bg-white/20" />
    </GlassCard>
  );
}
