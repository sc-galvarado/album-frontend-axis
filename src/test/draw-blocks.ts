import { fireEvent, screen } from '@testing-library/react';

const currentNumber = () =>
  Number(/\d+/.exec(screen.getByTestId('current-block').textContent ?? '')?.[0] ?? 0);

/**
 * Elige el bloque `n` como lo hace el Admin: con ↑/↓ (la tómbola no tiene lista de bloques). Solo
 * se llega a los bloques sorteados y al que está en turno.
 */
export function goToBlock(n: number): void {
  for (let guard = 0; guard < 20 && currentNumber() !== n; guard += 1) {
    fireEvent.keyDown(window, { key: currentNumber() > n ? 'ArrowUp' : 'ArrowDown' });
  }
}

/** El bloque elegido es el `n`. */
export function currentBlockIs(n: number): boolean {
  return currentNumber() === n;
}

/** Revisa el estado del bloque `n` ("Siguiente", "Pendiente", "Sorteado"…) y vuelve al que estaba elegido. */
export function blockState(n: number): string {
  const before = currentNumber();
  goToBlock(n);
  const text = screen.getByTestId('current-block-state').textContent ?? '';
  goToBlock(before);
  return text;
}

/**
 * Empieza un bloque nuevo: SORTEAR abre el aviso `Bloque N en turno` y `Sortear Bloque N` sortea.
 * Con el bloque ya anunciado (o a medias) un `Espacio` común sortea directo.
 */
export function startBlock(): void {
  fireEvent.keyDown(window, { key: ' ', code: 'Space' });
  fireEvent.click(screen.getByTestId('block-announce-confirm'));
}
