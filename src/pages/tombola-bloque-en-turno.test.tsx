import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { reelsEndAt } from '@/features/raffles/draw-timing';
import { setMockSession } from '@/mocks/handlers/auth.handlers';
import { MOCK_EVENT_ID } from '@/mocks/handlers/event-participants.handlers';
import {
  drawRequests,
  seedBlock,
  seedPrize,
  seedRaffle,
  setMockElegibles,
} from '@/mocks/handlers/raffles.handlers';
import { currentBlockIs, startBlock } from '@/test/draw-blocks';
import { renderApp } from '@/test/render-app';

const SPACE = { key: ' ', code: 'Space' } as const;
const press = (init: KeyboardEventInit) => fireEvent.keyDown(window, init);
const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

const PRIZES = ['Termo UNO', 'Smart TV', 'Vale de compras', 'Mochila'];
const root = () => screen.getByTestId('draw-root');
const announce = () => screen.queryByTestId('block-announce');

/** Bloque 1 completo (2 Termos), bloque 2 1 a 1 (TV y Vale) y bloque 3 5 a 5 (6 Mochilas). */
function setup() {
  const sorteo = seedRaffle(MOCK_EVENT_ID, { nombre: 'Sorteo de cierre', estado: 'abierto' });
  const termo = seedPrize(sorteo.id, 'Termo UNO', 2);
  const tv = seedPrize(sorteo.id, 'Smart TV', 1);
  const vale = seedPrize(sorteo.id, 'Vale de compras', 1);
  const mochila = seedPrize(sorteo.id, 'Mochila', 6);
  seedBlock(sorteo.id, { lugares: [[termo.id, 2]] });
  seedBlock(sorteo.id, {
    modo: 'uno-a-uno',
    lugares: [
      [tv.id, 1],
      [vale.id, 1],
    ],
  });
  seedBlock(sorteo.id, { modo: 'cinco-a-cinco', lugares: [[mochila.id, 6]] });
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

describe('/tombola/$sorteoId: premios ocultos y bloque en turno', () => {
  beforeEach(() => {
    setMockSession(true);
    setMockElegibles(87);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([
    ['completo', 'Sorteo completo · 2 premios'],
    ['uno-a-uno', 'Sorteo 1 a 1 · 2 premios, uno por tirada'],
    ['cinco-a-cinco', 'Sorteo 5 a 5 · 2 premios, de a 5'],
  ] as const)('modo %s con el bloque en turno: sin nombres de premios', async (modo, subtitle) => {
    const sorteo = seedRaffle(MOCK_EVENT_ID, { nombre: 'Sorteo', estado: 'abierto' });
    const termo = seedPrize(sorteo.id, 'Termo UNO', 2);
    seedBlock(sorteo.id, { modo, lugares: [[termo.id, 2]] });
    await openDraw(sorteo.id);
    expect(screen.getByText(subtitle)).toBeInTheDocument();
    expect(root()).not.toHaveTextContent('Termo UNO');
  });

  it('en la tómbola no hay "Volver a sortear el bloque"', async () => {
    await openDraw(setup().id);
    expect(screen.queryByRole('button', { name: /Volver a sortear/ })).not.toBeInTheDocument();
    expect(screen.queryByTestId('annul-button')).not.toBeInTheDocument();
  });

  it('un bloque sorteado sigue mostrando sus premios en los ganadores', async () => {
    const sorteo = seedRaffle(MOCK_EVENT_ID, { nombre: 'Sorteo', estado: 'abierto' });
    const termo = seedPrize(sorteo.id, 'Termo UNO', 2);
    seedBlock(sorteo.id, { estado: 'sorteado', lugares: [[termo.id, 2]] });
    seedBlock(sorteo.id);
    await openDraw(sorteo.id);
    expect(screen.getByText('Este bloque ya se sorteó')).toBeInTheDocument();
    expect(root()).toHaveTextContent('Termo UNO');
  });

  it('SORTEAR en un bloque nuevo abre el aviso sin llamar a la API', async () => {
    await openDraw(setup().id);
    expect(announce()).not.toBeInTheDocument();
    press(SPACE);
    const dialog = screen.getByTestId('block-announce');
    expect(dialog).toHaveTextContent('En turno');
    expect(dialog).toHaveTextContent('Bloque 1');
    expect(screen.getByTestId('block-announce-summary')).toHaveTextContent(
      'Sorteo completo · 2 premios',
    );
    expect(screen.getByRole('button', { name: 'Sortear Bloque 1' })).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Todavía no' })).toBeInTheDocument();
    for (const name of PRIZES) expect(dialog).not.toHaveTextContent(name);
    expect(drawRequests).toHaveLength(0);
  });

  it('el botón SORTEAR también abre el aviso, y "Sortear Bloque N" sortea', async () => {
    await openDraw(setup().id);
    fireEvent.click(screen.getByTestId('draw-button'));
    expect(announce()).toBeInTheDocument();
    expect(drawRequests).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Sortear Bloque 1' }));
    expect(announce()).not.toBeInTheDocument();
    await waitFor(() => expect(drawRequests).toHaveLength(1));
  });

  it('Espacio y Enter sortean desde el aviso, pero el mismo Espacio que lo abrió no', async () => {
    await openDraw(setup().id);
    press(SPACE);
    press({ ...SPACE, repeat: true });
    press({ key: 'Enter', repeat: true });
    expect(announce()).toBeInTheDocument();
    expect(drawRequests).toHaveLength(0);
    press({ key: 'Enter' });
    await waitFor(() => expect(drawRequests).toHaveLength(1));
    expect(announce()).not.toBeInTheDocument();
  });

  it('"Todavía no" cierra el aviso y el siguiente SORTEAR sortea directo', async () => {
    await openDraw(setup().id);
    press(SPACE);
    fireEvent.click(screen.getByRole('button', { name: 'Todavía no' }));
    expect(announce()).not.toBeInTheDocument();
    expect(drawRequests).toHaveLength(0);
    press(SPACE);
    expect(announce()).not.toBeInTheDocument();
    await waitFor(() => expect(drawRequests).toHaveLength(1));
  });

  it('Esc lo cierra; con el aviso abierto ↑ ↓ y el resto de las teclas no hacen nada', async () => {
    await openDraw(setup().id);
    press(SPACE);
    for (const key of ['ArrowDown', 'ArrowUp', 'ArrowRight', 'ArrowLeft', 'f']) press({ key });
    expect(announce()).toBeInTheDocument();
    expect(currentBlockIs(1)).toBe(true);
    expect(drawRequests).toHaveLength(0);
    press({ key: 'Escape' });
    expect(announce()).not.toBeInTheDocument();
    expect(drawRequests).toHaveLength(0);
  });

  it('solo moverse con ↑/↓ no abre el aviso; sortear en el bloque en turno sí', async () => {
    const sorteo = seedRaffle(MOCK_EVENT_ID, { nombre: 'Sorteo', estado: 'abierto' });
    const termo = seedPrize(sorteo.id, 'Termo UNO', 3);
    seedBlock(sorteo.id, { estado: 'sorteado', lugares: [[termo.id, 1]] });
    seedBlock(sorteo.id, { modo: 'uno-a-uno', lugares: [[termo.id, 2]] });
    await openDraw(sorteo.id);
    press({ key: 'ArrowUp' });
    press({ key: 'ArrowDown' });
    expect(currentBlockIs(2)).toBe(true);
    expect(announce()).not.toBeInTheDocument();
    press(SPACE);
    expect(screen.getByTestId('block-announce')).toHaveTextContent('Bloque 2');
    expect(screen.getByTestId('block-announce-summary')).toHaveTextContent(
      'Sorteo 1 a 1 · 2 premios',
    );
    expect(drawRequests).toHaveLength(0);
  });

  it('al terminar un bloque, el aviso aparece con el número del siguiente', async () => {
    await openDraw(setup().id);
    startBlock();
    for (let i = 0; i < 60 && !screen.queryByTestId('reveal'); i += 1) await advance(250);
    expect(announce()).not.toBeInTheDocument();
    press(SPACE);
    press(SPACE);
    await waitFor(() => expect(screen.queryByTestId('reveal')).not.toBeInTheDocument());
    expect(currentBlockIs(2)).toBe(true);
    expect(screen.getByTestId('block-announce')).toHaveTextContent('Bloque 2');
  });

  it('un 1 a 1: la segunda tirada no muestra el aviso y al terminar se anuncia el siguiente', async () => {
    const sorteo = seedRaffle(MOCK_EVENT_ID, { nombre: 'Sorteo', estado: 'abierto' });
    const tv = seedPrize(sorteo.id, 'Smart TV', 1);
    const vale = seedPrize(sorteo.id, 'Vale de compras', 2);
    seedBlock(sorteo.id, {
      modo: 'uno-a-uno',
      lugares: [
        [tv.id, 1],
        [vale.id, 1],
      ],
    });
    seedBlock(sorteo.id, { lugares: [[vale.id, 1]] });
    await openDraw(sorteo.id);
    startBlock();
    await waitFor(() => expect(drawRequests).toHaveLength(1));
    await advance(reelsEndAt(3, false) + 50);
    await waitFor(() => expect(screen.getAllByTestId('winner-row')).toHaveLength(1));
    press(SPACE);
    expect(announce()).not.toBeInTheDocument();
    await waitFor(() => expect(drawRequests).toHaveLength(2));
    await advance(reelsEndAt(3, false) + 50);
    await waitFor(() => expect(screen.getAllByTestId('winner-row')).toHaveLength(2));
    // La última tirada a la vista: Espacio pasa al bloque en turno y lo anuncia.
    press(SPACE);
    expect(currentBlockIs(2)).toBe(true);
    expect(screen.getByTestId('block-announce')).toHaveTextContent('Bloque 2');
  });
});
