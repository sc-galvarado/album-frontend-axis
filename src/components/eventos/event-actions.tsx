import { Link } from '@tanstack/react-router';
import { Gift, Images, Link2, MoreVertical, Play, Trash2, Users } from 'lucide-react';

import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { copyToClipboard } from '@/lib/clipboard';
import type { Evento } from '@/types/events/events.type';

const ITEM = 'min-h-11 text-base md:min-h-8 md:text-sm';

/** Menú "Más acciones" de un evento: Ver participantes, Fotos, Copiar enlace y Eliminar (Editar y QR van en la tarjeta). */
export function EventActions({
  evento,
  onDelete,
}: {
  evento: Evento;
  onDelete: (evento: Evento) => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="size-11"
          aria-label={`Más acciones de ${evento.name}`}
        >
          <MoreVertical />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-44">
        <DropdownMenuItem className={ITEM} asChild>
          <Link to="/admin/participantes" search={{ evento: evento.id }}>
            <Users /> Ver participantes
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem className={ITEM} asChild>
          <Link to="/admin/eventos/$id/fotos" params={{ id: evento.id }}>
            <Images /> Fotos
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem className={ITEM} asChild>
          <Link to="/admin/sorteos" search={{ evento: evento.id }}>
            <Gift /> Sorteos
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem className={ITEM} asChild>
          <a href={`/admin/presentacion/${evento.id}`} target="_blank" rel="noopener noreferrer">
            <Play /> Presentación
          </a>
        </DropdownMenuItem>
        <DropdownMenuItem
          className={ITEM}
          onSelect={() => void copyToClipboard(evento.url, 'Enlace copiado')}
        >
          <Link2 /> Copiar enlace
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" className={ITEM} onSelect={() => onDelete(evento)}>
          <Trash2 /> Eliminar
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
