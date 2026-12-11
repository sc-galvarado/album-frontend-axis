import { Link } from '@tanstack/react-router';

import { RaffleActions } from '@/components/rifas/raffle-actions';
import { RaffleStateBadge } from '@/components/rifas/raffle-state';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { formatDate, pluralize } from '@/lib/format';
import type { Rifa, RifaEstado } from '@/types/raffles/raffles.type';

const GRID = 'grid grid-cols-[repeat(auto-fill,minmax(min(20rem,100%),1fr))] gap-4';

export interface RaffleCardHandlers {
  onEdit: (rifa: Rifa) => void;
  onSetState: (rifa: Rifa, estado: RifaEstado) => void;
  onDelete: (rifa: Rifa) => void;
}

function RaffleCard({ rifa, ...handlers }: RaffleCardHandlers & { rifa: Rifa }) {
  return (
    <li className="flex">
      <Card className="w-full gap-3 py-5" data-testid="raffle-card">
        <CardHeader className="px-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <CardTitle className="leading-snug break-words">{rifa.nombre}</CardTitle>
              <p className="mt-1 text-sm text-muted-foreground">{formatDate(rifa.fecha)}</p>
            </div>
            <RaffleStateBadge estado={rifa.estado} />
          </div>
        </CardHeader>
        <CardContent className="flex-1 px-5">
          <p className="text-sm font-medium">
            {pluralize(rifa.premios, 'premio', 'premios')} ·{' '}
            {pluralize(rifa.lugares, 'lugar', 'lugares')}
          </p>
        </CardContent>
        <CardFooter className="items-center justify-between gap-2 px-5">
          <Button asChild className="h-11">
            <Link to="/admin/rifas/$id/bloques" params={{ id: rifa.id }}>
              Abrir
            </Link>
          </Button>
          <RaffleActions
            rifa={rifa}
            onEdit={handlers.onEdit}
            onSetState={handlers.onSetState}
            onDelete={handlers.onDelete}
          />
        </CardFooter>
      </Card>
    </li>
  );
}

export function RaffleList({ rifas, ...handlers }: RaffleCardHandlers & { rifas: Rifa[] }) {
  return (
    <ul className={GRID} aria-label="Rifas">
      {rifas.map((rifa) => (
        <RaffleCard key={rifa.id} rifa={rifa} {...handlers} />
      ))}
    </ul>
  );
}

export function RaffleListSkeleton() {
  return (
    <div className={GRID} role="status" aria-label="Cargando las rifas">
      {[0, 1, 2].map((item) => (
        <Skeleton key={item} className="h-40 w-full" />
      ))}
    </div>
  );
}
