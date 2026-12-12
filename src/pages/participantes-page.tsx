import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { Plus, Search } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { toast } from 'sonner';

import { AttendanceSummary } from '@/components/participantes/attendance-summary';
import { EventPicker } from '@/components/participantes/event-picker';
import { ImportButton, ImportDialog } from '@/components/participantes/import-dialog';
import {
  AddParticipantDialog,
  EditParticipantDialog,
  ExcludeParticipantDialog,
  RemoveParticipantDialog,
} from '@/components/participantes/participant-dialogs';
import {
  ParticipantList,
  ParticipantListSkeleton,
} from '@/components/participantes/participant-list';
import { WinnersList } from '@/components/participantes/winners-list';
import { ParticipantPagination } from '@/components/participantes/participant-pagination';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { getApiErrorInfo } from '@/features/axios/helpers/api-error.helper';
import { toastApiError } from '@/features/tanstack-query/query-client';
import { pickDefaultEvent } from '@/lib/event-date';
import { formatDate } from '@/lib/format';
import { useParticipantImportTracker } from '@/mutation/participants/participant-import';
import {
  useAttendanceMutation,
  useSetExclusionMutation,
} from '@/mutation/participants/participants.mutation';
import { eventsListOptions } from '@/queries/events/events.queries';
import { participantsListOptions } from '@/queries/participants/participants.queries';
import { eventWinnersOptions } from '@/queries/raffles/raffles.queries';
import { PARTICIPANT_VIEWS } from '@/schemas/participants/event-participants.schema';
import type { Evento } from '@/types/events/events.type';
import type {
  ParticipanteEvento,
  ParticipantesFilter,
  ParticipantesView,
} from '@/types/participants/event-participants.type';
import type { GanadorEvento } from '@/types/raffles/raffles.type';

const SEARCH_DEBOUNCE_MS = 300;

const FILTER_LABELS: Record<ParticipantesView, string> = {
  todos: 'Todos',
  invitados: 'Invitados',
  presentes: 'Presentes',
  excluidos: 'Excluidos',
  ganadores: 'Ganadores',
};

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
        <h1 className="text-2xl font-black tracking-wide uppercase md:text-3xl">Participantes</h1>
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
 * `/admin/participantes`: la lista de asistencia de un evento. Elige el evento (en la URL, con el
 * próximo más cercano por defecto) y muestra su resumen, la búsqueda, los filtros y la lista.
 */
export function ParticipantesPage() {
  const { evento: eventoId } = useSearch({ from: '/admin/_panel/participantes' });
  const navigate = useNavigate({ from: '/admin/participantes' });
  const eventsQuery = useQuery(eventsListOptions());
  const eventos = eventsQuery.data?.eventos;
  const selected = eventos?.find((item) => item.id === eventoId);
  const notifiedGone = useRef<string | null>(null);

  // El diálogo de importar se puede cerrar y cambiar de evento: el avance lo sigue la pantalla.
  useParticipantImportTracker();

  // Sin `evento` (o con uno que no existe): el próximo más cercano, reemplazando la URL.
  useEffect(() => {
    if (!eventos || eventsQuery.isFetching || selected) return;
    const fallback = pickDefaultEvent(eventos);
    if (!fallback) return;
    if (eventoId && notifiedGone.current !== eventoId) {
      notifiedGone.current = eventoId;
      toast.warning(EVENT_GONE_MESSAGE);
    }
    void navigate({
      search: { evento: fallback.id, buscar: undefined, estado: undefined, pagina: undefined },
      replace: true,
    });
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
            Todavía no hay eventos. Creá uno en Eventos para armar su lista.
          </p>
          <Button asChild>
            <Link to="/admin/eventos">Ir a Eventos</Link>
          </Button>
        </div>
      </section>
    );
  }

  if (!selected) {
    // Mientras la URL se corrige al evento por defecto.
    return (
      <section className="mx-auto flex w-full max-w-6xl flex-col gap-6">
        <PageHeader />
        <ParticipantListSkeleton />
      </section>
    );
  }

  return <EventAttendance key={selected.id} evento={selected} eventos={eventos} />;
}

