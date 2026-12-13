import { ticketLabel } from '@/features/raffles/draw-timing';
import { blockPrizeCount, isInProgress, summarizePrizes } from '@/features/raffles/draw-screen';
import { pluralize } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { BloqueTombola, Ganador } from '@/types/raffles/raffles.type';

import { Kbd } from '@/components/tombola/reveal-overlay';

const BLOCK_MARK = {
  'en-curso': 'En curso',
  siguiente: 'Siguiente',
  pendiente: 'Pendiente',
  sorteado: 'Sorteado',
} as const;

/** Los bloques (izquierda): estado, cantidad y premios; `↑ ↓` o un click eligen el bloque. */
export function BlocksPanel({
  blocks,
  selectedId,
  locked,
  onSelect,
}: {
  blocks: BloqueTombola[];
  selectedId: string | null;
  locked: boolean;
  onSelect: (id: string) => void;
}) {
  return (
    <aside className="flex min-h-0 flex-col rounded-2xl border border-white/10 bg-white/6 p-6 group-data-[fluid=true]/stage:p-3.5">
      <h2 className="text-[22px] font-black tracking-wider uppercase group-data-[fluid=true]/stage:text-base">
        Bloques
      </h2>
      <div className="mt-1.5 mb-4 text-sm tracking-wider text-gris-uno group-data-[fluid=true]/stage:mb-2.5 group-data-[fluid=true]/stage:text-xs">
        <Kbd>↑</Kbd> <Kbd>↓</Kbd> para elegir
      </div>
      <ul
        aria-label="Bloques"
        className="flex flex-col gap-2.5 overflow-auto group-data-[fluid=true]/stage:snap-x group-data-[fluid=true]/stage:snap-mandatory group-data-[fluid=true]/stage:flex-row group-data-[fluid=true]/stage:pb-1"
      >
        {blocks.map((block) => {
          const kind =
            block.estado === 'sorteado'
              ? 'sorteado'
              : isInProgress(block)
                ? 'en-curso'
                : block.siguiente
                  ? 'siguiente'
                  : 'pendiente';
          const selected = block.id === selectedId;
          return (
            <li key={block.id} className="group-data-[fluid=true]/stage:snap-start">
              <button
                type="button"
                data-testid="draw-block"
                data-state={kind}
                aria-current={selected ? 'true' : undefined}
                disabled={locked}
                onClick={(event) => {
                  event.currentTarget.blur();
                  onSelect(block.id);
                }}
                className={cn(
                  'grid w-full grid-cols-[1fr_auto] items-center gap-x-2.5 gap-y-1 rounded-xl border-2 border-transparent bg-white/7 px-4 py-3.5 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring disabled:cursor-default group-data-[fluid=true]/stage:min-h-11 group-data-[fluid=true]/stage:min-w-52 group-data-[fluid=true]/stage:px-3 group-data-[fluid=true]/stage:py-2.5',
                  kind === 'sorteado' && 'opacity-50',
                  selected && 'border-primary bg-primary text-primary-foreground opacity-100',
                )}
              >
                <span className="text-xl font-black tracking-wide uppercase group-data-[fluid=true]/stage:text-base">
                  Bloque {block.numero}
                </span>
                <span
                  className={cn(
                    'text-xs tracking-widest uppercase',
                    selected ? 'text-secondary' : 'text-gris-uno',
                    kind === 'sorteado' && !selected && 'text-brand-accent',
                  )}
                >
                  {kind === 'sorteado' ? '✓ ' : ''}
                  {BLOCK_MARK[kind]}
                  {kind === 'en-curso'
                    ? ` · ${block.ganadores.length} de ${blockPrizeCount(block)}`
                    : ''}
                </span>
                <span
                  className={cn(
                    'col-span-full truncate text-sm tracking-wide group-data-[fluid=true]/stage:text-xs',
                    selected ? 'text-secondary' : 'text-gris-uno',
                  )}
                >
                  {block.unoAUno ? '1 a 1 · ' : ''}
                  {pluralize(blockPrizeCount(block), 'premio', 'premios')}
                  {block.premios.length > 0 || block.ganadores.length > 0
                    ? ` · ${summarizePrizes(block)}`
                    : ''}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </aside>
  );
}

/**
 * Los ganadores (derecha): la bola con el número y el premio. Mientras sale la tómbola no se ve
 * el nombre (`hidden`); en la revelación se va mostrando hasta `revealedUpTo`.
 */
export function WinnersPanel({
  title,
  hint,
  winners,
  revealedUpTo,
  empty,
}: {
  title: string;
  hint: string;
  winners: Ganador[];
  /** Posición (desde 0) del último ganador cuyo nombre se muestra; `-1`: ninguno. */
  revealedUpTo: number;
  empty: string;
}) {
  return (
    <aside className="flex min-h-0 flex-col rounded-2xl border border-white/10 bg-white/6 p-6 group-data-[fluid=true]/stage:p-3.5">
      <h2 className="text-[22px] font-black tracking-wider uppercase group-data-[fluid=true]/stage:text-base">
        {title}
      </h2>
      <div className="mt-1.5 mb-4 text-sm tracking-wider text-gris-uno group-data-[fluid=true]/stage:mb-2.5 group-data-[fluid=true]/stage:text-xs">
        {hint}
      </div>
      {winners.length === 0 ? (
        <p className="text-[15px] leading-normal text-gris-uno">{empty}</p>
      ) : (
        <ul
          aria-label="Ganadores"
          data-testid="winners"
          className="flex flex-col gap-2 overflow-auto"
        >
          {winners.map((winner, position) => (
            <li
              key={winner.orden}
              data-testid="winner-row"
              className="grid animate-in grid-cols-[52px_1fr] items-center gap-x-3 gap-y-0.5 rounded-xl bg-white/7 px-3 py-2 duration-500 zoom-in-90 group-data-[fluid=true]/stage:grid-cols-[42px_1fr] group-data-[fluid=true]/stage:px-2.5 group-data-[fluid=true]/stage:py-1.5"
            >
              <span className="row-span-2 grid size-12 place-items-center rounded-full bg-primary text-base font-black text-primary-foreground group-data-[fluid=true]/stage:size-[38px] group-data-[fluid=true]/stage:text-[13px]">
                {ticketLabel(winner.boleto)}
              </span>
              <span
                data-testid="winner-name"
                className="truncate text-xl font-bold group-data-[fluid=true]/stage:text-base"
              >
                {position <= revealedUpTo ? winner.nombre : '¿ ? ?'}
              </span>
              <span className="text-sm text-primary">{winner.premio.nombre}</span>
            </li>
          ))}
        </ul>
      )}
    </aside>
  );
}
