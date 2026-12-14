import { fireEvent, screen } from '@testing-library/react';

const currentNumber = () =>
  Number(/\d+/.exec(screen.getByTestId('current-block').textContent ?? '')?.[0] ?? 0);

/** Elige el bloque `n` como lo hace el Admin: con ↑/↓ (la tómbola no tiene lista de bloques). */
export function goToBlock(n: number): void {
  for (let guard = 0; guard < 20 && currentNumber() !== n; guard += 1) {
    fireEvent.keyDown(window, { key: 'ArrowDown' });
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
