import { useSuspenseQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Camera, Images } from 'lucide-react';
import { useId, useMemo, useRef, useState, type ChangeEvent, type DragEvent } from 'react';

import { EventFinalizedNotice } from '@/components/evento/event-finalized-notice';
import { UploadRow } from '@/components/evento/upload-row';
import { Button } from '@/components/ui/button';
import { uploadRunner } from '@/features/uploads/upload-runner';
import { cn } from '@/lib/utils';
import { myEventOptions } from '@/queries/participants/participants.queries';
import { isPending, selectItemsOf, useUploadQueueStore } from '@/store/upload-queue.store';

const PICKER_CLASS =
  'flex min-h-14 cursor-pointer items-center justify-center gap-2 rounded-xl border-[1.5px] border-brand bg-background px-4 py-3 text-base font-bold text-brand transition-colors focus-within:ring-[3px] focus-within:ring-ring/50 hover:bg-accent';

/**
 * `/evento/$slug/subir`: elegir o sacar fotos (quedan esperando) y subirlas con "Subir N fotos". La cola
 * (`features/uploads/upload-runner.ts`) no depende de esta pantalla: las fotos siguen subiendo
 * aunque la persona salga.
 */
export function EventoSubirPage({ slug }: { slug: string }) {
  const { data: evento } = useSuspenseQuery(myEventOptions(slug));

  const allItems = useUploadQueueStore((state) => state.items);
  const items = useMemo(() => selectItemsOf(allItems, slug), [allItems, slug]);
  const pending = items.filter(isPending).length;
  const ready = items.filter((item) => item.status === 'elegida').length;
  const canClear = pending === 0 && items.some((item) => item.status === 'compartida');

  const finalized = evento.finalizadoEn !== null;
  const cameraId = useId();
  const galleryId = useId();
  const galleryRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const addFiles = (files: File[]) => {
    if (files.length > 0) uploadRunner.addFiles(slug, files);
  };

  const onPick = (event: ChangeEvent<HTMLInputElement>) => {
    addFiles(Array.from(event.target.files ?? []));
    // Para poder elegir la misma foto otra vez.
    event.target.value = '';
  };

  const onDrop = (event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    setDragging(false);
    addFiles(Array.from(event.dataTransfer.files));
  };

  return (
    <section className="mx-auto flex w-full max-w-2xl flex-col gap-5 pb-60 md:pb-0">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-black tracking-wide uppercase md:text-3xl">Subir fotos</h1>
        <p className="text-base font-bold">{evento.name}</p>
        {evento.description && (
          <p className="text-sm text-muted-foreground">{evento.description}</p>
        )}
      </div>

      {finalized ? (
        <EventFinalizedNotice />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          <label htmlFor={cameraId} className={PICKER_CLASS}>
            <Camera aria-hidden className="size-5" />
            Tomar foto
            <input
              id={cameraId}
              type="file"
              accept="image/*"
              capture="environment"
              className="sr-only"
              onChange={onPick}
            />
          </label>
          <label htmlFor={galleryId} className={PICKER_CLASS}>
            <Images aria-hidden className="size-5" />
            Elegir de la galería
            <input
              ref={galleryRef}
              id={galleryId}
              type="file"
              accept="image/*"
              multiple
              className="sr-only"
              onChange={onPick}
            />
          </label>
          <div
            onDragOver={(event) => {
              event.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
            className={cn(
              'hidden min-h-24 items-center justify-center rounded-xl border-2 border-dashed px-6 text-center text-sm text-muted-foreground md:col-span-2 md:flex',
              dragging && 'border-brand bg-accent text-foreground',
            )}
          >
            Arrastrá tus fotos acá o buscalas en tu equipo
          </div>
        </div>
      )}

      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <p data-testid="upload-count" className="text-sm font-bold">
            {items.length === 1 ? '1 foto' : `${items.length} fotos`}
            {ready > 0 && ` · ${ready === 1 ? '1 lista' : `${ready} listas`} para subir`}
            {pending > 0 && ` · ${pending} subiendo`}
          </p>
        </div>
        {canClear && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-11"
            onClick={() => uploadRunner.clearShared(slug)}
          >
            Subir otras fotos
          </Button>
        )}
      </div>

      {items.length > 0 && (
        <ul aria-label="Fotos para subir" className="flex flex-col gap-3">
          {items.map((item) => (
            <UploadRow key={item.localId} item={item} />
          ))}
        </ul>
      )}

      <div className="fixed inset-x-0 bottom-0 z-30 flex flex-col gap-2 border-t bg-background px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:static md:border-0 md:p-0">
        {finalized ? (
          <Button asChild size="lg" className="min-h-11 w-full">
            <Link to="/evento/$slug/album" params={{ slug }}>
              Volver al álbum
            </Link>
          </Button>
        ) : ready > 0 ? (
          <>
            <Button
              type="button"
              size="lg"
              data-testid="upload-submit"
              className="min-h-11 w-full"
              onClick={() => uploadRunner.submit(slug)}
            >
              {ready === 1 ? 'Subir 1 foto' : `Subir ${ready} fotos`}
            </Button>
            <Button asChild variant="outline" size="lg" className="min-h-11 w-full">
              <Link to="/evento/$slug/album" params={{ slug }}>
                Volver al álbum
              </Link>
            </Button>
            <p className="text-center text-xs text-muted-foreground">
              Tocá Subir para compartirlas.
            </p>
            {pending > 0 && (
              <p className="text-center text-xs text-muted-foreground">
                Las fotos siguen subiendo aunque salgas de esta pantalla.
              </p>
            )}
          </>
        ) : (
          <>
            <Button asChild size="lg" className="w-full">
              <Link to="/evento/$slug/album" params={{ slug }}>
                Listo, volver al álbum
              </Link>
            </Button>
            {pending > 0 && (
              <p className="text-center text-xs text-muted-foreground">
                Las fotos siguen subiendo aunque salgas de esta pantalla.
              </p>
            )}
          </>
        )}
      </div>
    </section>
  );
}
