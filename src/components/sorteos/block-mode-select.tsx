import { BLOCK_MODES, BLOCK_MODE_LABELS } from '@/schemas/raffles/raffles.schema';
import { cn } from '@/lib/utils';
import type { ModoBloque } from '@/types/raffles/raffles.type';

/**
 * Control segmentado de modo (Completo · 1 a 1 · 5 a 5), con 44 px de área táctil. El elegido va en
 * azul UNO con texto blanco (nunca blanco sobre amarillo ni sobre azul acento).
 */
export function BlockModeSelect({
  value,
  onChange,
  disabled = false,
  label,
  describedBy,
  testId,
  className,
}: {
  value: ModoBloque;
  onChange: (modo: ModoBloque) => void;
  disabled?: boolean;
  /** Nombre accesible del grupo (`Cómo se sortea el bloque 2`). */
  label: string;
  describedBy?: string;
  testId?: string;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      aria-describedby={describedBy}
      data-testid={testId}
      className={cn(
        'inline-flex w-full max-w-full rounded-lg border border-input bg-background p-0.5 sm:w-auto',
        disabled && 'opacity-60',
        className,
      )}
    >
      {BLOCK_MODES.map((modo) => {
        const selected = modo === value;
        return (
          <button
            key={modo}
            type="button"
            aria-pressed={selected}
            disabled={disabled}
            data-mode={modo}
            onClick={() => {
              if (!selected) onChange(modo);
            }}
            className={cn(
              'min-h-11 flex-1 rounded-md px-3 text-sm font-bold whitespace-nowrap outline-none focus-visible:ring-[3px] focus-visible:ring-ring/60 disabled:cursor-not-allowed sm:flex-none sm:px-4',
              selected
                ? 'bg-brand text-brand-foreground'
                : 'bg-transparent text-muted-foreground hover:text-foreground',
            )}
          >
            {BLOCK_MODE_LABELS[modo]}
          </button>
        );
      })}
    </div>
  );
}
