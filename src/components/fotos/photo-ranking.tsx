import { useQuery } from '@tanstack/react-query';
import { ChevronDown, Trophy } from 'lucide-react';
import { useState } from 'react';

import { Skeleton } from '@/components/ui/skeleton';
import { formatNumber } from '@/lib/format';
import { photoRankingOptions } from '@/queries/photos/photos.queries';
import type { RankingFila } from '@/types/photos/photos.type';

const EMPTY_MESSAGE = 'Todavía nadie subió fotos';

function boletoOf(boleto: number): string {
  return `#${String(boleto).padStart(3, '0')}`;
}

function RankingRow({ fila }: { fila: RankingFila }) {
  const first = fila.posicion === 1;
  return (
    <li
      data-testid="ranking-row"
      className="flex min-h-11 items-center gap-3 rounded-lg border bg-card px-3 py-2 data-[first=true]:border-primary data-[first=true]:bg-primary data-[first=true]:text-brand"
      data-first={first}
    >
      <span
        className="w-6 shrink-0 text-center text-lg font-black"
        aria-label={`Puesto ${fila.posicion}`}
      >
        {fila.posicion}
      </span>
      <span className="min-w-0 flex-1 truncate font-semibold">{fila.participante.nombre}</span>
      <span className={first ? 'text-sm' : 'text-sm text-muted-foreground'}>
        {boletoOf(fila.participante.boleto)}
      </span>
      <span className="text-sm font-bold whitespace-nowrap">
        {formatNumber(fila.visibles)} {fila.visibles === 1 ? 'foto' : 'fotos'}
      </span>
      {fila.ocultas > 0 && (
        <span
          data-testid="ranking-hidden"
          className={
            first ? 'text-xs whitespace-nowrap' : 'text-xs whitespace-nowrap text-muted-foreground'
          }
        >
          +{formatNumber(fila.ocultas)} {fila.ocultas === 1 ? 'oculta' : 'ocultas'}
        </span>
      )}
    </li>
  );
}

/**
 * "Los que más fotos subieron": el top 10 de la moderación. Arriba de la grilla; en el celular es
 * plegable y arranca cerrado. Lo mantiene al día el canal en vivo de la moderación.
 */
export function PhotoRanking({ eventoId }: { eventoId: string }) {
  const [open, setOpen] = useState(false);
  const query = useQuery(photoRankingOptions(eventoId));
  const ranking = query.data?.ranking;

  let body;
  if (ranking === undefined) {
    body = query.isError ? null : (
      <div className="flex flex-col gap-2" role="status" aria-label="Cargando el ranking">
        {Array.from({ length: 3 }, (_, index) => (
          <Skeleton key={index} className="h-11 w-full" />
        ))}
      </div>
    );
  } else if (ranking.length === 0) {
    body = <p className="py-3 text-center text-sm text-muted-foreground">{EMPTY_MESSAGE}</p>;
  } else {
    body = (
      <ol className="grid gap-2 md:grid-cols-2" aria-label="Ranking de fotos">
        {ranking.map((fila) => (
          <RankingRow key={fila.participante.id} fila={fila} />
        ))}
      </ol>
    );
  }

  return (
    <section
      data-testid="photo-ranking"
      aria-labelledby="photo-ranking-title"
      className="flex flex-col gap-3 rounded-xl border bg-card p-3 md:p-4"
    >
      <h2 id="photo-ranking-title" className="text-base font-bold">
        <button
          type="button"
          aria-expanded={open}
          aria-controls="photo-ranking-body"
          onClick={() => setOpen((value) => !value)}
          className="flex min-h-11 w-full items-center gap-2 rounded-md text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 md:pointer-events-none"
        >
          <Trophy className="size-5 text-brand" aria-hidden />
          Los que más fotos subieron
          <ChevronDown
            aria-hidden
            className={`ml-auto size-5 transition-transform md:hidden ${open ? 'rotate-180' : ''}`}
          />
        </button>
      </h2>
      <div
        id="photo-ranking-body"
        data-open={open}
        className="hidden data-[open=true]:block md:block"
      >
        {body}
      </div>
    </section>
  );
}
