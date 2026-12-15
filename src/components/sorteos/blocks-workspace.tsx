import { ChevronDown, ChevronUp, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { useState, type DragEvent, type ReactNode } from 'react';

import { AddPrizesDialog } from '@/components/sorteos/add-prizes-dialog';
import { BlockModeSelect } from '@/components/sorteos/block-mode-select';
import { ConfirmDialog, MoveSlotDialog } from '@/components/sorteos/block-dialogs';
import { PrizeInventory } from '@/components/sorteos/prize-inventory';
import { SlotChip, WonChip } from '@/components/sorteos/slot-chip';
import { SplitBar } from '@/components/sorteos/split-bar';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { toastApiError } from '@/features/tanstack-query/query-client';
import { modeHint } from '@/features/raffles/block-mode';
import { findSlotBlock } from '@/features/raffles/raffle-detail';
import { pluralize } from '@/lib/format';
import { cn } from '@/lib/utils';
import {
  useAnnulBlockMutation,
  useCreateBlockMutation,
  useDeleteBlockMutation,
  useDeleteSlotMutation,
  useMoveSlotMutation,
  useReorderBlocksMutation,
  useSetBlockModeMutation,
} from '@/mutation/raffles/raffles.mutation';
import { BLOCK_MODE_LABELS } from '@/schemas/raffles/raffles.schema';
import type { Bloque, Lugar, ModoBloque, SorteoDetalle } from '@/types/raffles/raffles.type';

const POOL = 'pool';

const BLOCK_BADGE = {
  siguiente: 'border-transparent bg-brand text-brand-foreground',
  pendiente: 'border-border bg-transparent text-foreground',
  sorteado: 'border-border bg-muted text-muted-foreground',
  'en-curso': 'border-brand bg-transparent text-brand',
} as const;

/** Un bloque 1 a 1 o 5 a 5 con ganadores y lugares sin ganador: bloqueado como uno sorteado. */
function isPartial(block: Bloque): boolean {
  return block.modo !== 'completo' && block.estado === 'pendiente' && block.ganadores.length > 0;
}

/** Con ganadores (sorteado o a medias) no se mueven lugares ni se cambia el modo. */
function hasWinners(block: Bloque): boolean {
  return block.estado === 'sorteado' || block.ganadores.length > 0;
}

/**
 * El selector de modo de un bloque (Completo · 1 a 1 · 5 a 5): se cambia mientras el bloque no tiene
 * ganadores y el sorteo no está cerrado. Debajo explica el modo o por qué no se puede cambiar.
 */
function BlockModeField({
  block,
  closed,
  pending,
  onChange,
}: {
  block: Bloque;
  closed: boolean;
  pending: boolean;
  onChange: (modo: ModoBloque) => void;
}) {
  const started = hasWinners(block);
  const reason = closed
    ? 'El sorteo está cerrado: volvé a abrirlo para cambiarlo.'
    : started
      ? 'El bloque ya empezó a sortearse. Volvé a sortearlo para cambiarlo.'
      : modeHint(block.modo, block.lugares.length);
  const inputId = `modo-${block.id}`;
  return (
    <div className="mt-3 flex flex-col gap-1.5" data-testid="block-mode-field">
      <span id={`${inputId}-label`} className="text-sm font-semibold">
        Cómo se sortea
      </span>
      <BlockModeSelect
        value={block.modo}
        disabled={closed || started || pending}
        onChange={onChange}
        label={`Cómo se sortea el bloque ${block.numero}`}
        describedBy={`${inputId}-hint`}
        testId="block-mode"
      />
      <p id={`${inputId}-hint`} className="text-xs text-muted-foreground">
        {reason}
      </p>
    </div>
  );
}

function BlockBadge({ block }: { block: Bloque }) {
  const kind =
    block.estado === 'sorteado'
      ? 'sorteado'
      : isPartial(block)
        ? 'en-curso'
        : block.siguiente
          ? 'siguiente'
          : 'pendiente';
  const label = {
    siguiente: 'Siguiente',
    pendiente: 'Pendiente',
    sorteado: 'Sorteado',
    'en-curso': `En curso · ${block.ganadores.length} de ${block.lugares.length}`,
  }[kind];
  return (
    <span
      data-testid="block-state"
      data-kind={kind}
      className={cn(
        'inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-bold',
        BLOCK_BADGE[kind],
      )}
    >
      {label}
    </span>
  );
}

/**
 * Bloques y lugares del sorteo: el inventario con "Sin asignar" a la izquierda y las tarjetas de
 * los bloques a la derecha. Mover un lugar: tocándolo ("Mover a…") o, en escritorio, arrastrándolo
 * (HTML5 nativo). El cambio es optimista. Los bloques sorteados y el sorteo cerrado son de solo lectura.
 */
export function BlocksWorkspace({
  detail,
  readOnly,
  elegibles,
}: {
  detail: SorteoDetalle;
  readOnly: boolean;
  elegibles: number;
}) {
  const raffleId = detail.sorteo.id;
  const move = useMoveSlotMutation(raffleId);
  const deleteSlot = useDeleteSlotMutation(raffleId);
  const createBlock = useCreateBlockMutation(raffleId);
  const deleteBlock = useDeleteBlockMutation(raffleId);
  const reorder = useReorderBlocksMutation(raffleId);
  const annul = useAnnulBlockMutation(raffleId);
  const setMode = useSetBlockModeMutation(raffleId);

  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [moving, setMoving] = useState<string | null>(null);
  const [deletingSlot, setDeletingSlot] = useState<string | null>(null);
  const [deletingBlock, setDeletingBlock] = useState<Bloque | null>(null);
  const [annulling, setAnnulling] = useState<Bloque | null>(null);
  const [addingTo, setAddingTo] = useState<string | null>(null);
  // Volver a sortear un bloque solo se puede con el sorteo abierto.
  const canAnnul = detail.sorteo.estado === 'abierto';

  const names = new Map(detail.premios.map((premio) => [premio.id, premio.nombre]));
  const order = new Map(detail.premios.map((premio) => [premio.id, premio.orden]));
  const nameOf = (slot: Lugar) => names.get(slot.premioId) ?? 'Premio';
  // Los bloques que se pueden reordenar: pendientes y sin ganadores (uno a medias queda donde está).
  const pending = detail.bloques.filter((block) => !hasWinners(block));

  // Los lugares que dividir reparte: todos menos los de un bloque con ganadores.
  const placesToSplit =
    detail.resumen.lugares -
    detail.bloques
      .filter((block) => hasWinners(block))
      .reduce((sum, block) => sum + block.lugares.length, 0);

  const moveTo = (slotId: string, target: string | null) => {
    if (findSlotBlock(detail, slotId) === target) return;
    move.mutate({ slotId, bloqueId: target }, { onError: toastApiError });
  };

  const handleDragStart = (slotId: string) => (event: DragEvent<HTMLElement>) => {
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', slotId);
    setDragging(slotId);
  };
  const endDrag = () => {
    setDragging(null);
    setOver(null);
  };

  /** Props de una zona donde se puede soltar un lugar (un bloque pendiente o Sin asignar). */
  const dropZone = (id: string, target: string | null) => ({
    onDragOver: (event: DragEvent<HTMLElement>) => {
      if (dragging === null) return;
      event.preventDefault();
      setOver(id);
    },
    onDragLeave: (event: DragEvent<HTMLElement>) => {
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
        setOver((current) => (current === id ? null : current));
      }
    },
    onDrop: (event: DragEvent<HTMLElement>) => {
      if (dragging === null) return;
      event.preventDefault();
      const slotId = dragging;
      endDrag();
      moveTo(slotId, target);
    },
  });

  const chipOf = (slot: Lugar, remove: 'block' | 'pool', locked: boolean, onRemove: () => void) => (
    <SlotChip
      key={slot.id}
      slotId={slot.id}
      nombre={nameOf(slot)}
      remove={remove}
      locked={locked || readOnly}
      dragging={dragging === slot.id}
      onOpen={() => setMoving(slot.id)}
      onRemove={onRemove}
      onDragStart={handleDragStart(slot.id)}
      onDragEnd={endDrag}
    />
  );

  const swapPending = (block: Bloque, delta: -1 | 1) => {
    const ids = pending.map((item) => item.id);
    const from = ids.indexOf(block.id);
    const to = from + delta;
    if (from < 0 || to < 0 || to >= ids.length) return;
    [ids[from], ids[to]] = [ids[to] as string, ids[from] as string];
    reorder.mutate(ids, { onError: toastApiError });
  };

  const movingSlot = moving
    ? (detail.sinAsignar.find((slot) => slot.id === moving) ??
      detail.bloques.flatMap((block) => block.lugares).find((slot) => slot.id === moving))
    : undefined;
  const slotToDelete = detail.sinAsignar.find((slot) => slot.id === deletingSlot);
  const prizeToDelete = detail.premios.find((premio) => premio.id === slotToDelete?.premioId);

  let leftover: ReactNode;
  if (detail.sinAsignar.length === 0) {
    leftover = (
      <span className="text-sm text-muted-foreground">Todos los premios están en un bloque.</span>
    );
  } else {
    leftover = detail.sinAsignar.map((slot) =>
      chipOf(slot, 'pool', false, () => setDeletingSlot(slot.id)),
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <SplitBar
        raffleId={raffleId}
        pendingBlocks={pending.length}
        places={placesToSplit}
        disabled={readOnly}
      />

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
        <div className="flex flex-col gap-6">
          <PrizeInventory raffleId={raffleId} premios={detail.premios} readOnly={readOnly} />

          <div
            data-testid="unassigned-zone"
            data-over={over === POOL ? 'true' : undefined}
            {...(readOnly ? {} : dropZone(POOL, null))}
            className={cn(
              'rounded-xl border-2 border-dashed p-3',
              over === POOL && 'border-brand-accent bg-brand-accent/5',
            )}
          >
            <h2 className="mb-2 text-xs font-bold tracking-widest text-brand uppercase">
              Sin asignar · usá "Agregar premios" en un bloque
            </h2>
            <div className="flex flex-wrap gap-1.5">{leftover}</div>
          </div>
        </div>

        <ul className="flex flex-col gap-4" aria-label="Bloques">
          {detail.bloques.map((block, index) => {
            const drawn = hasWinners(block);
            const partial = isPartial(block);
            const pendingIndex = pending.findIndex((item) => item.id === block.id);
            const previous = detail.bloques[index - 1];
            const canUp =
              !readOnly && !drawn && pendingIndex > 0 && !(previous && hasWinners(previous));
            const canDown =
              !readOnly && !drawn && pendingIndex >= 0 && pendingIndex < pending.length - 1;
            const droppable = !readOnly && !drawn;
            return (
              <li key={block.id}>
                <Card
                  data-testid="block-card"
                  data-block-id={block.id}
                  data-state={block.estado}
                  className={cn(
                    'gap-3 py-4',
                    block.siguiente && 'border-brand',
                    drawn && 'opacity-75',
                  )}
                >
                  <CardHeader className="flex flex-row flex-wrap items-center gap-2 px-4">
                    <CardTitle className="text-base">Bloque {block.numero}</CardTitle>
                    <span data-testid="block-count" className="text-sm text-muted-foreground">
                      {pluralize(block.lugares.length, 'premio', 'premios')}
                    </span>
                    <BlockBadge block={block} />
                    {block.modo !== 'completo' && (
                      <span
                        data-testid="block-mode-mark"
                        className="inline-flex items-center rounded-full border border-brand px-2.5 py-0.5 text-xs font-bold text-brand"
                      >
                        {BLOCK_MODE_LABELS[block.modo]}
                      </span>
                    )}
                    {!readOnly && drawn && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="ml-auto min-h-11 md:min-h-9"
                        disabled={!canAnnul || annul.isPending}
                        title={
                          canAnnul
                            ? 'Anula el sorteo del bloque: se borran sus ganadores'
                            : 'Abrí el sorteo para volver a sortear el bloque'
                        }
                        onClick={() => setAnnulling(block)}
                      >
                        <RotateCcw /> Volver a sortear el bloque
                      </Button>
                    )}
                    {!readOnly && !drawn && (
                      <span className="ml-auto flex items-center gap-1">
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          className="size-11"
                          aria-label={`Subir bloque ${block.numero}`}
                          disabled={!canUp}
                          onClick={() => swapPending(block, -1)}
                        >
                          <ChevronUp />
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          className="size-11"
                          aria-label={`Bajar bloque ${block.numero}`}
                          disabled={!canDown}
                          onClick={() => swapPending(block, 1)}
                        >
                          <ChevronDown />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="size-11"
                          aria-label={`Eliminar bloque ${block.numero}`}
                          title="Eliminar bloque (sus premios vuelven a Sin asignar)"
                          onClick={() =>
                            block.lugares.length === 0
                              ? deleteBlock.mutate(block.id, { onError: toastApiError })
                              : setDeletingBlock(block)
                          }
                        >
                          <Trash2 />
                        </Button>
                      </span>
                    )}
                  </CardHeader>
                  <CardContent className="px-4">
                    <div
                      data-testid="block-body"
                      data-over={over === block.id ? 'true' : undefined}
                      {...(droppable ? dropZone(block.id, block.id) : {})}
                      className={cn(
                        'flex min-h-14 flex-wrap items-center gap-1.5 rounded-lg border-2 border-dashed p-2',
                        over === block.id && 'border-brand-accent bg-brand-accent/5',
                        !droppable && 'border-transparent bg-muted/40',
                      )}
                    >
                      {block.lugares.length === 0 ? (
                        <span className="text-sm text-muted-foreground">
                          {drawn || readOnly ? 'Sin premios.' : 'Tocá un premio para moverlo aquí.'}
                        </span>
                      ) : drawn && block.ganadores.length > 0 ? (
                        [...block.ganadores]
                          .sort(
                            (a, b) =>
                              (order.get(a.premio.id) ?? 0) - (order.get(b.premio.id) ?? 0) ||
                              a.orden - b.orden,
                          )
                          .map((winner) => (
                            <WonChip
                              key={winner.orden}
                              premio={winner.premio.nombre}
                              nombre={winner.nombre}
                            />
                          ))
                      ) : (
                        block.lugares.map((slot) =>
                          chipOf(slot, 'block', drawn, () =>
                            move.mutate(
                              { slotId: slot.id, bloqueId: null },
                              { onError: toastApiError },
                            ),
                          ),
                        )
                      )}
                    </div>
                    {partial && (
                      <p
                        data-testid="block-remaining"
                        className="mt-2 text-sm text-muted-foreground"
                      >
                        Faltan{' '}
                        {pluralize(
                          block.lugares.length - block.ganadores.length,
                          'premio',
                          'premios',
                        )}{' '}
                        por sortear.
                      </p>
                    )}
                    {!readOnly && !drawn && (
                      <Button
                        type="button"
                        variant="outline"
                        className="mt-3 min-h-11 w-full border-brand text-brand sm:w-auto"
                        data-testid="add-prizes-button"
                        onClick={() => setAddingTo(block.id)}
                      >
                        <Plus /> Agregar premios
                      </Button>
                    )}
                    <BlockModeField
                      block={block}
                      closed={readOnly}
                      pending={setMode.isPending}
                      onChange={(modo) =>
                        setMode.mutate({ blockId: block.id, modo }, { onError: toastApiError })
                      }
                    />
                    {!drawn && block.modo === 'completo' && block.lugares.length > elegibles && (
                      <p
                        data-testid="block-warning"
                        className="mt-2 rounded-md border border-primary bg-primary/20 px-3 py-2 text-sm font-medium text-primary-foreground"
                      >
                        Hay {block.lugares.length} premios y solo {elegibles} participantes
                        elegibles.
                      </p>
                    )}
                  </CardContent>
                </Card>
              </li>
            );
          })}
          {!readOnly && (
            <li>
              <Button
                type="button"
                variant="outline"
                size="lg"
                className="w-full border-dashed"
                disabled={createBlock.isPending}
                onClick={() => createBlock.mutate(undefined, { onError: toastApiError })}
              >
                <Plus /> Nuevo bloque
              </Button>
            </li>
          )}
        </ul>
      </div>

      <AddPrizesDialog
        detail={detail}
        block={detail.bloques.find((block) => block.id === addingTo) ?? null}
        onClose={() => setAddingTo(null)}
      />
      <MoveSlotDialog
        premio={movingSlot ? nameOf(movingSlot) : null}
        currentBlockId={moving ? (findSlotBlock(detail, moving) ?? null) : null}
        bloques={detail.bloques}
        onClose={() => setMoving(null)}
        onPick={(target) => {
          const slotId = moving;
          setMoving(null);
          if (slotId) moveTo(slotId, target);
        }}
      />
      <ConfirmDialog
        open={deletingSlot !== null}
        title="Eliminar del inventario"
        description={
          prizeToDelete && prizeToDelete.cantidad > 1
            ? `¿Eliminar 1 "${prizeToDelete.nombre}" del inventario? La cantidad baja de ${prizeToDelete.cantidad} a ${prizeToDelete.cantidad - 1}.`
            : `Se elimina "${prizeToDelete?.nombre ?? ''}" del inventario.`
        }
        confirmLabel="Eliminar"
        onCancel={() => setDeletingSlot(null)}
        onConfirm={() => {
          const slotId = deletingSlot;
          setDeletingSlot(null);
          if (slotId) deleteSlot.mutate(slotId, { onError: toastApiError });
        }}
      />
      <ConfirmDialog
        open={annulling !== null}
        title={`Volver a sortear el Bloque ${annulling?.numero ?? ''}`}
        description={`¿Volver a sortear el Bloque ${annulling?.numero ?? ''}? Se borran sus ${annulling?.ganadores.length ?? 0} ganadores y vuelven a participar. No queda registro.`}
        confirmLabel="Volver a sortear"
        onCancel={() => setAnnulling(null)}
        onConfirm={() => {
          const block = annulling;
          setAnnulling(null);
          if (block) annul.mutate(block.id, { onError: toastApiError });
        }}
      />
      <ConfirmDialog
        open={deletingBlock !== null}
        title={`Eliminar el bloque ${deletingBlock?.numero ?? ''}`}
        description={`Sus ${deletingBlock?.lugares.length ?? 0} premios vuelven a Sin asignar.`}
        confirmLabel="Eliminar"
        onCancel={() => setDeletingBlock(null)}
        onConfirm={() => {
          const block = deletingBlock;
          setDeletingBlock(null);
          if (block) deleteBlock.mutate(block.id, { onError: toastApiError });
        }}
      />
    </div>
  );
}
