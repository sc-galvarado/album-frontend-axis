import { GripVertical, X } from 'lucide-react';
import type { DragEvent } from 'react';

import { cn } from '@/lib/utils';

/**
 * Un lugar (una unidad de un premio). Tocarlo abre "Mover a…"; en escritorio también se arrastra.
 * La ✕ saca el lugar del bloque (`remove: 'block'`) o lo elimina del inventario (`'pool'`).
 * Bloqueado (bloque sorteado o sorteo cerrado): sin ✕, sin arrastrar y sin abrir nada.
 */
export function SlotChip({
  slotId,
  nombre,
  remove,
  locked,
  dragging,
  onOpen,
  onRemove,
  onDragStart,
  onDragEnd,
}: {
  slotId: string;
  nombre: string;
  remove: 'block' | 'pool';
  locked: boolean;
  dragging: boolean;
  onOpen: () => void;
  onRemove: () => void;
  onDragStart: (event: DragEvent<HTMLElement>) => void;
  onDragEnd: () => void;
}) {
  return (
    <span
      data-testid="slot-chip"
      data-slot-id={slotId}
      data-locked={locked ? 'true' : undefined}
      draggable={!locked}
      onDragStart={locked ? undefined : onDragStart}
      onDragEnd={locked ? undefined : onDragEnd}
      className={cn(
        'inline-flex items-center rounded-full border border-transparent bg-muted text-sm text-accent-foreground',
        locked ? 'opacity-70' : 'cursor-grab hover:border-brand-accent',
        dragging && 'opacity-35',
      )}
    >
      {locked ? (
        <span className="px-3 py-2">{nombre}</span>
      ) : (
        <>
          <button
            type="button"
            aria-label={`Mover "${nombre}"`}
            onClick={onOpen}
            className="inline-flex min-h-11 items-center gap-1 rounded-full pr-1 pl-2 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 md:min-h-8"
          >
            <GripVertical className="size-3.5 text-muted-foreground" aria-hidden />
            {nombre}
          </button>
          <button
            type="button"
            aria-label={
              remove === 'block'
                ? `Quitar "${nombre}" del bloque`
                : `Eliminar "${nombre}" del inventario`
            }
            title={
              remove === 'block'
                ? 'Quitar del bloque (vuelve a Sin asignar)'
                : 'Eliminar del inventario'
            }
            onClick={onRemove}
            className={cn(
              'mr-1 inline-grid size-10 place-items-center rounded-full outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 md:size-6',
              remove === 'pool'
                ? 'hover:bg-destructive hover:text-destructive-foreground'
                : 'hover:bg-error-claro/40 hover:text-destructive',
            )}
          >
            <X className="size-3.5" aria-hidden />
          </button>
        </>
      )}
    </span>
  );
}

/** El chip de un lugar ya sorteado: `premio → nombre` (como `chip won` del mockup). */
export function WonChip({ premio, nombre }: { premio: string; nombre: string }) {
  return (
    <span
      data-testid="slot-chip"
      data-won="true"
      draggable={false}
      data-locked="true"
      title="Ganador"
      className="inline-flex min-h-8 items-center gap-1 rounded-full border border-primary bg-primary/20 px-3 py-1.5 text-sm text-accent-foreground"
    >
      {premio} → <b>{nombre}</b>
    </span>
  );
}
