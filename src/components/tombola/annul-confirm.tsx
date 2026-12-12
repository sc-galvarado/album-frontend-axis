import { useEffect, useRef } from 'react';

/**
 * Confirmación de "Volver a sortear el bloque", dentro del escenario (un diálogo común se pintaría fuera de la
 * pantalla completa). Toma el foco en **Cancelar**: `Espacio` y `Enter` sobre ese botón cancelan, y
 * para confirmar hace falta un click (o `Enter` sobre "Volver a sortear el bloque" después de un Tab).
 */
export function AnnulConfirm({
  numero,
  ganadores,
  busy,
  onConfirm,
  onCancel,
}: {
  numero: number;
  ganadores: number;
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const cancel = useRef<HTMLButtonElement>(null);
  const confirm = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    cancel.current?.focus();
  }, []);

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      onCancel();
    } else if (event.key === 'Tab') {
      // El foco se queda dentro de la confirmación.
      event.preventDefault();
      (document.activeElement === cancel.current ? confirm : cancel).current?.focus();
    }
  };

  const premios = ganadores === 1 ? '1 ganador' : `${ganadores} ganadores`;

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="annul-title"
      data-testid="annul-confirm"
      onKeyDown={onKeyDown}
      className="absolute inset-0 z-30 grid place-items-center bg-noche/80 group-data-[fluid=true]/stage:items-start group-data-[fluid=true]/stage:p-3"
    >
      <div className="w-[1100px] rounded-3xl border-4 border-primary bg-brand p-12 text-center shadow-2xl group-data-[fluid=true]/stage:w-full group-data-[fluid=true]/stage:p-5">
        <h2
          id="annul-title"
          className="text-[44px] leading-tight font-black uppercase group-data-[fluid=true]/stage:text-xl"
        >
          ¿Volver a sortear el Bloque {numero}?
        </h2>
        <p className="mt-4 text-[30px] leading-snug text-gris-uno group-data-[fluid=true]/stage:text-base">
          Se borran sus {premios} y vuelven a participar. No queda registro.
        </p>
        <div className="mt-10 flex justify-center gap-6 group-data-[fluid=true]/stage:mt-5 group-data-[fluid=true]/stage:flex-col">
          <button
            ref={cancel}
            type="button"
            onClick={onCancel}
            className="h-20 rounded-full border-2 border-brand-foreground px-12 text-[28px] font-bold text-brand-foreground outline-none focus-visible:ring-4 focus-visible:ring-primary group-data-[fluid=true]/stage:h-12 group-data-[fluid=true]/stage:text-lg"
          >
            Cancelar
          </button>
          <button
            ref={confirm}
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className="h-20 rounded-full bg-destructive px-12 text-[28px] font-bold text-destructive-foreground outline-none focus-visible:ring-4 focus-visible:ring-primary disabled:opacity-60 group-data-[fluid=true]/stage:h-12 group-data-[fluid=true]/stage:text-lg"
          >
            Volver a sortear
          </button>
        </div>
      </div>
    </div>
  );
}
