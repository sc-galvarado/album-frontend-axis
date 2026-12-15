import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  FIVE_ROW_STEP_MS,
  fiveDigitStopAt,
  fiveEndsAt,
  fiveRevealAt,
} from '@/features/raffles/draw-timing';
import { setMockSession } from '@/mocks/handlers/auth.handlers';
import { MOCK_EVENT_ID } from '@/mocks/handlers/event-participants.handlers';
import {
  drawRequests,
  seedBlock,
  seedPrize,
  seedRaffle,
  setMockDrawLost,
  setMockElegibles,
} from '@/mocks/handlers/raffles.handlers';
import { blockState, goToBlock } from '@/test/draw-blocks';
import { renderApp } from '@/test/render-app';

const SPACE = { key: ' ', code: 'Space' } as const;
const press = (init: KeyboardEventInit) => fireEvent.keyDown(window, init);
const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

function startFakeClock() {
  vi.useFakeTimers({
    shouldAdvanceTime: true,
    toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance'],
  });
}

async function openDraw(raffleId: string) {
  const app = renderApp(`/tombola/${raffleId}`);
  await screen.findByTestId('draw-root');
  startFakeClock();
  return app;
}

/**
 * Abierto, con un bloque 5 a 5 de 7 premios (Termo ×2, Smart TV, Vale ×2 y Mochila ×2: una tirada de
 * 5 y otra de 2) y un bloque completo. El mock reparte el lugar `(i + 1) % 5` al ganador `i`.
 */
function setup(options: { estado?: 'abierto' | 'cerrado' | 'borrador' } = {}) {
  const sorteo = seedRaffle(MOCK_EVENT_ID, {
    nombre: 'Sorteo de cierre',
    estado: options.estado ?? 'abierto',
  });
  const termo = seedPrize(sorteo.id, 'Termo UNO', 2);
  const tv = seedPrize(sorteo.id, 'Smart TV', 1);
  const vale = seedPrize(sorteo.id, 'Vale de compras', 2);
  const mochila = seedPrize(sorteo.id, 'Mochila', 2);
  const gift = seedPrize(sorteo.id, 'Audífonos', 2);
  const five = seedBlock(sorteo.id, {
    modo: 'cinco-a-cinco',
    lugares: [
      [termo.id, 2],
      [tv.id, 1],
      [vale.id, 2],
      [mochila.id, 2],
    ],
  });
  const plain = seedBlock(sorteo.id, { lugares: [[gift.id, 2]] });
  return { sorteo, five, plain };
}

const PRIZE_NAMES = /Termo UNO|Smart TV|Vale de compras|Mochila/;
const rows = () => screen.getAllByTestId('five-row');
const rowStates = () => rows().map((row) => row.dataset.state);
const rowDigits = (index: number) =>
  within(rows()[index] as HTMLElement)
    .getAllByTestId('reel')
    .map((reel) => reel.textContent)
    .join('');
const reelStates = (index: number) =>
  within(rows()[index] as HTMLElement)
    .getAllByTestId('reel')
    .map((reel) => reel.dataset.state);
const winnerRows = () => screen.queryAllByTestId('winner-row');

/** Los ganadores y boletos que reparte el mock en la tirada 1. */
const ROUND_ONE = [
  { boleto: '047', nombre: 'Ana Torres', premio: 'Termo UNO' },
  { boleto: '084', nombre: 'Luis Hernández', premio: 'Smart TV' },
  { boleto: '121', nombre: 'María López', premio: 'Vale de compras' },
  { boleto: '158', nombre: 'Carlos Ramírez', premio: 'Vale de compras' },
  { boleto: '195', nombre: 'Sofía Martínez', premio: 'Termo UNO' },
];

