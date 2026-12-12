import { MoreVertical, Pencil, UserMinus } from 'lucide-react';

import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type { ParticipanteEvento } from '@/types/participants/event-participants.type';

export interface ParticipantActionHandlers {
  onEdit: (participante: ParticipanteEvento) => void;
  onRemove: (participante: ParticipanteEvento) => void;
}

const ITEM = 'min-h-11 text-base md:min-h-8 md:text-sm';

/** Menú de acciones de un participante: Editar y Quitar de la lista. */
export function ParticipantActions({
  participante,
  onEdit,
  onRemove,
  isWinner = false,
}: ParticipantActionHandlers & {
  participante: ParticipanteEvento;
  /** Un ganador no se puede quitar de la lista (el backend responde 409). */
  isWinner?: boolean;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={`Acciones de ${participante.persona.name}`}>
          <MoreVertical />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-52">
        <DropdownMenuItem className={ITEM} onSelect={() => onEdit(participante)}>
          <Pencil /> Editar
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          variant="destructive"
          className={ITEM}
          disabled={isWinner}
          onSelect={() => onRemove(participante)}
        >
          <UserMinus /> Quitar de la lista
        </DropdownMenuItem>
        {isWinner && (
          <p className="px-2 pb-1.5 text-xs text-muted-foreground">
            Ganó un premio en este evento.
          </p>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
