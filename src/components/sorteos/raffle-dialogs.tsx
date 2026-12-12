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
import { getApiErrorInfo } from '@/features/axios/helpers/api-error.helper';
import { toastApiError } from '@/features/tanstack-query/query-client';
import { useState } from 'react';

import { useDeleteRaffleMutation } from '@/mutation/raffles/raffles.mutation';
import type { Sorteo } from '@/types/raffles/raffles.type';

/** Eliminar un sorteo: confirma y muestra el `409` (por ejemplo, con ganadores) con su texto. */
export function DeleteRaffleDialog({
  sorteo,
  onClose,
  onDeleted,
}: {
  sorteo: Sorteo | null;
  onClose: () => void;
  onDeleted?: () => void;
}) {
  const remove = useDeleteRaffleMutation();
  const [conflict, setConflict] = useState<{ title: string; message: string } | null>(null);

  const close = () => {
    setConflict(null);
    onClose();
  };

  const confirmDelete = async () => {
    if (!sorteo) return;
    try {
      await remove.mutateAsync(sorteo.id);
      onDeleted?.();
      close();
    } catch (error) {
      const info = getApiErrorInfo(error);
      if (info.status === 409) {
        setConflict({ title: info.title, message: info.message });
        return;
      }
      toastApiError(error);
      close();
    }
  };

  return (
    <AlertDialog open={sorteo !== null} onOpenChange={(open) => !open && close()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{conflict ? conflict.title : 'Eliminar el sorteo'}</AlertDialogTitle>
          <AlertDialogDescription>
            {conflict
              ? conflict.message
              : `Se elimina el sorteo "${sorteo?.nombre}" con su inventario. No se puede deshacer.`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{conflict ? 'Cerrar' : 'Cancelar'}</AlertDialogCancel>
          {!conflict && (
            <AlertDialogAction
              variant="destructive"
              disabled={remove.isPending}
              onClick={(event) => {
                event.preventDefault();
                void confirmDelete();
              }}
            >
              Eliminar
            </AlertDialogAction>
          )}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
