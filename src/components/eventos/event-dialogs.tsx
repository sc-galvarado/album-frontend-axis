import { useQuery } from '@tanstack/react-query';
import { Download, Link2 } from 'lucide-react';
import { useCallback, useState } from 'react';

import { EventForm } from '@/components/eventos/event-form';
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
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { ResponsiveModal } from '@/components/ui/responsive-modal';
import { Skeleton } from '@/components/ui/skeleton';
import { getApiErrorInfo } from '@/features/axios/helpers/api-error.helper';
import { toastApiError } from '@/features/tanstack-query/query-client';
import { copyToClipboard } from '@/lib/clipboard';
import {
  useCreateEventMutation,
  useDeleteEventMutation,
  useFinalizeEventMutation,
  useDownloadQrMutation,
  useUpdateEventMutation,
} from '@/mutation/events/events.mutation';
import { eventQrOptions } from '@/queries/events/events.queries';
import type { Evento } from '@/types/events/events.type';

/** Origen de las URLs públicas (el mismo dominio que sirve el panel). */
const ORIGIN = () => window.location.origin;

/** Crear (`evento` en `null` y `open`) o editar (`evento` con valor) en `Dialog` / `Sheet`. */
export function EventFormDialog({
  open,
  evento,
  onClose,
}: {
  open: boolean;
  evento: Evento | null;
  onClose: () => void;
}) {
  const create = useCreateEventMutation();
  const update = useUpdateEventMutation();

  return (
    <ResponsiveModal
      open={open}
      onOpenChange={(next) => !next && onClose()}
      title={evento ? 'Editar evento' : 'Nuevo evento'}
      description={
        evento
          ? 'Cambiá los datos del evento.'
          : 'El nombre y la fecha son obligatorios. El enlace se genera con el nombre.'
      }
    >
      <EventForm
        key={evento?.id ?? 'nuevo'}
        evento={evento ?? undefined}
        origin={ORIGIN()}
        onSubmitCreate={(body) => create.mutateAsync(body)}
        onSubmitUpdate={(body) => update.mutateAsync({ id: evento?.id ?? '', body })}
        onSuccess={onClose}
        onError={(error) => {
          // 404: lo eliminaron. El toast trae el message de la API y la lista ya se refrescó.
          toastApiError(error);
          if (getApiErrorInfo(error).status === 404) onClose();
        }}
      />
    </ResponsiveModal>
  );
}

/** La imagen del QR: el `blob` se muestra con `createObjectURL` y se libera al desmontar. */
function QrImage({ blob, name }: { blob: Blob; name: string }) {
  const imageRef = useCallback(
    (image: HTMLImageElement | null) => {
      if (!image) return;
      const url = URL.createObjectURL(blob);
      image.src = url;
      return () => URL.revokeObjectURL(url);
    },
    [blob],
  );

  return (
    <img
      ref={imageRef}
      alt={`Código QR de ${name}`}
      width={256}
      height={256}
      className="size-64 max-w-full rounded-lg border bg-white p-2"
    />
  );
}

function QrBody({ evento }: { evento: Evento }) {
  const query = useQuery(eventQrOptions(evento.id));
  const download = useDownloadQrMutation();

  let image;
  if (query.isError) {
    const info = getApiErrorInfo(query.error);
    image = (
      <Alert variant="destructive">
        <AlertTitle>{info.title}</AlertTitle>
        <AlertDescription className="flex flex-col items-start gap-3">
          {info.message}
          <Button variant="outline" size="sm" onClick={() => void query.refetch()}>
            Reintentar
          </Button>
        </AlertDescription>
      </Alert>
    );
  } else if (!query.data) {
    image = <Skeleton className="size-64" role="status" aria-label="Cargando el QR" />;
  } else {
    image = <QrImage blob={query.data.blob} name={evento.name} />;
  }

  return (
    <div className="flex flex-col items-center gap-4">
      <p className="text-center text-lg font-bold">{evento.name}</p>
      <div className="flex w-full items-center justify-between gap-2 rounded-md bg-muted px-3 py-2">
        <p className="min-w-0 text-sm font-medium break-all">{evento.url}</p>
        <Button
          variant="outline"
          size="sm"
          className="shrink-0"
          onClick={() => void copyToClipboard(evento.url, 'Enlace copiado')}
        >
          <Link2 /> Copiar enlace
        </Button>
      </div>
      {image}
      <div className="flex w-full flex-col gap-2 sm:flex-row">
        <Button
          className="flex-1"
          disabled={download.isPending}
          onClick={() => download.mutate({ id: evento.id, format: 'png' })}
        >
          <Download /> Descargar PNG
        </Button>
        <Button
          variant="outline"
          className="flex-1"
          disabled={download.isPending}
          onClick={() => download.mutate({ id: evento.id, format: 'svg' })}
        >
          <Download /> Descargar SVG
        </Button>
      </div>
    </div>
  );
}

/** El QR del evento para mostrar y descargar. */
export function EventQrDialog({ evento, onClose }: { evento: Evento | null; onClose: () => void }) {
  return (
    <ResponsiveModal
      open={evento !== null}
      onOpenChange={(open) => !open && onClose()}
      title="QR del evento"
      description="Imprimilo o compartilo: lleva a la entrada del evento."
    >
      {evento && <QrBody key={evento.id} evento={evento} />}
    </ResponsiveModal>
  );
}

/**
 * Finalizar un evento: pide confirmar. Después de finalizar ya no se suben fotos; el álbum, la
 * presentación y los sorteos siguen. Se puede reabrir.
 */
export function FinalizeEventDialog({
  evento,
  onClose,
}: {
  evento: Evento | null;
  onClose: () => void;
}) {
  const finalize = useFinalizeEventMutation();

  const confirm = async () => {
    if (!evento) return;
    try {
      await finalize.mutateAsync(evento.id);
    } catch (error) {
      toastApiError(error);
    }
    onClose();
  };

  return (
    <AlertDialog open={evento !== null} onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>¿Finalizar {evento?.name}?</AlertDialogTitle>
          <AlertDialogDescription>
            Ya no se van a poder subir fotos. El álbum, la presentación y los sorteos siguen
            funcionando. Lo podés reabrir cuando quieras.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <AlertDialogAction
            disabled={finalize.isPending}
            onClick={(event) => {
              event.preventDefault();
              void confirm();
            }}
          >
            Finalizar evento
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** Eliminar: "¿Eliminar «Fiesta»?". El `409` se muestra con su `title` y `message`. */
export function DeleteEventDialog({
  evento,
  onClose,
}: {
  evento: Evento | null;
  onClose: () => void;
}) {
  const remove = useDeleteEventMutation();
  const [conflict, setConflict] = useState<{ title: string; message: string } | null>(null);

  const close = () => {
    setConflict(null);
    onClose();
  };

  const confirmDelete = async () => {
    if (!evento) return;
    try {
      await remove.mutateAsync(evento.id);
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
    <AlertDialog open={evento !== null} onOpenChange={(open) => !open && close()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {conflict ? conflict.title : `¿Eliminar «${evento?.name}»?`}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {conflict
              ? conflict.message
              : 'Se borra el evento, y su enlace y su QR dejan de funcionar.'}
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
