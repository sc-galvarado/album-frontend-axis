import { WinnerMark } from '@/components/participantes/winner-mark';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useIsMobile } from '@/hooks/use-mobile';
import { formatDateTime } from '@/lib/format';
import { winnerDetail } from '@/lib/raffle-results';
import { formatTicket } from '@/lib/ticket';
import type { GanadorEvento } from '@/types/raffles/raffles.type';

/** El filtro **Ganadores**: los ganadores del evento con su premio, el sorteo y el bloque. */
export function WinnersList({ ganadores }: { ganadores: GanadorEvento[] }) {
  const isMobile = useIsMobile();

  if (isMobile) {
    return (
      <ul className="flex flex-col gap-3" aria-label="Ganadores del evento">
        {ganadores.map((ganador) => (
          <li
            key={ganador.eventParticipantId}
            data-testid="event-winner"
            className="flex items-start gap-3 rounded-lg border bg-card p-4"
          >
            <p className="min-w-16 text-3xl leading-none font-black text-brand tabular-nums">
              {formatTicket(ganador.boleto)}
            </p>
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              <p className="font-medium break-words">{ganador.nombre}</p>
              <WinnerMark ganador={ganador} />
              <p className="text-sm text-muted-foreground">{winnerDetail(ganador)}</p>
            </div>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <div className="rounded-lg border bg-card">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-24 px-4">Boleto</TableHead>
            <TableHead>Nombre</TableHead>
            <TableHead>Premio</TableHead>
            <TableHead>Sorteo</TableHead>
            <TableHead>Sorteado</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {ganadores.map((ganador) => (
            <TableRow key={ganador.eventParticipantId} data-testid="event-winner">
              <TableCell className="px-4 py-3 text-lg font-black text-brand tabular-nums">
                {formatTicket(ganador.boleto)}
              </TableCell>
              <TableCell className="font-medium">{ganador.nombre}</TableCell>
              <TableCell>
                <WinnerMark ganador={ganador} />
              </TableCell>
              <TableCell>{winnerDetail(ganador)}</TableCell>
              <TableCell className="text-muted-foreground">
                {formatDateTime(ganador.sorteadoEn)}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
