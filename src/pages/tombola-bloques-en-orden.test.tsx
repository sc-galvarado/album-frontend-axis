import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { setMockSession } from '@/mocks/handlers/auth.handlers';
import { MOCK_EVENT_ID } from '@/mocks/handlers/event-participants.handlers';
import {
  drawRequests,
  seedBlock,
  seedPrize,
  seedRaffle,
  setMockElegibles,
} from '@/mocks/handlers/raffles.handlers';
import { currentBlockIs } from '@/test/draw-blocks';
import { renderApp } from '@/test/render-app';

const SPACE = { key: ' ', code: 'Space' } as const;
const press = (init: KeyboardEventInit) => fireEvent.keyDown(window, init);
const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

/** Bloques 1 y 2 sorteados, 3 en turno y 4 pendiente (más uno vacío al final). */
function setup(options: { drawn?: number; empty?: boolean } = {}) {
  const sorteo = seedRaffle(MOCK_EVENT_ID, { nombre: 'Sorteo de cierre', estado: 'abierto' });
  const termo = seedPrize(sorteo.id, 'Termo UNO', 6);
  const drawn = options.drawn ?? 2;
  for (let index = 0; index < 4; index += 1) {
    seedBlock(sorteo.id, {
      estado: index < drawn ? 'sorteado' : 'pendiente',
      lugares: [[termo.id, 1]],
    });
  }
  if (options.empty) seedBlock(sorteo.id);
  return sorteo;
}

async function openDraw(raffleId: string) {
  renderApp(`/tombola/${raffleId}`);
  await screen.findByTestId('draw-root');
  vi.useFakeTimers({
    shouldAdvanceTime: true,
    toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance'],
  });
}

const reason = () => screen.queryByTestId('draw-disabled-reason');

describe('/tombola/$sorteoId: bloques en orden', () => {
  beforeEach(() => {
    setMockSession(true);
    setMockElegibles(87);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('al abrir con los bloques 1 y 2 sorteados, queda elegido el 3 (en turno)', async () => {
    await openDraw(setup().id);
    expect(currentBlockIs(3)).toBe(true);
    expect(screen.getByTestId('current-block-state')).toHaveTextContent('Siguiente');
    expect(screen.getByText('↑', { selector: 'kbd' }).parentElement).toHaveTextContent(
      'ver bloques sorteados',
    );
  });

  it('las ayudas van debajo del botón SORTEAR, en una fila aparte', async () => {
    await openDraw(setup().id);
    const button = screen.getByTestId('draw-button');
    const hints = screen.getByTestId('draw-hints');
    expect(button.compareDocumentPosition(hints) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(hints).not.toContainElement(button);
    expect(hints).toHaveTextContent('Espacio');
    expect(hints).toHaveTextContent('ver bloques sorteados');
  });

  it('↓ desde el bloque en turno no se mueve: nunca se llega al 4', async () => {
    await openDraw(setup().id);
    press({ key: 'ArrowDown' });
    press({ key: 'ArrowDown' });
    expect(currentBlockIs(3)).toBe(true);
  });

  it('↑ va al 2 y al 1 con SORTEAR deshabilitado y el motivo; ↓ vuelve al 3', async () => {
    await openDraw(setup().id);
    press({ key: 'ArrowUp' });
    expect(currentBlockIs(2)).toBe(true);
    expect(screen.getByTestId('draw-button')).toBeDisabled();
    expect(reason()).toHaveTextContent('Este bloque ya se sorteó · ↓ vuelve al Bloque 3');
    press({ key: 'ArrowUp' });
    expect(currentBlockIs(1)).toBe(true);
    press({ key: 'ArrowUp' }); // no pasa del primero
    expect(currentBlockIs(1)).toBe(true);
    press(SPACE);
    expect(drawRequests).toHaveLength(0);
    expect(screen.queryByTestId('block-announce')).not.toBeInTheDocument();
    press({ key: 'ArrowDown' });
    press({ key: 'ArrowDown' });
    expect(currentBlockIs(3)).toBe(true);
    expect(reason()).not.toBeInTheDocument();
  });

  it('↑ saltea un bloque sin ganadores', async () => {
    const sorteo = seedRaffle(MOCK_EVENT_ID, { nombre: 'Sorteo', estado: 'abierto' });
    const termo = seedPrize(sorteo.id, 'Termo UNO', 3);
    seedBlock(sorteo.id, { estado: 'sorteado', lugares: [[termo.id, 1]] });
    seedBlock(sorteo.id, { estado: 'sorteado' }); // sorteado sin lugares: sin ganadores
    seedBlock(sorteo.id, { lugares: [[termo.id, 2]] });
    await openDraw(sorteo.id);
    expect(currentBlockIs(3)).toBe(true);
    press({ key: 'ArrowUp' });
    expect(currentBlockIs(1)).toBe(true);
  });

  it('un bloque vacío en turno se saltea: el turno es el primero con premios', async () => {
    const sorteo = seedRaffle(MOCK_EVENT_ID, { nombre: 'Sorteo', estado: 'abierto' });
    const termo = seedPrize(sorteo.id, 'Termo UNO', 2);
    seedBlock(sorteo.id); // vacío
    seedBlock(sorteo.id, { lugares: [[termo.id, 2]] });
    await openDraw(sorteo.id);
    expect(currentBlockIs(2)).toBe(true);
  });

  it('volver con ↓ al bloque en turno ya anunciado no repite el aviso', async () => {
    await openDraw(setup().id);
    press(SPACE);
    expect(screen.getByTestId('block-announce')).toHaveTextContent('Bloque 3');
    press({ key: 'Escape' }); // "Todavía no": queda anunciado
    press({ key: 'ArrowUp' });
    press({ key: 'ArrowDown' });
    expect(currentBlockIs(3)).toBe(true);
    expect(screen.queryByTestId('block-announce')).not.toBeInTheDocument();
    press(SPACE); // sortea directo
    await waitFor(() => expect(drawRequests).toHaveLength(1));
  });

  it('con todo sorteado, el motivo es "Ya se sortearon todos los bloques"', async () => {
    await openDraw(setup({ drawn: 4 }).id);
    expect(currentBlockIs(4)).toBe(true);
    expect(screen.getByTestId('draw-button')).toBeDisabled();
    expect(reason()).toHaveTextContent('Ya se sortearon todos los bloques');
  });

  it('un 409 al sortear muestra el aviso del servidor y recarga la pantalla', async () => {
    const { server } = await import('@/mocks/node');
    const { http, HttpResponse } = await import('msw');
    server.use(
      http.post('/api/bloques/:id/sortear', () =>
        HttpResponse.json(
          {
            message: 'Primero sorteá el Bloque 3.',
            data: null,
            title: 'Todavía no es su turno',
            success: false,
            statusCode: 409,
          },
          { status: 409 },
        ),
      ),
    );
    await openDraw(setup().id);
    press(SPACE);
    press(SPACE); // el aviso: sortea
    const notice = await screen.findByTestId('draw-notice');
    expect(notice).toHaveTextContent('Todavía no es su turno');
    await advance(200);
    expect(currentBlockIs(3)).toBe(true);
  });
});
