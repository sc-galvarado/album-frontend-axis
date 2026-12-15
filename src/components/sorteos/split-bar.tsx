import { X } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

import { BlockModeSelect } from '@/components/sorteos/block-mode-select';
import { ConfirmDialog } from '@/components/sorteos/block-dialogs';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  describePlan,
  parseStepSize,
  planCascade,
  type PlanGroup,
  type StepDraft,
} from '@/features/raffles/split-plan';
import { toastApiError } from '@/features/tanstack-query/query-client';
import { pluralize } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useSplitBlocksMutation } from '@/mutation/raffles/raffles.mutation';
import {
  BLOCK_MODE_LABELS,
  BLOCK_SIZE_MESSAGE,
  SPLIT_STEPS_MAX,
} from '@/schemas/raffles/raffles.schema';
import type { DividirBody, ModoBloque } from '@/types/raffles/raffles.type';

interface Step extends StepDraft {
  /** Para que React no mezcle las filas al quitar una. */
  key: number;
}

const BAR_COLOR: Record<ModoBloque, string> = {
  completo: 'bg-brand',
  'cinco-a-cinco': 'bg-brand-accent',
  'uno-a-uno': 'bg-primary',
};

/** La barra de colores de la vista previa: un tramo por bloque, del ancho de sus premios. */
function PreviewBar({ groups }: { groups: PlanGroup[] }) {
  const segments = groups.flatMap((group) =>
    Array.from({ length: group.cantidad }, () => ({ tamano: group.tamano, modo: group.modo })),
  );
  const used = [...new Set(groups.map((group) => group.modo))];
  return (
    <>
      <div className="mt-2 flex h-3 gap-0.5 overflow-hidden rounded-md" aria-hidden>
        {segments.map((segment, index) => (
          <span
            key={index}
            className={cn('block h-full', BAR_COLOR[segment.modo])}
            style={{ flex: segment.tamano }}
          />
        ))}
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {used.map((modo) => (
          <li key={modo} className="flex items-center gap-1.5">
            <i aria-hidden className={cn('inline-block size-2.5 rounded-sm', BAR_COLOR[modo])} />
            {BLOCK_MODE_LABELS[modo]}
          </li>
        ))}
      </ul>
    </>
  );
}

/**
 * **Dividir automáticamente** en cascada: una lista de escalones (tamaño y modo, hasta 5) y el modo
 * de los sobrantes. Cada escalón se llena con todos los bloques completos que alcancen; lo que
 * queda forma un último bloque. La vista previa se calcula acá con el mismo algoritmo que el
 * backend (`planCascade`); la fuente de verdad es la respuesta del servidor. Pide confirmación si
 * ya hay bloques pendientes.
 */