describe('draw-timing: filas 5 a 5', () => {
  it('una tirada de 5 filas tarda entre 10 y 14 segundos', () => {
    expect(fiveEndsAt(5, 3, false)).toBeGreaterThanOrEqual(10_000);
    expect(fiveEndsAt(5, 3, false)).toBeLessThanOrEqual(14_000);
  });

  it('frenan de arriba a abajo y cada fila de izquierda a derecha', () => {
    expect(fiveDigitStopAt(1, 0, false) - fiveDigitStopAt(0, 0, false)).toBe(FIVE_ROW_STEP_MS);
    expect(fiveDigitStopAt(0, 1, false)).toBeGreaterThan(fiveDigitStopAt(0, 0, false));
    // Una fila termina de frenar antes de que empiece la siguiente.
    expect(fiveDigitStopAt(0, 2, false)).toBeLessThan(fiveDigitStopAt(1, 0, false));
    expect(fiveRevealAt(0, 3, false)).toBeGreaterThan(fiveDigitStopAt(0, 2, false));
  });

  it('con reduced-motion las filas aparecen una tras otra, sin giro', () => {
    expect(fiveDigitStopAt(3, 2, true)).toBe(0);
    expect(fiveRevealAt(1, 3, true)).toBeGreaterThan(fiveRevealAt(0, 3, true));
    expect(fiveEndsAt(5, 3, true)).toBeLessThan(1_500);
  });
});

