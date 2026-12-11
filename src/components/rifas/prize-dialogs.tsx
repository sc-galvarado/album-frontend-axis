import { ImagePlus } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { PrizeForm } from '@/components/rifas/prize-forms';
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
import { Button } from '@/components/ui/button';
import { ResponsiveModal } from '@/components/ui/responsive-modal';
import { getApiErrorInfo } from '@/features/axios/helpers/api-error.helper';
import { toastApiError } from '@/features/tanstack-query/query-client';
import {
  useDeletePrizeMutation,
  useUpdatePrizeMutation,
} from '@/mutation/raffles/raffles.mutation';
import { PRIZE_PHOTO_FORMATS } from '@/schemas/raffles/raffles.schema';
import type { Premio } from '@/types/raffles/raffles.type';

/** Editar el nombre y la cantidad de un premio. */
export function EditPrizeDialog({
  raffleId,
  premio,
  onClose,
}: {
  raffleId: string;
  premio: Premio | null;
  onClose: () => void;
}) {
  const update = useUpdatePrizeMutation(raffleId);
  return (
    <ResponsiveModal
      open={premio !== null}
      onOpenChange={(open) => !open && onClose()}
      title="Editar premio"
      description="Cambiá el nombre o la cantidad."
    >
      {premio && (
        <PrizeForm
          key={premio.id}
          initial={{ nombre: premio.nombre, cantidad: premio.cantidad }}
          submitLabel="Guardar cambios"
          onSubmit={(body) => {
            const changed: Partial<typeof body> = {};
            if (body.nombre !== premio.nombre) changed.nombre = body.nombre;
            if (body.cantidad !== premio.cantidad) changed.cantidad = body.cantidad;
            // Sin cambios: no hay nada que mandar.
            return Object.keys(changed).length === 0
              ? Promise.resolve()
              : update.mutateAsync({ id: premio.id, body: changed });
          }}
          onSuccess={onClose}
          onError={(error) => {
            toastApiError(error);
            const status = getApiErrorInfo(error).status;
            if (status === 404 || status === 409) onClose();
          }}
        />
      )}
    </ResponsiveModal>
  );
}

/** Eliminar un premio: `Se elimina "<nombre>" (×<cantidad>) del inventario.` */
export function DeletePrizeDialog({
  raffleId,
  premio,
  onClose,
}: {
  raffleId: string;
  premio: Premio | null;
  onClose: () => void;
}) {
  const remove = useDeletePrizeMutation(raffleId);
  const confirmDelete = async () => {
    if (!premio) return;
    try {
      await remove.mutateAsync(premio.id);
    } catch (error) {
      toastApiError(error);
    }
    onClose();
  };

  return (
    <AlertDialog open={premio !== null} onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Eliminar el premio</AlertDialogTitle>
          <AlertDialogDescription>
            {`Se elimina "${premio?.nombre}" (×${premio?.cantidad}) del inventario.`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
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
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function PhotoPicker({
  premio,
  onConfirm,
}: {
  premio: Premio;
  onConfirm: (premio: Premio, file: File) => void;
}) {
  const [selection, setSelection] = useState<{ file: File; url: string } | null>(null);
  const current = useRef(selection);

  // La vista previa se libera al cambiar el archivo y al cerrar.
  useEffect(
    () => () => {
      if (current.current) URL.revokeObjectURL(current.current.url);
    },
    [],
  );

  const choose = (file: File | undefined) => {
    if (current.current) URL.revokeObjectURL(current.current.url);
    const next = file ? { file, url: URL.createObjectURL(file) } : null;
    current.current = next;
    setSelection(next);
  };
  const file = selection?.file ?? null;
  const preview = selection?.url ?? null;

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm font-medium">
        {premio.nombre} (×{premio.cantidad})
      </p>
      <div className="flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-lg border bg-muted">
        {preview ? (
          <img
            src={preview}
            alt="Vista previa de la foto elegida"
            className="size-full object-contain"
          />
        ) : (
          <ImagePlus className="size-10 text-muted-foreground" aria-hidden />
        )}
      </div>
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        Foto del premio
        <input
          type="file"
          accept={PRIZE_PHOTO_FORMATS.join(',')}
          className="min-h-11 rounded-md border border-input bg-background p-2 text-base md:text-sm"
          onChange={(event) => choose(event.target.files?.[0])}
        />
      </label>
      <Button size="lg" disabled={!file} onClick={() => file && onConfirm(premio, file)}>
        Subir foto
      </Button>
    </div>
  );
}

/** Elegir una foto (JPEG, PNG o WebP), ver la vista previa y subirla. */
export function PrizePhotoDialog({
  premio,
  onConfirm,
  onClose,
}: {
  premio: Premio | null;
  onConfirm: (premio: Premio, file: File) => void;
  onClose: () => void;
}) {
  return (
    <ResponsiveModal
      open={premio !== null}
      onOpenChange={(open) => !open && onClose()}
      title={premio?.fotoUrl ? 'Cambiar foto' : 'Agregar foto'}
      description="JPEG, PNG o WebP de hasta 15 MB."
    >
      {premio && <PhotoPicker key={premio.id} premio={premio} onConfirm={onConfirm} />}
    </ResponsiveModal>
  );
}
