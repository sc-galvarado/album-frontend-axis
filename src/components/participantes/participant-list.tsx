import { AttendanceCell } from '@/components/participantes/attendance-cell';
import {
  ParticipantActions,
  type ParticipantActionHandlers,
} from '@/components/participantes/participant-actions';
import { WinnerMark } from '@/components/participantes/winner-mark';
import { ParticipationSwitch } from '@/components/participantes/participation-switch';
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
import { formatTicket } from '@/lib/ticket';
import { cn } from '@/lib/utils';
import type { ParticipanteEvento } from '@/types/participants/event-participants.type';
import type { GanadorEvento } from '@/types/raffles/raffles.type';

interface ParticipantListProps extends ParticipantActionHandlers {
  participantes: ParticipanteEvento[];
  onMark: (participante: ParticipanteEvento, presente: boolean) => void;
  onToggle: (participante: ParticipanteEvento, participa: boolean) => void;
  /** Participante con un cambio de exclusión en curso. */
  pendingId: string | null;
  /** Los ganadores del evento por id de participante (marca `Ganó` y "Quitar" deshabilitado). */
  winners: Map<string, GanadorEvento>;
  /** Mientras llega la página nueva se sigue viendo la anterior, atenuada. */
  isFetching: boolean;
}

/** Tabla en escritorio; en móvil, una tarjeta por participante (la pantalla de la puerta). */
export function ParticipantList({
  participantes,
  isFetching,
  onMark,
  onToggle,
  pendingId,
  winners,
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
          <li
            key={participante.id}
            className={cn(
              'flex flex-col gap-3 rounded-lg border bg-card p-4',
              participante.excluido && 'bg-muted/50',
            )}
          >
            <div className="flex items-start gap-3">
              <p className="min-w-16 text-3xl leading-none font-black text-brand tabular-nums">
                {formatTicket(participante.boleto)}
              </p>
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <p className="font-medium break-words">{participante.persona.name}</p>
                {winners.get(participante.id) && (
                  <WinnerMark ganador={winners.get(participante.id) as GanadorEvento} />
                )}
                <p className="text-sm tracking-wider text-muted-foreground tabular-nums">
                  {participante.persona.identidad}
                </p>
              </div>
              <ParticipantActions
                participante={participante}
                isWinner={winners.has(participante.id)}
                {...handlers}
              />
            </div>
            <AttendanceCell participante={participante} onMark={onMark} block />
            <ParticipationSwitch
              participante={participante}
              onToggle={onToggle}
              pendingId={pendingId}
            />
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
            <TableHead className="w-24 px-4">Boleto</TableHead>
            <TableHead>Nombre</TableHead>
            <TableHead>Identidad</TableHead>
            <TableHead>Asistencia</TableHead>
            <TableHead>Sorteo</TableHead>
            <TableHead className="w-14">
              <span className="sr-only">Acciones</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {participantes.map((participante) => (
            <TableRow key={participante.id} className={cn(participante.excluido && 'bg-muted/40')}>
              <TableCell className="px-4 py-3 text-lg font-black text-brand tabular-nums">
                {formatTicket(participante.boleto)}
              </TableCell>
              <TableCell className="font-medium">
                <div className="flex flex-col items-start gap-1">
                  {participante.persona.name}
                  {winners.get(participante.id) && (
                    <WinnerMark ganador={winners.get(participante.id) as GanadorEvento} />
                  )}
                </div>
              </TableCell>
              <TableCell className="tracking-wider tabular-nums">
                {participante.persona.identidad}
              </TableCell>
              <TableCell>
                <AttendanceCell participante={participante} onMark={onMark} />
              </TableCell>
              <TableCell>
                <ParticipationSwitch
                  participante={participante}
                  onToggle={onToggle}
                  pendingId={pendingId}
                />
              </TableCell>
              <TableCell className="py-1">
                <ParticipantActions
                  participante={participante}
                  isWinner={winners.has(participante.id)}
                  {...handlers}
                />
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
