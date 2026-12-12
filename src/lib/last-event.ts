/** Clave de `localStorage` con el último evento que el Admin eligió en las pantallas de sorteos. */
export const LAST_EVENT_KEY = 'album-sorteos-evento';

/** El último evento elegido, o `null` (sin almacenamiento o sin valor). */
export function readLastEvent(): string | null {
  try {
    return localStorage.getItem(LAST_EVENT_KEY);
  } catch {
    return null;
  }
}

export function rememberLastEvent(eventoId: string): void {
  try {
    localStorage.setItem(LAST_EVENT_KEY, eventoId);
  } catch {
    // Sin almacenamiento (modo privado): no se recuerda y listo.
  }
}
