import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { ArrowLeft, ListChecks, Pencil, Play } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';

import { BlocksWorkspace } from '@/components/sorteos/blocks-workspace';
import { RaffleFormDialog } from '@/components/sorteos/raffle-form-dialog';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { getApiErrorInfo, getErrorStatus } from '@/features/axios/helpers/api-error.helper';
import { toastApiError } from '@/features/tanstack-query/query-client';
import { formatNumber, formatShortDate } from '@/lib/format';
import { useSetRaffleStateMutation } from '@/mutation/raffles/raffles.mutation';
import { raffleDetailOptions } from '@/queries/raffles/raffles.queries';
import { RAFFLE_STATE_LABELS, RAFFLE_STATES } from '@/schemas/raffles/raffles.schema';
import type { SorteoDetalle } from '@/types/raffles/raffles.type';

const RAFFLE_GONE_MESSAGE = 'Ese sorteo ya no existe.';

function BackLink({ eventoId }: { eventoId?: string }) {
  return (
    <Link
      to="/admin/sorteos"
      search={eventoId ? { evento: eventoId } : {}}
      className="inline-flex h-11 w-fit items-center gap-2 rounded-full px-1 text-sm font-medium text-brand underline-offset-4 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50"
    >
      <ArrowLeft className="size-4" aria-hidden />
      Sorteos del evento
    </Link>
  );
}

function SummaryTile({
  label,
  id,
  value,
  help,
  warn = false,
}: {
  label: string;
  id: string;
  value: number;
  help?: string;
  warn?: boolean;
}) {
  return (
    <div
      className={`flex flex-col gap-0.5 rounded-lg border px-4 py-3 ${warn ? 'border-primary bg-primary/20' : 'bg-card'}`}
    >
      <span className="text-xs font-bold tracking-widest text-muted-foreground uppercase">
        {label}
      </span>
      <span data-testid={`summary-${id}`} className="text-3xl font-black tabular-nums">
        {formatNumber(value)}
      </span>
      {help && <span className="text-xs text-muted-foreground">{help}</span>}
    </div>
  );
}

/**
 * `/admin/sorteos/$id/bloques`: el sorteo con su inventario de premios (los bloques llegan en la
 * fase 2). Si el sorteo no existe avisa con un toast y vuelve a Sorteos.
 */
export function SorteoBloquesPage({ raffleId }: { raffleId: string }) {
  const navigate = useNavigate();
  const query = useQuery(raffleDetailOptions(raffleId));
  const gone = query.isError && getErrorStatus(query.error) === 404;

  useEffect(() => {
    if (!gone) return;
    toast.warning(RAFFLE_GONE_MESSAGE);
    void navigate({ to: '/admin/sorteos', replace: true });
  }, [gone, navigate]);

  if (query.isError && !gone && !query.data) {
    const info = getApiErrorInfo(query.error);
    return (
      <section className="mx-auto flex w-full max-w-6xl flex-col gap-6">
        <BackLink />
        <Alert variant="destructive">
          <AlertTitle>{info.title}</AlertTitle>
          <AlertDescription className="flex flex-col items-start gap-3">
            {info.message}
            <Button variant="outline" size="sm" onClick={() => void query.refetch()}>
              Reintentar
            </Button>
          </AlertDescription>
        </Alert>
      </section>
    );
  }

  if (!query.data) {
    return (
      <section className="mx-auto flex w-full max-w-6xl flex-col gap-6">
        <BackLink />
        <Skeleton className="h-24 w-full" role="status" aria-label="Cargando el sorteo" />
        <Skeleton className="h-64 w-full" />
      </section>
    );
  }

  return <RaffleDetail detail={query.data} />;
}

function RaffleDetail({ detail }: { detail: SorteoDetalle }) {
  const { sorteo, evento, resumen } = detail;
  const setState = useSetRaffleStateMutation();
  const [editing, setEditing] = useState(false);
  const closed = sorteo.estado === 'cerrado';

  const changeState = (value: string) => {
    const estado = RAFFLE_STATES.find((item) => item === value);
    if (!estado || estado === sorteo.estado) return; // ToggleGroup devuelve '' al soltar el activo.
    setState.mutate({ id: sorteo.id, estado }, { onError: toastApiError });
  };

  return (
    <section className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <BackLink eventoId={evento.id} />

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-bold tracking-widest text-muted-foreground uppercase">
            Sorteo · {formatShortDate(sorteo.fecha)}
          </p>
          <h1 className="text-2xl font-black tracking-wide uppercase md:text-3xl">
            {sorteo.nombre}
          </h1>
          {sorteo.descripcion && (
            <p className="mt-1 max-w-prose text-sm text-muted-foreground">{sorteo.descripcion}</p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="lg" disabled={closed} onClick={() => setEditing(true)}>
            <Pencil /> Editar
          </Button>
          <Button asChild variant="outline" size="lg">
            <Link to="/admin/sorteos/$id/resultados" params={{ id: sorteo.id }}>
              <ListChecks aria-hidden /> Resultados
            </Link>
          </Button>
          <Button asChild size="lg">
            <a href={`/tombola/${sorteo.id}`} target="_blank" rel="noopener">
              <Play aria-hidden /> Abrir tómbola
            </a>
          </Button>
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <span className="text-xs font-bold tracking-widest text-muted-foreground uppercase">
          Estado
        </span>
        <ToggleGroup
          type="single"
          variant="outline"
          value={sorteo.estado}
          onValueChange={changeState}
          disabled={setState.isPending}
          aria-label="Estado del sorteo"
          className="w-full md:w-fit"
        >
          {RAFFLE_STATES.map((estado) => (
            <ToggleGroupItem key={estado} value={estado} className="h-11 flex-1 px-5 md:flex-none">
              {RAFFLE_STATE_LABELS[estado]}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <SummaryTile label="Premios" id="premios" value={resumen.lugares} />
        <SummaryTile label="Bloques" id="bloques" value={resumen.bloques} />
        <SummaryTile label="Bloques sorteados" id="sorteados" value={resumen.sorteados} />
        <SummaryTile
          label="Sin asignar"
          id="sin-asignar"
          value={resumen.sinAsignar}
          warn={resumen.sinAsignar > 0}
        />
        <SummaryTile
          label="Elegibles"
          id="elegibles"
          value={resumen.elegibles}
          help="presentes que no están excluidos"
        />
      </div>

      {closed && (
        <Alert role="status">
          <AlertDescription>
            El sorteo está cerrado. Volvé a abrirlo para cambiar el inventario.
          </AlertDescription>
        </Alert>
      )}

      <BlocksWorkspace detail={detail} readOnly={closed} elegibles={resumen.elegibles} />

      <RaffleFormDialog
        open={editing}
        sorteo={sorteo}
        eventoId={evento.id}
        eventDate={evento.fecha}
        onClose={() => setEditing(false)}
      />
    </section>
  );
}
