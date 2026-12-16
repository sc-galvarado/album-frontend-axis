import { DigitReels } from '@/components/tombola/one-by-one-stage';
import { sizeByLength } from '@/features/raffles/name-size';
import { cn } from '@/lib/utils';

/** Lo que muestra una fila de la tirada: sus rodillos y, al frenar, el ganador con su premio. */
export interface FiveRowView {
  /** Los dígitos del boleto ganador; `null` si todavía no hay tirada. */
  digits: string[] | null;
  /** Cuántos rodillos de la fila ya frenaron, de izquierda a derecha. */
  stopped: number;
  spinning: boolean;
  /** El nombre y el premio, recién cuando la fila frena; antes no hay ni rastro del premio. */
  revealed: { nombre: string; premio: string } | null;
}

/**
 * El centro de la tómbola con un bloque 5 a 5: `Tirada 2 de 3` y una fila de rodillos por ganador
 * de la tirada. Cada fila tiene sus rodillos de dígitos y, a la derecha, el lugar donde aparecen el
 * nombre y el premio. Los premios no se muestran antes de sortear.
 */
export function FiveByFiveStage({
  label,
  rows,
  count,
  note,
  reduced,
}: {
  /** `Tirada 2 de 3`; `null` si el bloque ya terminó. */
  label: string | null;
  rows: FiveRowView[];
  /** Cuántos rodillos (uno por dígito del boleto más alto). */
  count: number;
  /** Aviso cuando no hay filas que mostrar (`Este bloque ya se sorteó`). */
  note: string | null;
  reduced: boolean;
}) {
  return (
    <div
      data-testid="five-by-five"
      className="flex h-full flex-col gap-2 py-0 group-data-[fluid=true]/stage:gap-2 group-data-[fluid=true]/stage:py-1"
    >
      <div className="h-8 text-center group-data-[fluid=true]/stage:h-auto">
        {label ? (
          <span
            data-testid="five-round-label"
            className="text-2xl font-bold tracking-[0.3em] text-primary uppercase group-data-[fluid=true]/stage:text-xs"
          >
            {label}
          </span>
        ) : (
          <span className="text-3xl font-black tracking-wider uppercase group-data-[fluid=true]/stage:text-lg">
            {note}
          </span>
        )}
      </div>

      <ol
        aria-label="Filas de la tirada"
        className="flex flex-1 flex-col justify-center gap-1.5 group-data-[fluid=true]/stage:justify-start group-data-[fluid=true]/stage:gap-1.5"
      >
        {rows.map((row, index) => (
          <li
            key={index}
            data-testid="five-row"
            data-state={row.revealed ? 'revealed' : row.spinning ? 'spinning' : 'idle'}
            className="flex items-center gap-7 group-data-[fluid=true]/stage:gap-2"
          >
            <DigitReels
              size="row"
              count={count}
              digits={row.digits}
              stopped={row.stopped}
              spinning={row.spinning}
            />
            <div
              data-testid="five-slot"
              className={cn(
                'flex h-[115px] min-w-0 flex-1 flex-col justify-center rounded-2xl border-2 px-8 group-data-[fluid=true]/stage:h-auto group-data-[fluid=true]/stage:min-h-[54px] group-data-[fluid=true]/stage:rounded-lg group-data-[fluid=true]/stage:px-2.5',
                row.revealed
                  ? 'border-primary bg-primary text-brand shadow-[0_10px_26px_rgba(0,0,0,.35)]'
                  : 'border-dashed border-white/25 bg-white/8 text-gris-uno',
                row.revealed && !reduced && 'animate-in duration-500 zoom-in-95',
              )}
            >
              {row.revealed ? (
                <>
                  <span
                    data-testid="five-winner-name"
                    className={cn(
                      'line-clamp-2 leading-[1.05] font-black group-data-[fluid=true]/stage:text-sm',
                      sizeByLength(row.revealed.nombre, [[24, 'text-[48px]']], 'text-[30px]'),
                    )}
                  >
                    {row.revealed.nombre}
                  </span>
                  <span
                    data-testid="five-winner-prize"
                    className="truncate text-[30px] leading-tight font-semibold group-data-[fluid=true]/stage:text-xs"
                  >
                    {row.revealed.premio}
                  </span>
                </>
              ) : (
                <span
                  aria-hidden
                  className="text-3xl tracking-[0.2em] opacity-60 group-data-[fluid=true]/stage:text-base"
                >
                  · · ·
                </span>
              )}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
