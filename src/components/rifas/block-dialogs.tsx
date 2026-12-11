import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { ResponsiveModal } from '@/components/ui/responsive-modal';
import { cn } from '@/lib/utils';
import { pluralize } from '@/lib/format';
import type { Bloque } from '@/types/raffles/raffles.type';

/** Confirmación de una acción que no se deshace sola. `open` en `false` la cierra. */
export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <AlertDialog open={open} onOpenChange={(next) => !next && onCancel()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            onClick={(event) => {
              event.preventDefault();
              onConfirm();
            }}
          >
            {confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/**
 * "Mover "<premio>" a…": los bloques pendientes (cada uno con su cantidad, el actual marcado) y
 * Sin asignar. Dialog en escritorio y Sheet desde abajo en el celular.
 */
export function MoveSlotDialog({
  premio,
  currentBlockId,
  bloques,
  onPick,
  onClose,
}: {
  premio: string | null;
  currentBlockId: string | null;
  bloques: Bloque[];
  onPick: (blockId: string | null) => void;
  onClose: () => void;
}) {
  const option = (current: boolean) =>
    cn(
      'flex min-h-11 w-full items-center justify-between gap-3 rounded-lg border px-4 py-2 text-left text-base outline-none hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50',
      current && 'border-brand bg-muted font-bold',
    );

  return (
    <ResponsiveModal
      open={premio !== null}
      onOpenChange={(open) => !open && onClose()}
      title={`Mover "${premio ?? ''}" a…`}
      description="Elegí el bloque de destino."
    >
      <ul className="flex flex-col gap-2">
        {bloques
          .filter((block) => block.estado === 'pendiente')
          .map((block) => (
            <li key={block.id}>
              <button
                type="button"
                className={option(block.id === currentBlockId)}
                aria-current={block.id === currentBlockId ? 'true' : undefined}
                onClick={() => onPick(block.id)}
              >
                <span>Bloque {block.numero}</span>
                <small className="text-muted-foreground">
                  {pluralize(block.lugares.length, 'premio', 'premios')}
                </small>
              </button>
            </li>
          ))}
        <li>
          <button
            type="button"
            className={option(currentBlockId === null)}
            aria-current={currentBlockId === null ? 'true' : undefined}
            onClick={() => onPick(null)}
          >
            Sin asignar
          </button>
        </li>
      </ul>
    </ResponsiveModal>
  );
}
