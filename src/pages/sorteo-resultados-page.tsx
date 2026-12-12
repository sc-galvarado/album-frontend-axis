import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { ArrowLeft, Download } from 'lucide-react';
import { useEffect } from 'react';
import { toast } from 'sonner';

import { ResultBlockCard } from '@/components/sorteos/results-blocks';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { getApiErrorInfo, getErrorStatus } from '@/features/axios/helpers/api-error.helper';
import { formatNumber, formatShortDate } from '@/lib/format';
import { resultsCsvUrl } from '@/lib/raffle-results';
import { raffleResultsOptions } from '@/queries/raffles/raffles.queries';
import type { ResultadosSorteo } from '@/types/raffles/raffles.type';

const RAFFLE_GONE_MESSAGE = 'Ese sorteo ya no existe.';

function BackLink({ raffleId }: { raffleId: string }) {
  return (
    <Link
      to="/admin/sorteos/$id/bloques"
      params={{ id: raffleId }}
      className="inline-flex h-11 w-fit items-center gap-2 rounded-full px-1 text-sm font-medium text-brand underline-offset-4 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50"
    >
      <ArrowLeft className="size-4" aria-hidden />
      Volver al sorteo
    </Link>
  );
}

function Total({ label, id, value }: { label: string; id: string; value: number }) {
  return (
    <div className="flex flex-col gap-0.5 rounded-lg border bg-card px-4 py-3">
      <span className="text-xs font-bold tracking-widest text-muted-foreground uppercase">
        {label}
      </span>
      <span data-testid={`total-${id}`} className="text-3xl font-black tabular-nums">
        {formatNumber(value)}
      </span>
    </div>
  );
}

/**
 * `/admin/sorteos/$id/resultados`: los ganadores del sorteo por bloque (con la identidad, que sirve
 * para entregar el premio), lo que queda sin sortear y el CSV. Si el sorteo no existe avisa y vuelve.
 */
export function SorteoResultadosPage({ raffleId }: { raffleId: string }) {
  const navigate = useNavigate();
  const query = useQuery(raffleResultsOptions(raffleId));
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
        <BackLink raffleId={raffleId} />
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
        <BackLink raffleId={raffleId} />
        <Skeleton className="h-24 w-full" role="status" aria-label="Cargando los resultados" />
        <Skeleton className="h-64 w-full" />
      </section>
    );
  }

  return <Results data={query.data} />;
}

function Results({ data }: { data: ResultadosSorteo }) {
  const { sorteo, totales, bloques, sinSortear } = data;

  return (
    <section className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <BackLink raffleId={sorteo.id} />

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-bold tracking-widest text-muted-foreground uppercase">
            Resultados · {formatShortDate(sorteo.fecha)}
          </p>
          <h1 className="text-2xl font-black tracking-wide uppercase md:text-3xl">
            {sorteo.nombre}
          </h1>
        </div>
        <Button asChild size="lg">
          <a href={resultsCsvUrl(sorteo.id)} download>
            <Download aria-hidden /> Descargar CSV
          </a>
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Total label="Premios" id="premios" value={totales.premios} />
        <Total label="Sorteados" id="sorteados" value={totales.sorteados} />
        <Total label="Sin sortear" id="sin-sortear" value={totales.sinSortear} />
        <Total label="Ganadores" id="ganadores" value={totales.ganadores} />
      </div>

      {bloques.length === 0 ? (
        <p className="rounded-lg border bg-card px-4 py-10 text-center text-muted-foreground">
          Todavía no se sorteó ningún bloque.
        </p>
      ) : (
        <div className="flex flex-col gap-4">
          {bloques.map((bloque) => (
            <ResultBlockCard key={bloque.id} bloque={bloque} />
          ))}
        </div>
      )}

      <Card data-testid="unraffled" className="gap-3 py-5">
        <CardHeader className="px-5">
          <CardTitle className="text-lg">Sin sortear</CardTitle>
        </CardHeader>
        <CardContent className="px-5">
          {sinSortear.length === 0 ? (
            <p className="text-muted-foreground">Se sortearon todos los premios.</p>
          ) : (
            <ul className="flex flex-wrap gap-2" aria-label="Premios sin sortear">
              {sinSortear.map((premio) => (
                <li
                  key={premio.premioId}
                  className="rounded-full bg-muted px-3 py-1.5 text-sm text-accent-foreground"
                >
                  {premio.nombre} ×{premio.cantidad}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
