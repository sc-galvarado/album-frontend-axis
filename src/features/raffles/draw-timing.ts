/**
 * Ritmo de la tómbola. El resultado ya está guardado en el backend: esto solo decide cuánto tarda en
 * mostrarse. El bombo gira unos 4 s y después salen las bolas una tras otra; el tiempo que se le da
 * a cada bola baja con la cantidad para que un bloque grande no se haga eterno.
 */
export const SPIN_MS = 4_000;
/** Pausa entre que el bombo frena y sale la primera bola. */
export const SETTLE_MS = 400;
/** Lo que se reparte entre todas las bolas. */
export const BALLS_BUDGET_MS = 8_000;
export const MAX_BALL_GAP_MS = 800;
export const MIN_BALL_GAP_MS = 40;
/** Lo que se espera después de la última bola, antes de abrir la revelación. */
export const TAIL_MS = 500;
/** Con `prefers-reduced-motion` no hay giro: las bolas aparecen con un fundido corto. */
export const REDUCED_FADE_MS = 250;

/** Tiempo entre una bola y la siguiente. */
export function ballGap(total: number): number {
  const share = Math.floor(BALLS_BUDGET_MS / Math.max(1, total));
  return Math.max(MIN_BALL_GAP_MS, Math.min(MAX_BALL_GAP_MS, share));
}

/** Cuándo (desde que empieza la tómbola) sale la bola `index` (desde 0). */
export function ballOutAt(index: number, total: number, reduced: boolean): number {
  const lead = reduced ? 0 : SPIN_MS + SETTLE_MS;
  return lead + index * ballGap(total);
}

/** Cuándo termina la tómbola y se abre la revelación. */
export function drumEndsAt(total: number, reduced: boolean): number {
  const last = ballOutAt(Math.max(0, total - 1), total, reduced);
  return last + (reduced ? REDUCED_FADE_MS : 0) + TAIL_MS;
}

/** El número de boleto en 3 dígitos (`47` → `047`). */
export function ticketLabel(boleto: number): string {
  return String(boleto).padStart(3, '0');
}
