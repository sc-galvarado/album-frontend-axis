import { cn } from '@/lib/utils';
import { RAFFLE_STATE_LABELS } from '@/schemas/raffles/raffles.schema';
import type { SorteoEstado } from '@/types/raffles/raffles.type';

/** Marca de estado: `Borrador` neutra, `Abierto` en azul UNO y `Cerrado` atenuado. */
export function RaffleStateBadge({
  estado,
  className,
}: {
  estado: SorteoEstado;
  className?: string;
}) {
  return (
    <span
      data-testid="raffle-state"
      data-state={estado}
      className={cn(
        'inline-flex w-fit items-center rounded-full border px-2.5 py-0.5 text-xs font-bold',
        estado === 'borrador' && 'border-border bg-muted text-foreground',
        estado === 'abierto' && 'border-transparent bg-brand text-brand-foreground',
        estado === 'cerrado' && 'border-border bg-transparent text-muted-foreground opacity-80',
        className,
      )}
    >
      {RAFFLE_STATE_LABELS[estado]}
    </span>
  );
}
