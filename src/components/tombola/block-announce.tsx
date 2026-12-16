import { useEffect, useRef } from 'react';

import { cn } from '@/lib/utils';

/** Atributo del botón `Todavía no`: el teclado de la pantalla lo reconoce por él. */
export const ANNOUNCE_CANCEL_ATTR = 'data-announce-cancel';

/**
 * Aviso `Bloque N en turno`, dentro del escenario (un diálogo común se pintaría fuera de la
 * pantalla completa). Antes de la primera tirada de un bloque. No dice ningún premio: solo el
 * juego y cuántos son. Toma el foco en `Sortear Bloque N`; el teclado (Espacio, Enter y Esc)
 * lo maneja la pantalla, y aquí solo se mantiene el foco dentro con Tab.
 */
export function BlockAnnounce({
  numero,
  summary,
  reduced,
  onConfirm,
  onCancel,
}: {
  numero: number;
  /** `Sorteo 1 a 1 · 10 premios`. */
  summary: string;
  reduced: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const confirm = useRef<HTMLButtonElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    confirm.current?.focus();
  }, []);

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key !== 'Tab') return;
    // El foco se queda dentro del aviso.
    event.preventDefault();
    (document.activeElement === confirm.current ? cancel : confirm).current?.focus();
  };

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="announce-title"
      data-testid="block-announce"
      onKeyDown={onKeyDown}
      className={cn(
        'absolute inset-0 z-30 grid place-items-center bg-noche/80 group-data-[fluid=true]/stage:items-start group-data-[fluid=true]/stage:p-3',
        !reduced && 'animate-in duration-300 fade-in',
      )}
    >
      <div className="w-[1100px] rounded-3xl border-4 border-primary bg-brand p-12 text-center shadow-2xl group-data-[fluid=true]/stage:w-full group-data-[fluid=true]/stage:p-5">
        <p className="text-[26px] font-bold tracking-[0.3em] text-primary uppercase group-data-[fluid=true]/stage:text-xs">
          En turno
        </p>
        <h2
          id="announce-title"
          className="mt-2 text-[120px] leading-none font-black tracking-wide uppercase group-data-[fluid=true]/stage:text-5xl"
        >
          Bloque {numero}
        </h2>
        <p
          data-testid="block-announce-summary"
          className="mt-5 text-[32px] leading-snug text-gris-uno group-data-[fluid=true]/stage:text-base"
        >
          {summary}
        </p>
        <div className="mt-10 flex justify-center gap-6 group-data-[fluid=true]/stage:mt-5 group-data-[fluid=true]/stage:flex-col">
          <button
            ref={confirm}
            type="button"
            data-testid="block-announce-confirm"
            onClick={onConfirm}
            className="h-20 rounded-full bg-primary px-14 text-[30px] font-black tracking-wider text-primary-foreground uppercase outline-none focus-visible:ring-4 focus-visible:ring-ring group-data-[fluid=true]/stage:h-14 group-data-[fluid=true]/stage:min-h-11 group-data-[fluid=true]/stage:px-0 group-data-[fluid=true]/stage:text-lg"
          >
            Sortear Bloque {numero}
          </button>
          <button
            ref={cancel}
            type="button"
            {...{ [ANNOUNCE_CANCEL_ATTR]: '' }}
            onClick={onCancel}
            className="h-20 rounded-full border-2 border-brand-foreground px-12 text-[28px] font-bold text-brand-foreground outline-none focus-visible:ring-4 focus-visible:ring-primary group-data-[fluid=true]/stage:h-12 group-data-[fluid=true]/stage:min-h-11 group-data-[fluid=true]/stage:px-0 group-data-[fluid=true]/stage:text-lg"
          >
            Todavía no
          </button>
        </div>
      </div>
    </div>
  );
}
