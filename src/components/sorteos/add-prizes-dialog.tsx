import { Gift, Loader2, Minus, Plus, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { getApiErrorInfo } from '@/features/axios/helpers/api-error.helper';
import { useIsMobile } from '@/hooks/use-mobile';
import { pluralize } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useAddSlotsMutation } from '@/mutation/raffles/raffles.mutation';
import type { Bloque, Premio, SorteoDetalle } from '@/types/raffles/raffles.type';

/** Desde cuántos premios aparece el buscador. */
const SEARCH_FROM = 9;
/** Sin tildes ni mayúsculas, para buscar. */
const fold = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

const DESCRIPTION = 'Elegí cuántas unidades de cada premio sumar al bloque.';
const HELP = '¿Falta un premio? Subí su cantidad en el inventario y aparece acá.';

function Stepper({
  premio,
  value,
  onChange,
}: {
  premio: Premio;
  value: number;
  onChange: (next: number) => void;
}) {
  const button = 'size-11 shrink-0 md:size-9';
  return (
    <div
      className="flex items-center gap-1"
      role="group"
      aria-label={`Cantidad de ${premio.nombre}`}
    >
      <Button
        type="button"
        variant="outline"
        size="icon"
        className={button}
        aria-label={`Quitar uno de ${premio.nombre}`}
        disabled={value <= 0}
        onClick={() => onChange(value - 1)}
      >
        <Minus />
      </Button>
      <output
        data-testid="prize-qty"
        aria-label={`${premio.nombre}: ${value}`}
        className="w-8 text-center text-base font-bold tabular-nums"
      >
        {value}
      </output>
      <Button
        type="button"
        variant="outline"
        size="icon"
        className={button}
        aria-label={`Sumar uno de ${premio.nombre}`}
        disabled={value >= premio.libres}
        onClick={() => onChange(value + 1)}
      >
        <Plus />
      </Button>
    </div>
  );
}

