import { Link } from '@tanstack/react-router';
import { ListChecks, MoreVertical, Pencil, Repeat, Trash2 } from 'lucide-react';

import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { RAFFLE_STATE_LABELS, RAFFLE_STATES } from '@/schemas/raffles/raffles.schema';
import type { Rifa, RifaEstado } from '@/types/raffles/raffles.type';

const ITEM = 'min-h-11 text-base md:min-h-8 md:text-sm';

/** Menú ⋮ de una rifa: Editar, Resultados, Cambiar estado y Eliminar. */
export function RaffleActions({
  rifa,
  onEdit,
  onSetState,
  onDelete,
}: {
  rifa: Rifa;
  onEdit: (rifa: Rifa) => void;
  onSetState: (rifa: Rifa, estado: RifaEstado) => void;
  onDelete: (rifa: Rifa) => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="size-11"
          aria-label={`Más acciones de ${rifa.nombre}`}
        >
          <MoreVertical />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-44">
        <DropdownMenuItem className={ITEM} onSelect={() => onEdit(rifa)}>
          <Pencil /> Editar
        </DropdownMenuItem>
        <DropdownMenuItem asChild className={ITEM}>
          <Link to="/admin/rifas/$id/resultados" params={{ id: rifa.id }}>
            <ListChecks /> Resultados
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger className={ITEM}>
            <Repeat /> Cambiar estado
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            {RAFFLE_STATES.map((estado) => (
              <DropdownMenuItem
                key={estado}
                className={ITEM}
                disabled={estado === rifa.estado}
                onSelect={() => onSetState(rifa, estado)}
              >
                {RAFFLE_STATE_LABELS[estado]}
              </DropdownMenuItem>
            ))}
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" className={ITEM} onSelect={() => onDelete(rifa)}>
          <Trash2 /> Eliminar
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
