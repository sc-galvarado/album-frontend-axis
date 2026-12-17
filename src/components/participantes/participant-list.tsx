import { AttendanceCell } from '@/components/participantes/attendance-cell';
import {
  ParticipantActions,
  type ParticipantActionHandlers,
} from '@/components/participantes/participant-actions';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useIsMobile } from '@/hooks/use-mobile';
import { formatIdentidad } from '@/lib/identidad';
import { cn } from '@/lib/utils';
import type { ParticipanteEvento } from '@/types/participants/event-participants.type';

interface ParticipantListProps extends ParticipantActionHandlers {
  participantes: ParticipanteEvento[];
  onMark: (participante: ParticipanteEvento, presente: boolean) => void;
  /** Mientras llega la página nueva se sigue viendo la anterior, atenuada. */
  isFetching: boolean;
}

/** Tabla en escritorio; en móvil, una tarjeta por participante (la pantalla de la puerta). */
export function ParticipantList({
  participantes,
  isFetching,
  onMark,
  ...handlers
}: ParticipantListProps) {
  const isMobile = useIsMobile();

  if (isMobile) {
    return (
      <ul
        className={cn('flex flex-col gap-3', isFetching && 'opacity-60')}
        aria-label="Participantes"
      >
        {participantes.map((participante) => (
          <li key={participante.id} className="flex flex-col gap-3 rounded-lg border bg-card p-4">
            <div className="flex items-start gap-3">
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <p className="font-medium break-words">{participante.persona.name}</p>
                <p className="text-sm tracking-wider text-muted-foreground tabular-nums">
                  {formatIdentidad(participante.persona.identidad)}
                </p>
              </div>
              <ParticipantActions participante={participante} {...handlers} />
            </div>
            <AttendanceCell participante={participante} onMark={onMark} block />
          </li>
        ))}
      </ul>
    );
  }

  return (
    <div className={cn('rounded-lg border bg-card', isFetching && 'opacity-60')}>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="px-4">Nombre</TableHead>
            <TableHead>Identidad</TableHead>
            <TableHead>Asistencia</TableHead>
            <TableHead className="w-14">
              <span className="sr-only">Acciones</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {participantes.map((participante) => (
            <TableRow key={participante.id}>
              <TableCell className="px-4 py-3 font-medium">{participante.persona.name}</TableCell>
              <TableCell className="tracking-wider tabular-nums">
                {formatIdentidad(participante.persona.identidad)}
              </TableCell>
              <TableCell>
                <AttendanceCell participante={participante} onMark={onMark} />
              </TableCell>
              <TableCell className="py-1">
                <ParticipantActions participante={participante} {...handlers} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

/** Carga inicial de la lista. */
export function ParticipantListSkeleton() {
  return (
    <div className="flex flex-col gap-3" role="status" aria-label="Cargando participantes">
      {Array.from({ length: 6 }, (_, index) => (
        <Skeleton key={index} className="h-16 w-full" />
      ))}
    </div>
  );
}
