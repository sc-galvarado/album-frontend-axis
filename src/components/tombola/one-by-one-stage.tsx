import { Gift } from 'lucide-react';
import { useEffect, useState } from 'react';

import { REEL_TICK_MS } from '@/features/raffles/draw-timing';
import { sizeByLength } from '@/features/raffles/name-size';
import { cn } from '@/lib/utils';

interface ReelsProps {
  /** Cuántos rodillos (uno por dígito del boleto más alto). */
  count: number;
  /** Los dígitos del boleto ganador; `null` si todavía no hay tirada. */
  digits: string[] | null;
  /** Cuántos rodillos ya frenaron, de izquierda a derecha. */
  stopped: number;
  spinning: boolean;
  /** `row`: la versión chica de una fila de 5 a 5. */
  size?: 'lg' | 'row';
}

/**
 * Un rodillo por dígito del boleto, tipo tragamonedas. Los que giran muestran dígitos de relleno
 * (el único uso de `Math.random`: es decoración, el ganador ya lo eligió el backend); al frenar,
 * cada uno queda en el dígito del boleto ganador.
 */
export function DigitReels({ count, digits, stopped, spinning, size = 'lg' }: ReelsProps) {
  const row = size === 'row';
  const compact = row && count > 4;
  const [noise, setNoise] = useState<number[]>(() => Array.from({ length: count }, () => 0));

  useEffect(() => {
    if (!spinning) return undefined;
    const timer = window.setInterval(
      () => setNoise(Array.from({ length: count }, () => Math.floor(Math.random() * 10))),
      REEL_TICK_MS,
    );
    return () => window.clearInterval(timer);
  }, [spinning, count]);

  return (
    <div
      data-testid="reels"
      role="img"
      aria-label={digits ? `Boleto ${digits.join('')}` : 'Boleto'}
      className={cn(
        'flex items-center justify-center',
        row
          ? 'gap-2 group-data-[fluid=true]/stage:gap-1'
          : 'gap-5 group-data-[fluid=true]/stage:gap-2',
      )}
    >
      {Array.from({ length: count }, (_, index) => {
        const isSpinning = spinning && index >= stopped && digits !== null;
        const shown = isSpinning ? (noise[index] ?? 0) : Number(digits?.[index] ?? 0);
        return (
          <div
            key={index}
            data-testid="reel"
            data-state={digits === null ? 'idle' : isSpinning ? 'spinning' : 'stopped'}
            className={cn(
              'grid place-items-center overflow-hidden bg-brand-foreground leading-none font-black text-brand tabular-nums',
              row
                ? cn(
                    'h-[115px] rounded-2xl border-[5px] shadow-[inset_0_-6px_0_rgba(0,0,0,.12)] group-data-[fluid=true]/stage:h-[54px] group-data-[fluid=true]/stage:rounded-lg group-data-[fluid=true]/stage:border-[3px]',
                    compact
                      ? 'w-[77px] text-[72px] group-data-[fluid=true]/stage:w-[30px] group-data-[fluid=true]/stage:text-[32px]'
                      : 'w-[100px] text-[86px] group-data-[fluid=true]/stage:w-[38px] group-data-[fluid=true]/stage:text-[38px]',
                  )
                : 'h-[250px] w-[165px] rounded-3xl border-[6px] text-[190px] shadow-[inset_0_-12px_0_rgba(0,0,0,.12)] group-data-[fluid=true]/stage:h-[110px] group-data-[fluid=true]/stage:w-[72px] group-data-[fluid=true]/stage:rounded-2xl group-data-[fluid=true]/stage:border-4 group-data-[fluid=true]/stage:text-[78px]',
              isSpinning
                ? 'border-brand-accent'
                : row && digits === null
                  ? 'border-gris-uno'
                  : 'border-primary',
            )}
          >
            <span aria-hidden className={cn(isSpinning && 'blur-[3px]')}>
              {shown}
            </span>
          </div>
        );
      })}
    </div>
  );
}

/**
 * El centro de la tómbola con un bloque 1 a 1: `Premio 3 de 5` con el ícono de regalo, el rodillo
 * de dígitos y, al frenar el último, el premio (foto y nombre) junto con el ganador. El premio no
 * se muestra antes: `prize` llega `null` hasta entonces.
 */
export function OneByOneStage({
  label,
  prize,
  count,
  digits,
  stopped,
  spinning,
  revealed,
  note,
  reduced,
}: ReelsProps & {
  /** `Premio 3 de 5`; `null` si el bloque ya terminó o no tiene premios. */
  label: string | null;
  /** El premio de la tirada, solo una vez que frenó el rodillo. */
  prize: { nombre: string; fotoUrl: string | null } | null;
  revealed: { nombre: string; premio: string } | null;
  /** Aviso cuando no hay premio que mostrar (`Este bloque ya se sorteó`). */
  note: string | null;
  reduced: boolean;
}) {
  return (
    <div
      data-testid="one-by-one"
      className="flex h-full flex-col items-center justify-between gap-3 py-1 group-data-[fluid=true]/stage:gap-3 group-data-[fluid=true]/stage:py-2"
    >
      <div className="flex h-[130px] items-center gap-8 group-data-[fluid=true]/stage:h-auto group-data-[fluid=true]/stage:gap-3">
        {label ? (
          <>
            {prize?.fotoUrl ? (
              <img
                src={prize.fotoUrl}
                alt=""
                className="size-[110px] rounded-2xl border-4 border-primary object-cover group-data-[fluid=true]/stage:size-14"
              />
            ) : (
              <span
                aria-hidden
                className="grid size-[110px] place-items-center rounded-2xl border-4 border-primary bg-white/7 text-primary group-data-[fluid=true]/stage:size-14"
              >
                <Gift className="size-14 group-data-[fluid=true]/stage:size-7" />
              </span>
            )}
            <div className="text-left">
              <div
                data-testid="one-by-one-label"
                className="text-xl font-bold tracking-[0.3em] text-primary uppercase group-data-[fluid=true]/stage:text-xs"
              >
                {label}
              </div>
              {prize && (
                <div
                  data-testid="one-by-one-prize"
                  className="mt-1 max-w-[700px] text-[52px] leading-tight font-black uppercase group-data-[fluid=true]/stage:text-2xl"
                >
                  {prize.nombre}
                </div>
              )}
            </div>
          </>
        ) : (
          <p className="text-3xl font-black tracking-wider uppercase group-data-[fluid=true]/stage:text-lg">
            {note}
          </p>
        )}
      </div>

      <DigitReels count={count} digits={digits} stopped={stopped} spinning={spinning} />

      <div className="h-[190px] w-full text-center group-data-[fluid=true]/stage:h-auto group-data-[fluid=true]/stage:min-h-14">
        {revealed && (
          <div
            data-testid="one-by-one-winner"
            className={cn(!reduced && 'animate-in duration-500 zoom-in-90')}
          >
            <div
              data-testid="one-by-one-winner-name"
              className={cn(
                'line-clamp-2 leading-[1.05] font-black tracking-wide text-balance uppercase group-data-[fluid=true]/stage:text-3xl',
                sizeByLength(
                  revealed.nombre,
                  [
                    [22, 'text-[64px]'],
                    [32, 'text-[52px]'],
                  ],
                  'text-[42px]',
                ),
              )}
            >
              {revealed.nombre}
            </div>
            <div className="mt-2 text-[34px] font-bold text-primary group-data-[fluid=true]/stage:mt-3 group-data-[fluid=true]/stage:text-lg">
              {revealed.premio}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
