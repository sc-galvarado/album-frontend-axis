import { Gift } from 'lucide-react';

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useIsMobile } from '@/hooks/use-mobile';
import { formatTime } from '@/lib/format';
import { formatTicket } from '@/lib/ticket';
import type { BloqueResultado, GanadorResultado } from '@/types/raffles/raffles.type';

function PrizeCell({ premio }: { premio: GanadorResultado['premio'] }) {
  return (
    <span className="inline-flex items-center gap-2">
      {premio.fotoUrl ? (
        <img src={premio.fotoUrl} alt="" className="size-8 rounded-md object-cover" />
      ) : (
        <span className="grid size-8 place-items-center rounded-md bg-muted text-brand" aria-hidden>
          <Gift className="size-4" />
        </span>
      )}
      {premio.nombre}
    </span>
  );
}

/** Los ganadores de un bloque: tabla en escritorio; en el celular, una tarjeta por ganador. */
function WinnersTable({ ganadores }: { ganadores: GanadorResultado[] }) {
  const isMobile = useIsMobile();

  if (isMobile) {
    return (
      <ul className="flex flex-col gap-2" aria-label="Ganadores">
        {ganadores.map((ganador) => (
          <li
            key={ganador.orden}
            data-testid="result-winner"
            className="flex items-start gap-3 rounded-lg border p-3"
          >
            <span className="min-w-14 text-xl leading-none font-black text-brand tabular-nums">
              {formatTicket(ganador.boleto)}
            </span>
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <p className="font-medium break-words">{ganador.nombre}</p>
              <p className="text-sm tracking-wider text-muted-foreground tabular-nums">
                {ganador.identidad}
              </p>
              <PrizeCell premio={ganador.premio} />
            </div>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="w-24">Boleto</TableHead>
          <TableHead>Nombre</TableHead>
          <TableHead>Identidad</TableHead>
          <TableHead>Premio</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {ganadores.map((ganador) => (
          <TableRow key={ganador.orden} data-testid="result-winner">
            <TableCell className="text-lg font-black text-brand tabular-nums">
              {formatTicket(ganador.boleto)}
            </TableCell>
            <TableCell className="font-medium">{ganador.nombre}</TableCell>
            <TableCell className="tracking-wider tabular-nums">{ganador.identidad}</TableCell>
            <TableCell>
              <PrizeCell premio={ganador.premio} />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

/**
 * Una tarjeta por bloque con ganadores: `Bloque N · <hora>` y sus ganadores. Un bloque 1 a 1 a
 * medias dice `En curso · 2 de 5` en lugar de la hora.
 */
export function ResultBlockCard({ bloque }: { bloque: BloqueResultado }) {
  return (
    <Card data-testid="result-block" className="gap-3 py-5">
      <CardHeader className="px-5">
        <CardTitle className="text-lg">
          Bloque {bloque.numero} ·{' '}
          {bloque.completo && bloque.sorteadoEn ? (
            formatTime(bloque.sorteadoEn)
          ) : (
            <span data-testid="result-in-progress">
              En curso · {bloque.ganadores.length} de {bloque.total}
            </span>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent className="px-5">
        <WinnersTable ganadores={bloque.ganadores} />
      </CardContent>
    </Card>
  );
}