describe('/tombola/$sorteoId con un bloque 5 a 5', () => {
  beforeEach(() => {
    setMockSession(true);
    setMockElegibles(87);
    drawRequests.length = 0;
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('muestra "Tirada 1 de 2", 5 filas vacías y SORTEAR 5, sin bombo y sin ningún premio', async () => {
    const { sorteo } = setup();
    await openDraw(sorteo.id);
    expect(screen.getByTestId('five-round-label')).toHaveTextContent('Tirada 1 de 2');
    expect(rows()).toHaveLength(5);
    expect(rowStates()).toEqual(['idle', 'idle', 'idle', 'idle', 'idle']);
    expect(screen.getByTestId('draw-button')).toHaveTextContent('Sortear 5');
    expect(screen.getByTestId('current-block-state')).toHaveTextContent('Se sortea · Siguiente');
    expect(screen.getByText('Sorteo 5 a 5 · 7 premios, de a 5')).toBeInTheDocument();
    // Los premios no se muestran antes: ni la lista del bloque ni el premio de cada fila.
    expect(screen.getByTestId('draw-root')).not.toHaveTextContent(PRIZE_NAMES);
    expect(screen.queryByTestId('winners')).not.toBeInTheDocument();
    expect(screen.queryByTestId('one-by-one')).not.toBeInTheDocument();
    expect(screen.getAllByTestId('reel')).toHaveLength(15);
  });

  it('el POST va primero; las filas frenan de arriba a abajo y revelan nombre y premio al frenar', async () => {
    const { sorteo } = setup();
    await openDraw(sorteo.id);
    press(SPACE);
    await waitFor(() => expect(drawRequests).toHaveLength(1));
    await waitFor(() => expect(rowStates()).toEqual(Array(5).fill('spinning')));
    expect(screen.getByTestId('draw-button')).toHaveTextContent('Sorteando…');
    expect(screen.getByTestId('draw-root')).not.toHaveTextContent(PRIZE_NAMES);
    expect(winnerRows()).toHaveLength(0);

    // El primer dígito de la primera fila frena y el resto sigue girando.
    await advance(fiveDigitStopAt(0, 0, false) + 20);
    expect(reelStates(0)).toEqual(['stopped', 'spinning', 'spinning']);
    expect(reelStates(1)).toEqual(['spinning', 'spinning', 'spinning']);
    expect(rowDigits(0)[0]).toBe('0');

    // Al frenar la primera fila queda en su boleto y aparecen su nombre y su premio.
    await advance(fiveRevealAt(0, 3, false) - fiveDigitStopAt(0, 0, false));
    expect(rowDigits(0)).toBe(ROUND_ONE[0]?.boleto);
    expect(rowStates()).toEqual(['revealed', 'spinning', 'spinning', 'spinning', 'spinning']);
    const first = rows()[0] as HTMLElement;
    expect(within(first).getByTestId('five-winner-name')).toHaveTextContent('Ana Torres');
    expect(within(first).getByTestId('five-winner-prize')).toHaveTextContent('Termo UNO');
    // Las que siguen girando todavía no muestran ningún premio.
    expect(within(rows()[1] as HTMLElement).queryByTestId('five-winner-prize')).toBeNull();
    // El ganador se suma a la lista de la derecha, con nombre y premio.
    await waitFor(() => expect(winnerRows()).toHaveLength(1));
    expect(winnerRows()[0]).toHaveTextContent('Ana Torres');
    expect(winnerRows()[0]).toHaveTextContent('Termo UNO');

    // La segunda fila frena después de la primera.
    await advance(fiveRevealAt(1, 3, false) - fiveRevealAt(0, 3, false));
    expect(rowStates().slice(0, 2)).toEqual(['revealed', 'revealed']);
    expect(rowDigits(1)).toBe(ROUND_ONE[1]?.boleto);
    expect(within(rows()[1] as HTMLElement).getByTestId('five-winner-prize')).toHaveTextContent(
      'Smart TV',
    );

    // Al terminar, las 5 filas quedan en el boleto de su ganador, con su premio.
    await advance(fiveEndsAt(5, 3, false) - fiveRevealAt(1, 3, false) + 50);
    expect(rowStates()).toEqual(Array(5).fill('revealed'));
    ROUND_ONE.forEach((expected, index) => {
      expect(rowDigits(index)).toBe(expected.boleto);
      const row = rows()[index] as HTMLElement;
      expect(within(row).getByTestId('five-winner-name')).toHaveTextContent(expected.nombre);
      expect(within(row).getByTestId('five-winner-prize')).toHaveTextContent(expected.premio);
    });
    await waitFor(() => expect(winnerRows()).toHaveLength(5));
    expect(drawRequests).toHaveLength(1);
    expect(screen.getByTestId('current-block-state')).toHaveTextContent('En curso · 5 de 7');
    expect(screen.getByTestId('draw-button')).toHaveTextContent('Sortear 2');
  });

  it('el siguiente Espacio limpia las filas y sortea la tirada corta; la última deja el bloque Sorteado', async () => {
    const { sorteo } = setup();
    await openDraw(sorteo.id);
    press(SPACE);
    await waitFor(() => expect(drawRequests).toHaveLength(1));
    await advance(fiveEndsAt(5, 3, false) + 50);
    await waitFor(() => expect(winnerRows()).toHaveLength(5));
    // La tirada corta: 2 filas, "Tirada 2 de 2", y el botón dice SORTEAR 2.
    await waitFor(() => expect(screen.getByTestId('draw-button')).toHaveTextContent('Sortear 2'));
    expect(rows()).toHaveLength(5); // las filas de la tirada anterior siguen a la vista

    press(SPACE);
    await waitFor(() => expect(drawRequests).toHaveLength(2));
    await waitFor(() => expect(rows()).toHaveLength(2));
    expect(screen.getByTestId('five-round-label')).toHaveTextContent('Tirada 2 de 2');
    expect(rowStates()).toEqual(['spinning', 'spinning']);
    expect(screen.getByTestId('draw-root')).not.toHaveTextContent(/Mochila/);

    await advance(fiveEndsAt(2, 3, false) + 50);
    await waitFor(() => expect(winnerRows()).toHaveLength(7));
    expect(rowStates()).toEqual(['revealed', 'revealed']);
    expect(within(rows()[0] as HTMLElement).getByTestId('five-winner-prize')).toHaveTextContent(
      'Mochila',
    );
    await waitFor(() => expect(screen.getByTestId('draw-button')).toHaveTextContent('Sorteado'));
    expect(screen.getByTestId('draw-button')).toBeDisabled();
    expect(screen.getByTestId('current-block-state')).toHaveTextContent('Sorteado');
    expect(screen.getByTestId('annul-button')).toBeInTheDocument();
  });

  it('con la última tirada a la vista, el siguiente Espacio pasa al siguiente bloque pendiente', async () => {
    const { sorteo } = setup();
    await openDraw(sorteo.id);
    for (let round = 1; round <= 2; round += 1) {
      press(SPACE);
      await waitFor(() => expect(drawRequests).toHaveLength(round));
      await advance(fiveEndsAt(round === 1 ? 5 : 2, 3, false) + 50);
      await waitFor(() => expect(winnerRows()).toHaveLength(round === 1 ? 5 : 7));
    }
    await waitFor(() => expect(screen.getByTestId('draw-button')).toHaveTextContent('Sorteado'));
    press(SPACE);
    await waitFor(() => expect(screen.getByTestId('current-block')).toHaveTextContent('Bloque 2'));
    // El bloque completo sigue con el bombo.
    expect(screen.queryByTestId('five-by-five')).not.toBeInTheDocument();
    expect(screen.getByTestId('draw-button')).toHaveTextContent('Sortear bloque');
  });

  it('con menos elegibles que la tirada muestra el 409 y no gira', async () => {
    const { sorteo } = setup();
    setMockElegibles(4);
    await openDraw(sorteo.id);
    press(SPACE);
    const notice = await screen.findByTestId('draw-notice');
    expect(notice).toHaveTextContent('Faltan participantes');
    expect(notice).toHaveTextContent('Hay 5 premios y solo 4 participantes elegibles.');
    expect(rowStates()).toEqual(Array(5).fill('idle'));
    expect(screen.getByTestId('draw-button')).toBeEnabled();
    expect(screen.getByTestId('draw-root')).not.toHaveTextContent(PRIZE_NAMES);
  });

  it('si la respuesta se pierde, recarga y muestra lo guardado sin reintentar el POST', async () => {
    const { sorteo } = setup();
    await openDraw(sorteo.id);
    setMockDrawLost(true);
    press(SPACE);
    await waitFor(() => expect(rowStates()).toEqual(Array(5).fill('revealed')));
    expect(drawRequests).toHaveLength(1);
    expect(rowDigits(2)).toBe('121');
    expect(within(rows()[2] as HTMLElement).getByTestId('five-winner-name')).toHaveTextContent(
      'María López',
    );
    await waitFor(() => expect(winnerRows()).toHaveLength(5));
    expect(screen.getByTestId('five-round-label')).toHaveTextContent('Tirada 1 de 2');
    expect(screen.getByTestId('draw-button')).toHaveTextContent('Sortear 2');
  });

  it('con reduced-motion no hay giro: las filas aparecen frenadas una tras otra', async () => {
    const original = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      ...original(query),
      matches: query.includes('prefers-reduced-motion'),
    })) as typeof window.matchMedia;
    try {
      const { sorteo } = setup();
      await openDraw(sorteo.id);
      press(SPACE);
      await waitFor(() => expect(drawRequests).toHaveLength(1));
      await advance(fiveRevealAt(0, 3, true) + 20);
      expect(rowStates()[0]).toBe('revealed');
      expect(rowStates()[4]).toBe('idle');
      expect(screen.queryByTestId('confetti')).toBeInTheDocument();
      expect(screen.getAllByTestId('reel').some((reel) => reel.dataset.state === 'spinning')).toBe(
        false,
      );
      await advance(fiveEndsAt(5, 3, true) + 50);
      expect(rowStates()).toEqual(Array(5).fill('revealed'));
      expect(rowDigits(4)).toBe('195');
    } finally {
      window.matchMedia = original;
    }
  });

  it('volver a sortear un 5 a 5 a medias lo anula y vuelve a mostrar la tirada 1', async () => {
    const { sorteo } = setup();
    await openDraw(sorteo.id);
    press(SPACE);
    await waitFor(() => expect(drawRequests).toHaveLength(1));
    await advance(fiveEndsAt(5, 3, false) + 50);
    await waitFor(() => expect(winnerRows()).toHaveLength(5));
    fireEvent.click(await screen.findByTestId('annul-button'));
    fireEvent.click(
      within(await screen.findByTestId('annul-confirm')).getByRole('button', {
        name: 'Volver a sortear',
      }),
    );
    await waitFor(() => expect(winnerRows()).toHaveLength(0));
    await waitFor(() =>
      expect(screen.getByTestId('five-round-label')).toHaveTextContent('Tirada 1 de 2'),
    );
    expect(rowStates()).toEqual(Array(5).fill('idle'));
    expect(screen.getByTestId('draw-button')).toHaveTextContent('Sortear 5');
  });

  it('el bloque completo sigue con el bombo y los otros bloques no tienen filas', async () => {
    const { sorteo } = setup();
    await openDraw(sorteo.id);
    goToBlock(2);
    await waitFor(() => expect(screen.getByTestId('current-block')).toHaveTextContent('Bloque 2'));
    expect(screen.queryByTestId('five-by-five')).not.toBeInTheDocument();
    expect(screen.queryByTestId('one-by-one')).not.toBeInTheDocument();
    expect(screen.getByTestId('draw-button')).toHaveTextContent('Sortear bloque');
    expect(blockState(1)).toContain('Siguiente');
  });
});
