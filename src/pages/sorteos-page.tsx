import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { Plus } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { toast } from 'sonner';

import { EventPicker } from '@/components/participantes/event-picker';
import { DeleteRaffleDialog } from '@/components/sorteos/raffle-dialogs';
import { RaffleFormDialog } from '@/components/sorteos/raffle-form-dialog';
import { RaffleList, RaffleListSkeleton } from '@/components/sorteos/raffle-list';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { getApiErrorInfo } from '@/features/axios/helpers/api-error.helper';
import { toastApiError } from '@/features/tanstack-query/query-client';
import { pickDefaultEvent } from '@/lib/event-date';
import { formatDate } from '@/lib/format';
import { readLastEvent, rememberLastEvent } from '@/lib/last-event';
import { useSetRaffleStateMutation } from '@/mutation/raffles/raffles.mutation';
import { eventsListOptions } from '@/queries/events/events.queries';
import { rafflesListOptions } from '@/queries/raffles/raffles.queries';
import { RAFFLE_STATE_LABELS } from '@/schemas/raffles/raffles.schema';
import type { Evento } from '@/types/events/events.type';
import type { Sorteo, SorteoEstado } from '@/types/raffles/raffles.type';

const EVENT_GONE_MESSAGE = 'Ese evento ya no existe.';

function PageHeader({ eyebrow, actions }: { eyebrow?: string; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        {eyebrow && (
          <p className="text-xs font-bold tracking-widest text-muted-foreground uppercase">
            {eyebrow}
          </p>
        )}
        <h1 className="text-2xl font-black tracking-wide uppercase md:text-3xl">Sorteos</h1>
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

function ErrorAlert({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const info = getApiErrorInfo(error);
  return (
    <Alert variant="destructive">
      <AlertTitle>{info.title}</AlertTitle>
      <AlertDescription className="flex flex-col items-start gap-3">
        {info.message}
        <Button variant="outline" size="sm" onClick={onRetry}>
          Reintentar
        </Button>
      </AlertDescription>
    </Alert>
  );
}

/**
 * `/admin/sorteos`: los sorteos de un evento. El evento va en la URL (`?evento=`): sin él se usa el
 * último que se eligió o, si no hay, el próximo más cercano.
 */
export function SorteosPage() {
  const { evento: eventoId } = useSearch({ from: '/admin/_panel/sorteos/' });
  const navigate = useNavigate({ from: '/admin/sorteos/' });
  const eventsQuery = useQuery(eventsListOptions());
  const eventos = eventsQuery.data?.eventos;
  const selected = eventos?.find((item) => item.id === eventoId);
  const notifiedGone = useRef<string | null>(null);

  useEffect(() => {
    if (!eventos || eventsQuery.isFetching || selected) return;
    const remembered = eventos.find((item) => item.id === readLastEvent());
    const fallback = remembered ?? pickDefaultEvent(eventos);
    if (!fallback) return;
    if (eventoId && notifiedGone.current !== eventoId) {
      notifiedGone.current = eventoId;
      toast.warning(EVENT_GONE_MESSAGE);
    }
    void navigate({ search: { evento: fallback.id }, replace: true });
  }, [eventos, eventsQuery.isFetching, selected, eventoId, navigate]);

  if (eventsQuery.isError && !eventos) {
    return (
      <section className="mx-auto flex w-full max-w-6xl flex-col gap-6">
        <PageHeader />
        <ErrorAlert error={eventsQuery.error} onRetry={() => void eventsQuery.refetch()} />
      </section>
    );
  }

  if (!eventos) {
    return (
      <section className="mx-auto flex w-full max-w-6xl flex-col gap-6">
        <PageHeader />
        <Skeleton className="h-11 w-full md:max-w-md" role="status" aria-label="Cargando eventos" />
      </section>
    );
  }

  if (eventos.length === 0) {
    return (
      <section className="mx-auto flex w-full max-w-6xl flex-col gap-6">
        <PageHeader />
        <div className="flex flex-col items-center gap-4 rounded-lg border bg-card px-4 py-10 text-center">
          <p className="text-muted-foreground">
            Todavía no hay eventos. Creá uno en Eventos para armar sus sorteos.
          </p>
          <Button asChild>
            <Link to="/admin/eventos">Ir a Eventos</Link>
          </Button>
        </div>
      </section>
    );
  }

  if (!selected) {
    return (
      <section className="mx-auto flex w-full max-w-6xl flex-col gap-6">
        <PageHeader />
        <RaffleListSkeleton />
      </section>
    );
  }

  return <EventRaffles key={selected.id} evento={selected} eventos={eventos} />;
}

function EventRaffles({ evento, eventos }: { evento: Evento; eventos: Evento[] }) {
  const navigate = useNavigate({ from: '/admin/sorteos/' });
  const query = useQuery(rafflesListOptions(evento.id));
  const setState = useSetRaffleStateMutation();

  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<Sorteo | null>(null);
  const [deleting, setDeleting] = useState<Sorteo | null>(null);

  useEffect(() => rememberLastEvent(evento.id), [evento.id]);

  const changeState = (sorteo: Sorteo, estado: SorteoEstado) =>
    setState.mutate(
      { id: sorteo.id, estado },
      {
        onSuccess: () =>
          toast.success(
            `«${sorteo.nombre}» ahora está ${RAFFLE_STATE_LABELS[estado].toLowerCase()}`,
          ),
        onError: toastApiError,
      },
    );

  const sorteos = query.data;
  let content;
  if (query.isError && !sorteos) {
    content = <ErrorAlert error={query.error} onRetry={() => void query.refetch()} />;
  } else if (!sorteos) {
    content = <RaffleListSkeleton />;
  } else if (sorteos.length === 0) {
    content = (
      <div className="flex flex-col items-center gap-4 rounded-lg border bg-card px-4 py-10 text-center">
        <p className="text-muted-foreground">Este evento todavía no tiene sorteos.</p>
        <Button onClick={() => setCreating(true)}>
          <Plus /> Crear sorteo
        </Button>
      </div>
    );
  } else {
    content = (
      <RaffleList
        sorteos={sorteos}
        onEdit={setEditing}
        onSetState={changeState}
        onDelete={setDeleting}
      />
    );
  }

  return (
    <section className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <EventPicker
        eventos={eventos}
        value={evento.id}
        onChange={(next) => void navigate({ search: { evento: next } })}
      />

      <PageHeader
        eyebrow={`${evento.name} · ${formatDate(evento.eventDate)}`}
        actions={
          <Button onClick={() => setCreating(true)}>
            <Plus /> Nuevo sorteo
          </Button>
        }
      />

      {content}

      <RaffleFormDialog
        open={creating || editing !== null}
        sorteo={editing}
        eventoId={evento.id}
        eventDate={evento.eventDate}
        onClose={() => {
          setCreating(false);
          setEditing(null);
        }}
      />
      <DeleteRaffleDialog sorteo={deleting} onClose={() => setDeleting(null)} />
    </section>
  );
}