function EventAttendance({ evento, eventos }: { evento: Evento; eventos: Evento[] }) {
  const {
    buscar = '',
    estado = 'todos',
    pagina = 1,
  } = useSearch({ from: '/admin/_panel/participantes' });
  const navigate = useNavigate({ from: '/admin/participantes' });

  // Ganadores no es un filtro del listado: se arma con los ganadores del evento (de todas sus
  // sorteos). El listado sigue pidiéndose (sin filtro) para el resumen.
  const showingWinners = estado === 'ganadores';
  const listFilter: ParticipantesFilter = estado === 'ganadores' ? 'todos' : estado;
  const query = useQuery(
    participantsListOptions(evento.id, {
      buscar: showingWinners ? undefined : buscar || undefined,
      estado: listFilter,
      pagina: showingWinners ? 1 : pagina,
    }),
  );
  const winnersQuery = useQuery(eventWinnersOptions(evento.id));
  const winners = useMemo(
    () =>
      new Map<string, GanadorEvento>(
        (winnersQuery.data?.ganadores ?? []).map((ganador) => [
          ganador.eventParticipantId,
          ganador,
        ]),
      ),
    [winnersQuery.data],
  );
  const { markAttendance } = useAttendanceMutation(evento.id);
  const setExclusion = useSetExclusionMutation(evento.id);

  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<ParticipanteEvento | null>(null);
  const [excluding, setExcluding] = useState<ParticipanteEvento | null>(null);
  const [removing, setRemoving] = useState<ParticipanteEvento | null>(null);
  const [importOpen, setImportOpen] = useState(false);

  // Búsqueda con debounce de 300 ms: actualiza la URL y vuelve a la página 1.
  const [searchText, setSearchText] = useState(buscar);
  const [syncedBuscar, setSyncedBuscar] = useState(buscar);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(searchTimer.current), []);

  // Si la URL cambia por fuera (atrás, adelante), el campo la sigue.
  if (buscar !== syncedBuscar) {
    setSyncedBuscar(buscar);
    setSearchText(buscar);
  }

  const handleSearchChange = (value: string) => {
    setSearchText(value);
    clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => {
      const text = value.trim();
      setSyncedBuscar(text);
      void navigate({
        search: (previous) => ({ ...previous, buscar: text || undefined, pagina: undefined }),
        replace: true,
      });
    }, SEARCH_DEBOUNCE_MS);
  };

  const goToPage = (next: number) =>
    void navigate({ search: (previous) => ({ ...previous, pagina: next > 1 ? next : undefined }) });

  const changeFilter = (value: string) => {
    const next = PARTICIPANT_VIEWS.find((filter) => filter === value);
    if (!next) return; // ToggleGroup devuelve '' al soltar el activo: se ignora.
    void navigate({
      search: (previous) => ({
        ...previous,
        estado: next === 'todos' ? undefined : next,
        pagina: undefined,
      }),
    });
  };

  // Cambiar de evento reinicia la búsqueda, el filtro y la página.
  const changeEvent = (nextId: string) => {
    clearTimeout(searchTimer.current);
    void navigate({
      search: { evento: nextId, buscar: undefined, estado: undefined, pagina: undefined },
    });
  };

  // Un solo cambio de exclusión a la vez por participante: su switch queda deshabilitado mientras espera.
  const [pendingId, setPendingId] = useState<string | null>(null);

  const handleToggle = (participante: ParticipanteEvento, participa: boolean) => {
    if (!participa) {
      setExcluding(participante); // Pide el motivo; si cancela, el switch sigue encendido.
      return;
    }
    setPendingId(participante.id);
    setExclusion.mutate(
      { id: participante.id, body: { excluido: false } },
      { onError: toastApiError, onSettled: () => setPendingId(null) },
    );
  };

  const data = query.data;
  const participantes = data?.participantes ?? [];
  const hasFilter = buscar.trim() !== '' || estado !== 'todos';

  const visibleWinners = useMemo(() => {
    const text = buscar.trim().toLowerCase();
    const all = winnersQuery.data?.ganadores ?? [];
    if (!text) return all;
    return all.filter(
      (ganador) =>
        ganador.nombre.toLowerCase().includes(text) ||
        String(ganador.boleto).includes(text.replace('#', '')),
    );
  }, [winnersQuery.data, buscar]);

  let content;
  if (showingWinners) {
    if (winnersQuery.isError && !winnersQuery.data) {
      content = (
        <ErrorAlert error={winnersQuery.error} onRetry={() => void winnersQuery.refetch()} />
      );
    } else if (!winnersQuery.data) {
      content = <ParticipantListSkeleton />;
    } else if (visibleWinners.length === 0) {
      content = (
        <p className="rounded-lg border bg-card px-4 py-10 text-center text-muted-foreground">
          {buscar.trim() !== ''
            ? 'Nadie coincide con la búsqueda.'
            : 'Todavía no hay ganadores en este evento.'}
        </p>
      );
    } else {
      content = <WinnersList ganadores={visibleWinners} />;
    }
  } else if (query.isError && !data) {
    content = <ErrorAlert error={query.error} onRetry={() => void query.refetch()} />;
  } else if (!data) {
    content = <ParticipantListSkeleton />;
  } else if (participantes.length === 0) {
    content = (
      <p className="rounded-lg border bg-card px-4 py-10 text-center text-muted-foreground">
        {hasFilter
          ? 'Nadie coincide con la búsqueda.'
          : 'Todavía nadie en la lista. Agregá participantes o importá una lista.'}
      </p>
    );
  } else {
    content = (
      <ParticipantList
        participantes={participantes}
        isFetching={query.isFetching}
        onMark={(participante, presente) => markAttendance(participante.id, presente)}
        onToggle={handleToggle}
        pendingId={pendingId}
        winners={winners}
        onEdit={setEditing}
        onRemove={setRemoving}
      />
    );
  }

  return (
    <section className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <EventPicker eventos={eventos} value={evento.id} onChange={changeEvent} />

      <PageHeader
        eyebrow={`${evento.name} · ${formatDate(evento.eventDate)}`}
        actions={
          <>
            <Button onClick={() => setAdding(true)}>
              <Plus /> Agregar participante
            </Button>
            <ImportButton onClick={() => setImportOpen(true)} />
          </>
        }
      />

      <AttendanceSummary resumen={data?.resumen} ganadores={winnersQuery.data?.total} />

      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <ToggleGroup
          type="single"
          variant="outline"
          value={estado}
          onValueChange={changeFilter}
          aria-label="Filtrar por estado"
          className="w-full md:w-auto"
        >
          {PARTICIPANT_VIEWS.map((filter) => (
            <ToggleGroupItem
              key={filter}
              value={filter}
              className="h-11 flex-1 data-[state=on]:bg-brand data-[state=on]:text-brand-foreground data-[state=on]:hover:bg-brand data-[state=on]:hover:text-brand-foreground md:flex-none"
            >
              {FILTER_LABELS[filter]}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <div className="relative md:w-96">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            type="search"
            value={searchText}
            onChange={(event) => handleSearchChange(event.target.value)}
            placeholder="Buscar por nombre, identidad o boleto"
            aria-label="Buscar por nombre, identidad o boleto"
            maxLength={100}
            className="h-11 pl-9"
          />
        </div>
      </div>

      {content}

      {!showingWinners && data && participantes.length > 0 && (
        <ParticipantPagination
          paginacion={data.paginacion}
          onPageChange={goToPage}
          disabled={query.isFetching}
        />
      )}

      <AddParticipantDialog eventoId={evento.id} open={adding} onClose={() => setAdding(false)} />
      <EditParticipantDialog
        eventoId={evento.id}
        participante={editing}
        onClose={() => setEditing(null)}
      />
      <ExcludeParticipantDialog
        eventoId={evento.id}
        participante={excluding}
        onClose={() => setExcluding(null)}
      />
      <RemoveParticipantDialog
        eventoId={evento.id}
        participante={removing}
        onClose={() => setRemoving(null)}
      />
      <ImportDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        evento={evento}
        eventos={eventos}
      />
    </section>
  );
}
