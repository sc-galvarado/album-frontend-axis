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

// --- Rodillo de dígitos (bloque 1 a 1) -------------------------------------------------------
/** Lo que dura el giro completo: frena el último rodillo a los 4 s. */
export const REEL_TOTAL_MS = 4_000;
/** Entre que frena un rodillo y el siguiente (de izquierda a derecha). */
export const REEL_STEP_MS = 700;
/** Cada cuánto cambian los dígitos de relleno de un rodillo que gira. */
export const REEL_TICK_MS = 70;
/** Después de frenar el último rodillo, antes de revelar el nombre. */
export const REEL_REVEAL_MS = 500;
/** Cantidad mínima de rodillos (#047 = 3). */
export const MIN_REELS = 3;

/** Cuándo (desde que empieza el giro) frena el rodillo `index` (desde 0) de `count`. */
export function reelStopAt(index: number, count: number, reduced: boolean): number {
  if (reduced) return 0;
  return Math.max(REEL_STEP_MS, REEL_TOTAL_MS - (count - 1 - index) * REEL_STEP_MS);
}

/** Cuándo termina el giro y se revela al ganador. */
export function reelsEndAt(count: number, reduced: boolean): number {
  return reelStopAt(count - 1, count, reduced) + (reduced ? 0 : REEL_REVEAL_MS);
}

/** Cuántos rodillos hacen falta: los dígitos del boleto más alto, y al menos 3. */
export function reelCount(maxTicket: number, ...tickets: number[]): number {
  return Math.max(MIN_REELS, ...[maxTicket, ...tickets].map((value) => String(value).length));
}

/** El boleto como dígitos, rellenado con ceros a `count` (`47`, 3 → `047`). */
export function ticketDigits(boleto: number, count: number): string[] {
  return String(boleto).padStart(count, '0').split('');
}
