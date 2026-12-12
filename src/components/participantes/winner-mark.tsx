import { Trophy } from 'lucide-react';

import { formatDateTime } from '@/lib/format';
import { winnerDetail } from '@/lib/raffle-results';
import type { GanadorEvento } from '@/types/raffles/raffles.type';

/** La marca `Ganó · <premio>` de un ganador, con el sorteo y el bloque en el tooltip y debajo. */
export function WinnerMark({ ganador }: { ganador: GanadorEvento }) {
  const detail = winnerDetail(ganador);
  return (
    <span
      data-testid="winner-mark"
      title={`${detail} · ${formatDateTime(ganador.sorteadoEn)}`}
      className="inline-flex w-fit max-w-full items-center gap-1.5 rounded-full border border-primary bg-primary/20 px-2.5 py-0.5 text-sm font-bold text-primary-foreground"
    >
      <Trophy className="size-3.5 shrink-0" aria-hidden />
      <span className="truncate">Ganó · {ganador.premio.nombre}</span>
    </span>
  );
}
