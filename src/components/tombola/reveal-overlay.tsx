import { Gift } from 'lucide-react';
import { useEffect, useRef } from 'react';

import { ticketLabel } from '@/features/raffles/draw-timing';
import { sizeByLength } from '@/features/raffles/name-size';
import { cn } from '@/lib/utils';
import type { Ganador } from '@/types/raffles/raffles.type';

/**
 * La revelación de a uno: la bola, el nombre y el premio del ganador actual, la lista del bloque
 * (los revelados con su nombre, el actual resaltado y los que faltan con `?`) y el contador.
 * Es solo presentación: avanzar y retroceder lo decide la pantalla (teclado o click).
 */
export function RevealOverlay({
  numero,
  winners,
  index,
  reduced,
  onAdvance,
}: {
  numero: number;
  winners: Ganador[];
  index: number;
  reduced: boolean;
  onAdvance: () => void;
}) {
  const list = useRef<HTMLUListElement>(null);
  const current = winners[index];

  // La fila actual se desplaza sola a la vista al avanzar o retroceder.
  useEffect(() => {
    const row = list.current?.querySelector('[data-state="current"]');
    if (row && typeof row.scrollIntoView === 'function') {
      row.scrollIntoView({ block: 'nearest', behavior: reduced ? 'auto' : 'smooth' });
    }
  }, [index, reduced]);

  if (!current) return null;
  const last = index === winners.length - 1;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Ganadores del bloque ${numero}`}
      data-testid="reveal"
      onClick={onAdvance}
      className="absolute inset-0 z-20 grid place-items-center overflow-auto bg-brand/85 group-data-[fluid=true]/stage:items-start group-data-[fluid=true]/stage:p-3"
    >
      <div
        className={cn(
          'flex h-[900px] w-[1760px] flex-col rounded-[28px] border-4 border-primary bg-brand p-[44px_52px] shadow-2xl',
          'group-data-[fluid=true]/stage:h-auto group-data-[fluid=true]/stage:w-full group-data-[fluid=true]/stage:rounded-2xl group-data-[fluid=true]/stage:p-4',
        )}
      >
        <div className="mb-7 flex items-end justify-between group-data-[fluid=true]/stage:mb-3">
          <div>
            <div className="text-xl font-bold tracking-[0.3em] text-primary uppercase group-data-[fluid=true]/stage:text-xs">
              ¡Felicidades!
            </div>
            <h2 className="mt-2 text-[56px] leading-none font-black tracking-wide uppercase group-data-[fluid=true]/stage:text-[22px]">
              Ganadores · Bloque {numero}
            </h2>
          </div>
          <div className="text-right">
            <b
              data-testid="reveal-count"
              className="block text-[56px] leading-none font-black group-data-[fluid=true]/stage:text-[26px]"
            >
              {index + 1} de {winners.length}
            </b>
            <span className="text-lg tracking-wider text-gris-uno group-data-[fluid=true]/stage:text-xs">
              ganador
            </span>
          </div>
        </div>

        <div className="grid min-h-0 flex-1 grid-cols-[1fr_600px] grid-rows-[minmax(0,1fr)] gap-10 group-data-[fluid=true]/stage:flex group-data-[fluid=true]/stage:flex-col group-data-[fluid=true]/stage:gap-3.5">
          <div
            key={index}
            className={cn(
              'flex flex-col items-center justify-center rounded-3xl bg-white/6 p-10 text-center group-data-[fluid=true]/stage:p-5',
              !reduced && 'animate-in zoom-in-90 duration-500',
            )}
          >
            <div
              data-testid="reveal-ball"
              className="grid size-[200px] place-items-center rounded-full bg-primary text-[76px] font-black text-primary-foreground shadow-[inset_0_-10px_0_rgba(0,0,0,.15)] group-data-[fluid=true]/stage:size-[110px] group-data-[fluid=true]/stage:text-[40px]"
            >
              {ticketLabel(current.boleto)}
            </div>
            <div
              data-testid="reveal-name"
              className={cn(
                'mt-[34px] mb-[26px] line-clamp-3 max-w-full leading-[1.05] font-black tracking-wide text-balance uppercase group-data-[fluid=true]/stage:my-4 group-data-[fluid=true]/stage:text-[34px]',
                sizeByLength(
                  current.nombre,
                  [
                    [14, 'text-[84px]'],
                    [24, 'text-[64px]'],
                    [36, 'text-[52px]'],
                  ],
                  'text-[42px]',
                ),
              )}
            >
              {current.nombre}
            </div>
            <div
              data-testid="reveal-prize"
              className="inline-flex items-center gap-3.5 rounded-full bg-primary px-[30px] py-3.5 text-[34px] font-bold tracking-wider text-primary-foreground group-data-[fluid=true]/stage:px-4 group-data-[fluid=true]/stage:py-2.5 group-data-[fluid=true]/stage:text-lg"
            >
              {current.premio.fotoUrl ? (
                <img
                  src={current.premio.fotoUrl}
                  alt=""
                  className="size-12 rounded-full object-cover group-data-[fluid=true]/stage:size-8"
                />
              ) : (
                <Gift className="size-8 group-data-[fluid=true]/stage:size-5" aria-hidden />
              )}
              {current.premio.nombre}
            </div>
          </div>

          <ul
            ref={list}
            aria-label="Ganadores del bloque"
            className="flex min-h-0 flex-col gap-2 overflow-y-auto pr-2 [scrollbar-color:var(--color-primary)_transparent] [scrollbar-width:thin] group-data-[fluid=true]/stage:overflow-visible group-data-[fluid=true]/stage:pr-0"
          >
            {winners.map((winner, position) => {
              const waiting = position > index;
              return (
                <li
                  key={winner.orden}
                  data-testid="reveal-row"
                  data-state={waiting ? 'wait' : position === index ? 'current' : 'seen'}
                  className={cn(
                    'grid grid-cols-[54px_1fr] items-center gap-x-3.5 rounded-2xl border-2 border-transparent bg-white/6 px-3.5 py-2 group-data-[fluid=true]/stage:grid-cols-[42px_1fr] group-data-[fluid=true]/stage:px-2.5 group-data-[fluid=true]/stage:py-1.5',
                    waiting && 'opacity-35',
                    position === index && 'border-primary bg-primary/15',
                  )}
                >
                  <span
                    className={cn(
                      'row-span-2 grid size-[50px] place-items-center rounded-full text-[17px] font-black group-data-[fluid=true]/stage:size-[38px] group-data-[fluid=true]/stage:text-[13px]',
                      waiting
                        ? 'bg-white/15 text-brand-foreground'
                        : 'bg-primary text-primary-foreground',
                    )}
                  >
                    {waiting ? '?' : ticketLabel(winner.boleto)}
                  </span>
                  <span className="truncate text-[22px] font-bold group-data-[fluid=true]/stage:text-base">
                    {waiting ? `Ganador ${position + 1}` : winner.nombre}
                  </span>
                  <span className="text-base text-primary group-data-[fluid=true]/stage:text-[13px]">
                    {winner.premio.nombre}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>

        <div className="mt-5 flex items-center justify-between text-lg tracking-wider text-gris-uno group-data-[fluid=true]/stage:mt-3 group-data-[fluid=true]/stage:flex-col group-data-[fluid=true]/stage:gap-3 group-data-[fluid=true]/stage:text-sm">
          <span className="flex gap-2" aria-hidden>
            {winners.map((winner, position) => (
              <i
                key={winner.orden}
                className={cn(
                  'size-3.5 rounded-full',
                  position <= index ? 'bg-primary' : 'bg-white/20',
                )}
              />
            ))}
          </span>
          <span className="group-data-[fluid=true]/stage:hidden">
            {last ? (
              <>
                <Kbd>Espacio</Kbd> para terminar · <Kbd>←</Kbd> anterior
              </>
            ) : (
              <>
                <Kbd>Espacio</Kbd> o <Kbd>→</Kbd> siguiente ganador · <Kbd>←</Kbd> anterior
              </>
            )}
          </span>
          <span className="hidden group-data-[fluid=true]/stage:inline">
            {last ? 'Tocá para terminar' : 'Tocá para ver al siguiente'}
          </span>
        </div>
      </div>
    </div>
  );
}

export function Kbd({ children }: { children: string }) {
  return (
    <kbd className="inline-block min-w-6 rounded-md border-b-2 border-black/35 bg-white/15 px-1.5 text-center text-[0.8em] text-brand-foreground">
      {children}
    </kbd>
  );
}
