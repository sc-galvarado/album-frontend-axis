import { Link } from '@tanstack/react-router';

import { RaffleActions } from '@/components/sorteos/raffle-actions';
import { RaffleStateBadge } from '@/components/sorteos/raffle-state';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { formatDate, pluralize } from '@/lib/format';
import type { Sorteo, SorteoEstado } from '@/types/raffles/raffles.type';

const GRID = 'grid grid-cols-[repeat(auto-fill,minmax(min(20rem,100%),1fr))] gap-4';

export interface RaffleCardHandlers {
  onEdit: (sorteo: Sorteo) => void;
  onSetState: (sorteo: Sorteo, estado: SorteoEstado) => void;
  onDelete: (sorteo: Sorteo) => void;
}

function RaffleCard({ sorteo, ...handlers }: RaffleCardHandlers & { sorteo: Sorteo }) {
  return (
    <li className="flex">
      <Card className="w-full gap-3 py-5" data-testid="raffle-card">
        <CardHeader className="px-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <CardTitle className="leading-snug break-words">{sorteo.nombre}</CardTitle>
              <p className="mt-1 text-sm text-muted-foreground">{formatDate(sorteo.fecha)}</p>
            </div>
            <RaffleStateBadge estado={sorteo.estado} />
          </div>
        </CardHeader>
        <CardContent className="flex-1 px-5">
          <p className="text-sm font-medium">
            {pluralize(sorteo.premios, 'premio', 'premios')} ·{' '}
            {pluralize(sorteo.lugares, 'lugar', 'lugares')}
          </p>
        </CardContent>
        <CardFooter className="items-center justify-between gap-2 px-5">
          <Button asChild className="h-11">
            <Link to="/admin/sorteos/$id/bloques" params={{ id: sorteo.id }}>
              Abrir
            </Link>
          </Button>
          <RaffleActions
            sorteo={sorteo}
            onEdit={handlers.onEdit}
            onSetState={handlers.onSetState}
            onDelete={handlers.onDelete}
          />
        </CardFooter>
      </Card>
    </li>
  );
}

export function RaffleList({ sorteos, ...handlers }: RaffleCardHandlers & { sorteos: Sorteo[] }) {
  return (
    <ul className={GRID} aria-label="Sorteos">
      {sorteos.map((sorteo) => (
        <RaffleCard key={sorteo.id} sorteo={sorteo} {...handlers} />
      ))}
    </ul>
  );
}

export function RaffleListSkeleton() {
  return (
    <div className={GRID} role="status" aria-label="Cargando los sorteos">
      {[0, 1, 2].map((item) => (
        <Skeleton key={item} className="h-40 w-full" />
      ))}
    </div>
  );
}
