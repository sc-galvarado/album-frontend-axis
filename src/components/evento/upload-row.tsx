import { CircleCheck, ImageIcon, WifiOff, X } from 'lucide-react';
import { useEffect } from 'react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { uploadRunner } from '@/features/uploads/upload-runner';
import { DESCRIPTION_MAX } from '@/schemas/photos/photos.schema';
import type { UploadItem } from '@/store/upload-queue.store';

/** Tiempo sin escribir antes de guardar la descripción de una foto ya subida. */
const DESCRIPTION_DEBOUNCE_MS = 800;
/** Desde cuántos caracteres se muestra el contador de la descripción. */
const COUNTER_FROM = 250;

function Status({ item }: { item: UploadItem }) {
  switch (item.status) {
    case 'elegida':
      // Espera a que la persona toque "Subir N fotos".
      return <p className="text-sm font-medium text-brand">Lista para subir</p>;
    case 'preparando':
      // Espera su turno para achicarse (de a una, para no llenar la memoria con muchas fotos):
      // se ve como "En cola", sin animación, aunque haya decenas.
      return <p className="text-sm text-muted-foreground">En cola</p>;
    case 'en-cola':
      return <p className="text-sm text-muted-foreground">En cola</p>;
    case 'subiendo':
      return (
        <div className="flex flex-col gap-1.5">
          <p className="text-sm font-medium text-brand">Subiendo {item.progress}%</p>
          <Progress
            value={item.progress}
            aria-label={`Subiendo ${item.fileName}`}
            className="h-1.5 bg-muted [&>[data-slot=progress-indicator]]:bg-brand"
          />
        </div>
      );
    case 'reintentando':
      return (
        <p className="flex items-center gap-1.5 text-sm font-medium text-muted-foreground">
          <WifiOff aria-hidden className="size-4" />
          Sin señal · se reintentará sola
        </p>
      );
    case 'compartida':
      return (
        <p className="flex items-center gap-1.5 text-sm font-medium text-success">
          <CircleCheck aria-hidden className="size-4" />
          Compartida
        </p>
      );
    case 'error':
      return (
        <div className="flex flex-col gap-2">
          <p role="alert" className="text-sm font-medium text-destructive">
            {item.errorMessage}
          </p>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-11"
              onClick={() => uploadRunner.retry(item.localId)}
            >
              Reintentar
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-11"
              onClick={() => uploadRunner.remove(item.localId)}
            >
              Quitar
            </Button>
          </div>
        </div>
      );
  }
}

/**
 * Una fila de la pantalla de subir: vista previa, descripción opcional y el estado. La descripción
 * no bloquea la subida: sale con el request si ya está escrita, y si se escribe después se guarda
 * (con debounce o al salir del campo) con el `PATCH`.
 */
export function UploadRow({ item }: { item: UploadItem }) {
  const shared = item.status === 'compartida';

  useEffect(() => {
    if (!shared) return;
    const timer = setTimeout(
      () => void uploadRunner.syncDescription(item.localId),
      DESCRIPTION_DEBOUNCE_MS,
    );
    return () => clearTimeout(timer);
  }, [shared, item.localId, item.descripcion]);

  return (
    <li className="flex items-start gap-3 rounded-xl border bg-card p-3">
      <div className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-muted text-muted-foreground">
        {item.previewUrl ? (
          <img
            src={item.previewUrl}
            alt=""
            loading="lazy"
            decoding="async"
            className="size-full object-cover"
          />
        ) : (
          <ImageIcon aria-hidden className="size-6" />
        )}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <Input
          type="text"
          value={item.descripcion}
          maxLength={DESCRIPTION_MAX}
          placeholder="Descripción (opcional)"
          aria-label={`Descripción (opcional) de ${item.fileName}`}
          className="h-11"
          onChange={(event) => uploadRunner.setDescription(item.localId, event.target.value)}
          onBlur={() => void uploadRunner.syncDescription(item.localId)}
        />
        {item.descripcion.length >= COUNTER_FROM && (
          <p className="text-right text-xs text-muted-foreground tabular-nums">
            {item.descripcion.length}/{DESCRIPTION_MAX}
          </p>
        )}
        {item.descriptionError && (
          <p role="alert" className="text-xs text-destructive">
            {item.descriptionError}
          </p>
        )}
        <Status item={item} />
      </div>
      {item.status === 'error' || shared ? (
        <span className="size-11 shrink-0" aria-hidden />
      ) : item.status === 'elegida' ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-11 shrink-0"
          aria-label={`Quitar ${item.fileName}`}
          onClick={() => uploadRunner.remove(item.localId)}
        >
          Quitar
        </Button>
      ) : (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="shrink-0 text-muted-foreground"
          aria-label={`Quitar ${item.fileName}`}
          onClick={() => uploadRunner.remove(item.localId)}
        >
          <X className="size-4" />
        </Button>
      )}
    </li>
  );
}
