import { useState } from 'react';
import { toast } from 'sonner';

import { ConfirmDialog } from '@/components/sorteos/block-dialogs';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { toastApiError } from '@/features/tanstack-query/query-client';
import { pluralize } from '@/lib/format';
import { useSplitBlocksMutation } from '@/mutation/raffles/raffles.mutation';
import { BLOCK_SIZE_MAX, BLOCK_SIZE_MESSAGE } from '@/schemas/raffles/raffles.schema';

/** "Premios por bloque" con **Dividir automáticamente** (pide confirmación si ya hay pendientes). */
export function SplitBar({
  raffleId,
  pendingBlocks,
  disabled,
}: {
  raffleId: string;
  pendingBlocks: number;
  disabled: boolean;
}) {
  const split = useSplitBlocksMutation(raffleId);
  const [value, setValue] = useState('10');
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<number | null>(null);

  const run = (size: number) =>
    split.mutate(size, {
      onSuccess: (detail) => {
        const pending = detail.bloques.filter((block) => block.estado === 'pendiente');
        const places = pending.reduce((sum, block) => sum + block.lugares.length, 0);
        toast.success(
          `${pluralize(places, 'premio', 'premios')} en ${pluralize(pending.length, 'bloque', 'bloques')}`,
        );
      },
      onError: toastApiError,
    });

  const submit = () => {
    const size = Number(value);
    if (!/^\d+$/.test(value.trim()) || size < 1 || size > BLOCK_SIZE_MAX) {
      setError(BLOCK_SIZE_MESSAGE);
      return;
    }
    setError(null);
    if (pendingBlocks > 0) setConfirming(size);
    else run(size);
  };

  return (
    <div className="flex flex-col gap-3 rounded-lg border bg-card p-4 md:flex-row md:flex-wrap md:items-end">
      <div className="flex flex-col gap-1.5">
        <label htmlFor="block-size" className="text-sm font-bold">
          Premios por bloque
        </label>
        <Input
          id="block-size"
          type="text"
          inputMode="numeric"
          autoComplete="off"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          aria-invalid={error ? true : undefined}
          className="h-11 w-full md:w-28"
        />
        {error && (
          <p role="alert" className="text-sm font-medium text-destructive">
            {error}
          </p>
        )}
      </div>
      <Button variant="outline" size="lg" disabled={disabled || split.isPending} onClick={submit}>
        Dividir automáticamente
      </Button>
      <p className="max-w-prose flex-1 text-sm text-muted-foreground">
        Reparte los premios <b>sin sortear</b> en bloques, siguiendo el orden del inventario. Los
        bloques ya sorteados no se tocan. Después podés mover premios tocándolos o arrastrándolos.
      </p>
      <ConfirmDialog
        open={confirming !== null}
        title="Dividir automáticamente"
        description={`Se rearman los ${pendingBlocks} bloques pendientes. Los sorteados no se tocan.`}
        confirmLabel="Dividir"
        onCancel={() => setConfirming(null)}
        onConfirm={() => {
          const size = confirming;
          setConfirming(null);
          if (size !== null) run(size);
        }}
      />
    </div>
  );
}