export function SplitBar({
  raffleId,
  pendingBlocks,
  places,
  disabled,
}: {
  raffleId: string;
  pendingBlocks: number;
  /** Los lugares que se van a repartir (todos menos los de bloques con ganadores). */
  places: number;
  disabled: boolean;
}) {
  const split = useSplitBlocksMutation(raffleId);
  const [steps, setSteps] = useState<Step[]>([{ key: 1, tamano: '10', modo: 'completo' }]);
  const [nextKey, setNextKey] = useState(2);
  const [leftover, setLeftover] = useState<ModoBloque>('completo');
  const [confirming, setConfirming] = useState<DividirBody | null>(null);

  const sizes = steps.map((step) => parseStepSize(step.tamano));
  const valid = sizes.every((size) => size !== null);
  const plan = planCascade(
    places,
    steps.map((step, index) => ({ tamano: sizes[index] ?? null, modo: step.modo })),
    leftover,
  );

  const update = (key: number, change: Partial<StepDraft>) =>
    setSteps((current) =>
      current.map((step) => (step.key === key ? { ...step, ...change } : step)),
    );

  const run = (body: DividirBody) =>
    split.mutate(body, {
      onSuccess: (detail) => {
        const pending = detail.bloques.filter((block) => block.estado === 'pendiente');
        const count = pending.reduce((sum, block) => sum + block.lugares.length, 0);
        toast.success(
          `${pluralize(count, 'premio', 'premios')} en ${pluralize(pending.length, 'bloque', 'bloques')}`,
        );
      },
      onError: toastApiError,
    });

  const submit = () => {
    if (!valid) return;
    const body: DividirBody = {
      escalones: steps.map((step, index) => ({
        tamano: sizes[index] as number,
        modo: step.modo,
      })),
      sobrantes: leftover,
    };
    if (pendingBlocks > 0) setConfirming(body);
    else run(body);
  };

  return (
    <section
      aria-labelledby="split-title"
      className="flex flex-col gap-4 rounded-lg border bg-card p-4"
      data-testid="split-bar"
    >
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h2 id="split-title" className="text-lg font-bold">
          Dividir automáticamente
        </h2>
        <p className="min-w-60 flex-1 text-sm text-muted-foreground">
          Arma los bloques en orden, siguiendo el inventario: llena cada escalón con todos los
          bloques que alcancen y con lo que sobra arma un último bloque. Los bloques con ganadores
          no se tocan.
        </p>
      </div>

      <ol className="flex flex-col gap-2.5" aria-label="Escalones">
        {steps.map((step, index) => {
          const size = sizes[index] ?? null;
          const group = plan.escalones[index];
          const inputId = `split-size-${step.key}`;
          return (
            <li
              key={step.key}
              data-testid="split-step"
              className="grid items-center gap-2.5 rounded-lg border bg-background p-3 md:grid-cols-[auto_1fr_auto_auto]"
            >
              <span
                aria-hidden
                className="grid size-7 place-items-center rounded-full bg-brand text-xs font-extrabold text-brand-foreground"
              >
                {index + 1}
              </span>
              <div className="flex flex-wrap items-center gap-2.5">
                <label htmlFor={inputId} className="text-sm font-bold">
                  Bloques de
                </label>
                <Input
                  id={inputId}
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  value={step.tamano}
                  onChange={(event) => update(step.key, { tamano: event.target.value })}
                  aria-invalid={size === null ? true : undefined}
                  aria-label={`Tamaño del escalón ${index + 1}`}
                  className="h-11 w-20 text-center font-bold"
                />
                <BlockModeSelect
                  value={step.modo}
                  onChange={(modo) => update(step.key, { modo })}
                  disabled={disabled}
                  label={`Modo del escalón ${index + 1}`}
                />
              </div>
              <p data-testid="split-step-out" className="text-sm text-muted-foreground">
                {size !== null && group && group.cantidad > 0 ? (
                  <>
                    →{' '}
                    <b className="text-foreground">
                      {pluralize(group.cantidad, 'bloque', 'bloques')}
                    </b>{' '}
                    ({pluralize(group.cantidad * group.tamano, 'premio', 'premios')})
                  </>
                ) : (
                  '→ Ninguno'
                )}
              </p>
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="size-11 justify-self-end"
                aria-label={`Quitar el escalón ${index + 1}`}
                disabled={steps.length === 1 || disabled}
                onClick={() => setSteps((current) => current.filter((it) => it.key !== step.key))}
              >
                <X />
              </Button>
              {size === null && (
                <p role="alert" className="text-sm font-medium text-destructive md:col-span-4">
                  {BLOCK_SIZE_MESSAGE}
                </p>
              )}
            </li>
          );
        })}
        <li
          data-testid="split-leftover"
          className="grid items-center gap-2.5 rounded-lg border border-dashed bg-muted/50 p-3 md:grid-cols-[auto_1fr_auto_auto]"
        >
          <span
            aria-hidden
            className="grid size-7 place-items-center rounded-full bg-border text-xs font-extrabold text-brand"
          >
            +
          </span>
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-sm font-bold">Sobrantes</span>
            <BlockModeSelect
              value={leftover}
              onChange={setLeftover}
              disabled={disabled}
              label="Modo de los sobrantes"
            />
          </div>
          <p data-testid="split-leftover-out" className="text-sm text-muted-foreground">
            {plan.sobrante > 0 ? (
              <>
                → <b className="text-foreground">1 bloque de {plan.sobrante}</b>
              </>
            ) : (
              '→ Ninguno'
            )}
          </p>
          <span aria-hidden className="size-11 max-md:hidden" />
        </li>
      </ol>

      <Button
        type="button"
        variant="outline"
        className="min-h-11 w-fit border-dashed border-brand text-brand"
        disabled={disabled || steps.length >= SPLIT_STEPS_MAX}
        onClick={() => {
          setSteps((current) => [...current, { key: nextKey, tamano: '10', modo: 'completo' }]);
          setNextKey((value) => value + 1);
        }}
      >
        {steps.length >= SPLIT_STEPS_MAX ? 'Máximo 5 escalones' : 'Agregar escalón'}
      </Button>

      {valid && (
        <div
          data-testid="split-preview"
          aria-live="polite"
          className="rounded-lg bg-muted px-3.5 py-3 text-sm"
        >
          <p>{describePlan(plan)}</p>
          {plan.bloques > 0 && <PreviewBar groups={plan.grupos} />}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2.5">
        <Button
          size="lg"
          className="min-h-12"
          disabled={disabled || split.isPending || !valid}
          onClick={submit}
        >
          Dividir automáticamente
        </Button>
        <Button
          type="button"
          variant="outline"
          size="lg"
          className="min-h-12"
          disabled={disabled}
          onClick={() => {
            setSteps([{ key: nextKey, tamano: '10', modo: 'completo' }]);
            setNextKey((value) => value + 1);
            setLeftover('completo');
          }}
        >
          Volver a lo de antes (10 · Completo)
        </Button>
      </div>

      <ConfirmDialog
        open={confirming !== null}
        title="Dividir automáticamente"
        description={`Se rearman los ${pendingBlocks} bloques pendientes. Los sorteados no se tocan.`}
        confirmLabel="Dividir"
        onCancel={() => setConfirming(null)}
        onConfirm={() => {
          const body = confirming;
          setConfirming(null);
          if (body) run(body);
        }}
      />
    </section>
  );
}