function Body({
  raffleId,
  block,
  premios,
  onClose,
}: {
  raffleId: string;
  block: Bloque;
  premios: Premio[];
  onClose: () => void;
}) {
  const add = useAddSlotsMutation(raffleId);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [query, setQuery] = useState('');
  const [error, setError] = useState<string | null>(null);

  const available = premios.filter((premio) => premio.libres > 0);
  const needle = fold(query.trim());
  const shown = needle
    ? available.filter((premio) => fold(premio.nombre).includes(needle))
    : available;
  const total = Object.values(counts).reduce((sum, value) => sum + value, 0);

  const setCount = (premio: Premio, next: number) =>
    setCounts((current) => ({
      ...current,
      [premio.id]: Math.max(0, Math.min(premio.libres, next)),
    }));

  const save = () => {
    const elegidos = available
      .filter((premio) => (counts[premio.id] ?? 0) > 0)
      .map((premio) => ({ premioId: premio.id, cantidad: counts[premio.id] ?? 0 }));
    if (elegidos.length === 0 || add.isPending) return;
    setError(null);
    add.mutate(
      { blockId: block.id, premios: elegidos },
      {
        onSuccess: () => {
          toast.success(
            `Agregamos ${pluralize(total, 'premio', 'premios')} al Bloque ${block.numero}`,
          );
          onClose();
        },
        // Queda abierto, con lo elegido, y muestra el mensaje de la API.
        onError: (failure) => setError(getApiErrorInfo(failure).message),
      },
    );
  };

  return (
    <>
      <p className="px-4 text-sm text-muted-foreground md:px-0">{HELP}</p>

      {available.length > 0 && (
        <>
          {available.length >= SEARCH_FROM && (
            <div className="relative px-4 md:px-0">
              <Search
                aria-hidden
                className="pointer-events-none absolute top-1/2 left-7 size-4 -translate-y-1/2 text-muted-foreground md:left-3"
              />
              <Input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Buscar premio"
                aria-label="Buscar premio"
                className="h-11 pl-9"
              />
            </div>
          )}
          <ul
            aria-label="Premios sin asignar"
            className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-4 md:max-h-[50svh] md:flex-none md:px-0"
          >
            {shown.length === 0 && (
              <li className="py-6 text-center text-sm text-muted-foreground">
                Ningún premio coincide con la búsqueda.
              </li>
            )}
            {shown.map((premio) => {
              const value = counts[premio.id] ?? 0;
              return (
                <li
                  key={premio.id}
                  data-testid="add-prize-row"
                  className={cn(
                    'flex items-center gap-3 rounded-lg border p-2',
                    value > 0 && 'border-brand bg-muted/50',
                  )}
                >
                  {premio.fotoUrl ? (
                    <img
                      src={premio.fotoUrl}
                      alt=""
                      className="size-11 shrink-0 rounded-md object-cover"
                    />
                  ) : (
                    <span
                      aria-hidden
                      className="grid size-11 shrink-0 place-items-center rounded-md bg-muted text-brand"
                    >
                      <Gift className="size-5" />
                    </span>
                  )}
                  <button
                    type="button"
                    className="flex min-h-11 min-w-0 flex-1 flex-col items-start justify-center text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                    onClick={() => setCount(premio, value + 1)}
                  >
                    <span className="w-full truncate text-base font-medium">{premio.nombre}</span>
                    <small className="text-xs text-muted-foreground">
                      {premio.libres} sin asignar
                    </small>
                  </button>
                  <Stepper
                    premio={premio}
                    value={value}
                    onChange={(next) => setCount(premio, next)}
                  />
                </li>
              );
            })}
          </ul>
        </>
      )}

      {error && (
        <p
          role="alert"
          data-testid="add-prizes-error"
          className="mx-4 rounded-md border border-destructive bg-destructive/10 px-3 py-2 text-sm font-medium text-destructive md:mx-0"
        >
          {error}
        </p>
      )}

      <DialogFooter className="shrink-0 flex-row gap-2 border-t p-4 md:border-0 md:p-0">
        <Button
          type="button"
          variant="outline"
          size="lg"
          className="flex-1 md:flex-none"
          onClick={onClose}
        >
          Cancelar
        </Button>
        {available.length > 0 && (
          <Button
            type="button"
            size="lg"
            className="flex-1 md:flex-none"
            disabled={total === 0 || add.isPending}
            onClick={save}
          >
            {add.isPending && <Loader2 className="animate-spin" aria-hidden />}
            {total === 0 ? 'Agregar premios' : `Agregar ${pluralize(total, 'premio', 'premios')}`}
          </Button>
        )}
      </DialogFooter>
    </>
  );
}

/**
 * "Agregar premios al Bloque N": los premios con unidades sin asignar, en el orden del inventario,
 * cada uno con un selector de cantidad. Sheet a pantalla completa en el celular (lista con scroll y
 * pie fijo) y Dialog en escritorio. Guarda con `POST /api/bloques/:id/lugares`.
 */
export function AddPrizesDialog({
  detail,
  block,
  onClose,
}: {
  detail: SorteoDetalle;
  /** El bloque al que se agregan; `null` cierra el diálogo. */
  block: Bloque | null;
  onClose: () => void;
}) {
  const isMobile = useIsMobile();
  const premios = useMemo(
    () => [...detail.premios].sort((a, b) => a.orden - b.orden),
    [detail.premios],
  );
  const title = `Agregar premios al Bloque ${block?.numero ?? ''}`;
  const open = block !== null;
  const body = block && (
    <Body
      key={block.id}
      raffleId={detail.sorteo.id}
      block={block}
      premios={premios}
      onClose={onClose}
    />
  );

  if (isMobile) {
    return (
      <Sheet open={open} onOpenChange={(next) => !next && onClose()}>
        <SheetContent
          side="bottom"
          className="h-svh max-h-svh gap-3 rounded-none"
          data-testid="add-prizes-dialog"
        >
          <SheetHeader>
            <SheetTitle>{title}</SheetTitle>
            <SheetDescription className="sr-only">{DESCRIPTION}</SheetDescription>
          </SheetHeader>
          <div className="flex min-h-0 flex-1 flex-col gap-3">{body}</div>
        </SheetContent>
      </Sheet>
    );
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-h-[90svh] sm:max-w-xl" data-testid="add-prizes-dialog">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription className="sr-only">{DESCRIPTION}</DialogDescription>
        </DialogHeader>
        {body}
      </DialogContent>
    </Dialog>
  );
}
