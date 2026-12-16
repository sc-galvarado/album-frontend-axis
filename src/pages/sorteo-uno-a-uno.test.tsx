import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { REEL_TOTAL_MS, reelStopAt, reelsEndAt } from '@/features/raffles/draw-timing';
import { setMockSession } from '@/mocks/handlers/auth.handlers';
import { MOCK_EVENT_ID } from '@/mocks/handlers/event-participants.handlers';
import {
  blockRequests,
  drawRequests,
  seedBlock,
  seedOneByOneProgress,
  seedPrize,
  seedRaffle,
  setMockDrawLost,
  setMockElegibles,
} from '@/mocks/handlers/raffles.handlers';
import { blockState, startBlock } from '@/test/draw-blocks';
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

/** Abierto, con un bloque 1 a 1 de 3 premios (Termo ×2 y Smart TV) y otro bloque normal. */
function setup(options: { estado?: 'abierto' | 'cerrado' | 'borrador'; progress?: number } = {}) {
  const sorteo = seedRaffle(MOCK_EVENT_ID, {
    nombre: 'Sorteo de cierre',
    estado: options.estado ?? 'abierto',
  });
  const termo = seedPrize(sorteo.id, 'Termo UNO', 2);
  const tv = seedPrize(sorteo.id, 'Smart TV', 1);
  const normal = seedPrize(sorteo.id, 'Vale', 2);
  const one = seedBlock(sorteo.id, {
    modo: 'uno-a-uno',
    lugares: [
      [termo.id, 2],
      [tv.id, 1],
    ],
  });
  const plain = seedBlock(sorteo.id, { lugares: [[normal.id, 2]] });
  if (options.progress) seedOneByOneProgress(one, options.progress);
  return { sorteo, one, plain };
}

/** Los boletos que reparte el mock, en orden de tirada (el primero es el 047). */
const BOLETOS = ['047', '084', '121', '158'];

const reelDigits = () => screen.getAllByTestId('reel').map((reel) => reel.textContent);
const winnerRows = () => screen.queryAllByTestId('winner-row');

/** Los botones del selector de modo de una tarjeta de bloque. */
const modeButtons = (card: HTMLElement, numero: number) => {
  const group = within(card).getByRole('group', { name: `Cómo se sortea el bloque ${numero}` });
  return {
    group,
    completo: within(group).getByRole('button', { name: 'Completo' }),
    uno: within(group).getByRole('button', { name: '1 a 1' }),
    cinco: within(group).getByRole('button', { name: '5 a 5' }),
  };
};

describe('panel: selector de modo', () => {
  beforeEach(() => {
    setMockSession(true);
    blockRequests.length = 0;
  });

  it('elige el modo con PUT .../modo y marca el bloque con "1 a 1" o "5 a 5"', async () => {
    const sorteo = seedRaffle(MOCK_EVENT_ID, { nombre: 'Sorteo', estado: 'abierto' });
    const premio = seedPrize(sorteo.id, 'Termo UNO', 2);
    const block = seedBlock(sorteo.id, { lugares: [[premio.id, 2]] });
    const user = userEvent.setup();
    renderApp(`/admin/sorteos/${sorteo.id}/bloques`);
    const card = await screen.findByTestId('block-card');
    const modes = modeButtons(card, 1);
    expect(modes.completo).toHaveAttribute('aria-pressed', 'true');
    expect(within(card).queryByTestId('block-mode-mark')).not.toBeInTheDocument();

    await user.click(modes.uno);
    await waitFor(() => expect(modes.uno).toHaveAttribute('aria-pressed', 'true'));
    expect(blockRequests.at(-1)).toEqual({ route: 'modo', body: { modo: 'uno-a-uno' } });
    expect(within(card).getByTestId('block-mode-mark')).toHaveTextContent('1 a 1');
    expect(block.modo).toBe('uno-a-uno');

    await user.click(modes.cinco);
    await waitFor(() => expect(modes.cinco).toHaveAttribute('aria-pressed', 'true'));
    expect(blockRequests.at(-1)).toEqual({ route: 'modo', body: { modo: 'cinco-a-cinco' } });
    expect(within(card).getByTestId('block-mode-mark')).toHaveTextContent('5 a 5');

    await user.click(modes.completo);
    await waitFor(() => expect(modes.completo).toHaveAttribute('aria-pressed', 'true'));
    expect(within(card).queryByTestId('block-mode-mark')).not.toBeInTheDocument();
  });

  it('cada botón del selector tiene 44 px de área táctil', async () => {
    const sorteo = seedRaffle(MOCK_EVENT_ID, { nombre: 'Sorteo', estado: 'abierto' });
    const premio = seedPrize(sorteo.id, 'Termo UNO', 2);
    seedBlock(sorteo.id, { lugares: [[premio.id, 2]] });
    renderApp(`/admin/sorteos/${sorteo.id}/bloques`);
    const modes = modeButtons(await screen.findByTestId('block-card'), 1);
    for (const button of [modes.completo, modes.uno, modes.cinco]) {
      expect(button.className).toContain('min-h-11');
    }
  });

  it('explica cada modo debajo del selector', async () => {
    const sorteo = seedRaffle(MOCK_EVENT_ID, { nombre: 'Sorteo', estado: 'abierto' });
    const premio = seedPrize(sorteo.id, 'Termo UNO', 12);
    seedBlock(sorteo.id, { lugares: [[premio.id, 12]], modo: 'cinco-a-cinco' });
    renderApp(`/admin/sorteos/${sorteo.id}/bloques`);
    const card = await screen.findByTestId('block-card');
    expect(card).toHaveTextContent(
      'Cada tirada saca 5 premios, con 5 filas de rodillos · 3 tiradas (la última de 2).',
    );
  });

  it('con el sorteo cerrado queda deshabilitado y lo explica', async () => {
    const { sorteo } = setup({ estado: 'cerrado' });
    renderApp(`/admin/sorteos/${sorteo.id}/bloques`);
    const [card] = await screen.findAllByTestId('block-card');
    const modes = modeButtons(card as HTMLElement, 1);
    expect(
      [modes.completo, modes.uno, modes.cinco].every((button) => button.hasAttribute('disabled')),
    ).toBe(true);
    expect(card).toHaveTextContent('El sorteo está cerrado');
  });

  it('un bloque a medias muestra "En curso · 2 de 3", está bloqueado y no deja volver a sortear', async () => {
    const { sorteo, one } = setup({ progress: 2 });
    renderApp(`/admin/sorteos/${sorteo.id}/bloques`);
    const [card, other] = await screen.findAllByTestId('block-card');
    expect(within(card as HTMLElement).getByTestId('block-state')).toHaveTextContent(
      'En curso · 2 de 3',
    );
    const locked = modeButtons(card as HTMLElement, 1);
    expect(
      [locked.completo, locked.uno, locked.cinco].every((button) =>
        button.hasAttribute('disabled'),
      ),
    ).toBe(true);
    expect(card).toHaveTextContent('El bloque ya empezó a sortearse');
    expect(within(card as HTMLElement).getAllByTestId('slot-chip')).toHaveLength(2);
    expect(screen.queryByRole('button', { name: /Volver a sortear/ })).not.toBeInTheDocument();
    expect(
      within(card as HTMLElement).queryByRole('button', { name: /Eliminar bloque/ }),
    ).not.toBeInTheDocument();
    // El otro bloque sigue siendo editable.
    expect(modeButtons(other as HTMLElement, 2).uno).toBeEnabled();
    expect(one.id).toBeTruthy();
  });
});

describe('/tombola/$sorteoId con un bloque 1 a 1', () => {
  beforeEach(() => {
    setMockSession(true);
    setMockElegibles(87);
    drawRequests.length = 0;
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('muestra el siguiente premio y SORTEAR PREMIO, con 3 rodillos y sin bombo', async () => {
    const { sorteo } = setup();
    await openDraw(sorteo.id);
    expect(screen.getByTestId('one-by-one-label')).toHaveTextContent('Premio 1 de 3');
    expect(screen.queryByTestId('one-by-one-prize')).not.toBeInTheDocument();
    expect(screen.getByTestId('draw-root')).not.toHaveTextContent('Termo UNO');
    expect(screen.getByTestId('draw-button')).toHaveTextContent('Sortear premio');
    expect(screen.getAllByTestId('reel')).toHaveLength(3);
  });

  it('el POST va primero; los rodillos frenan de izquierda a derecha en el boleto ganador', async () => {
    const { sorteo } = setup();
    await openDraw(sorteo.id);
    startBlock();
    await waitFor(() => expect(drawRequests).toHaveLength(1));
    await waitFor(() =>
      expect(screen.getAllByTestId('reel')[0]).toHaveAttribute('data-state', 'spinning'),
    );
    expect(winnerRows()).toHaveLength(0);
    expect(screen.queryByTestId('one-by-one-winner')).not.toBeInTheDocument();
    // Girando solo se ve `Premio 1 de 3`: ni la foto ni el nombre del premio.
    expect(screen.getByTestId('one-by-one-label')).toHaveTextContent('Premio 1 de 3');
    expect(screen.queryByTestId('one-by-one-prize')).not.toBeInTheDocument();
    expect(screen.getByTestId('draw-root')).not.toHaveTextContent('Termo UNO');

    // Frena el primero (el del centenar) y los otros siguen girando.
    await advance(reelStopAt(0, 3, false) + 20);
    const states = () => screen.getAllByTestId('reel').map((reel) => reel.dataset.state);
    expect(states()).toEqual(['stopped', 'spinning', 'spinning']);
    expect(reelDigits()[0]).toBe('0');
    await advance(reelStopAt(1, 3, false) - reelStopAt(0, 3, false));
    expect(states()).toEqual(['stopped', 'stopped', 'spinning']);
    expect(reelDigits().slice(0, 2)).toEqual(['0', '4']);

    // Al frenar el último se revela el nombre y el premio, y el ganador entra a la lista.
    await advance(reelsEndAt(3, false) - reelStopAt(1, 3, false) + 20);
    expect(reelDigits()).toEqual(['0', '4', '7']);
    expect(reelStopAt(2, 3, false)).toBe(REEL_TOTAL_MS);
    expect(screen.getByTestId('one-by-one-winner')).toHaveTextContent('Ana Torres');
    expect(screen.getByTestId('one-by-one-winner')).toHaveTextContent('Termo UNO');
    expect(screen.getByTestId('one-by-one-prize')).toHaveTextContent('Termo UNO');
    await waitFor(() => expect(winnerRows()).toHaveLength(1));
    expect(screen.getByTestId('draw-button')).toHaveTextContent('Sortear premio');
  });

  it('la tirada siguiente sortea el premio siguiente y el último deja el bloque Sorteado', async () => {
    const { sorteo } = setup();
    await openDraw(sorteo.id);
    for (let index = 0; index < 3; index += 1) {
      if (index === 0) startBlock();
      else press(SPACE);
      await waitFor(() => expect(drawRequests).toHaveLength(index + 1));
      await advance(reelsEndAt(3, false) + 50);
      await waitFor(() => expect(winnerRows()).toHaveLength(index + 1));
      expect(reelDigits()).toEqual(BOLETOS[index]?.split(''));
    }
    expect(screen.getByTestId('one-by-one-winner')).toHaveTextContent('María López');
    await waitFor(() => expect(blockState(1)).toContain('Sorteado'));
    expect(screen.getByTestId('draw-button')).toBeDisabled();
    expect(screen.getByTestId('draw-button')).toHaveTextContent('Sorteado');
    expect(screen.queryByTestId('annul-button')).not.toBeInTheDocument();
  });

  it('el siguiente Espacio muestra "Premio 2 de 3" antes de girar', async () => {
    const { sorteo } = setup({ progress: 1 });
    await openDraw(sorteo.id);
    expect(blockState(1)).toContain('En curso · 1 de 3');
    expect(screen.getByTestId('one-by-one-label')).toHaveTextContent('Premio 2 de 3');
    expect(winnerRows()).toHaveLength(1);
  });

  it('sin participantes elegibles muestra el aviso y no gira', async () => {
    const { sorteo } = setup();
    setMockElegibles(0);
    await openDraw(sorteo.id);
    startBlock();
    const notice = await screen.findByTestId('draw-notice');
    expect(notice).toHaveTextContent('No quedan participantes elegibles.');
    expect(screen.getAllByTestId('reel').every((reel) => reel.dataset.state === 'idle')).toBe(true);
    expect(screen.getByTestId('draw-button')).toBeEnabled();
  });

  it('si la respuesta se pierde, recarga y muestra lo guardado sin reintentar el POST', async () => {
    const { sorteo } = setup();
    await openDraw(sorteo.id);
    setMockDrawLost(true);
    startBlock();
    await waitFor(() =>
      expect(screen.getByTestId('one-by-one-winner')).toHaveTextContent('Ana Torres'),
    );
    expect(drawRequests).toHaveLength(1);
    await waitFor(() => expect(winnerRows()).toHaveLength(1));
    expect(reelDigits()).toEqual(['0', '4', '7']);
  });

  it('con reduced-motion no hay giro: los dígitos y el ganador aparecen enseguida', async () => {
    const original = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      ...original(query),
      matches: query.includes('prefers-reduced-motion'),
    })) as typeof window.matchMedia;
    try {
      const { sorteo } = setup();
      await openDraw(sorteo.id);
      startBlock();
      await waitFor(() => expect(screen.getByTestId('one-by-one-winner')).toBeInTheDocument());
      expect(screen.getAllByTestId('reel').some((reel) => reel.dataset.state === 'spinning')).toBe(
        false,
      );
      expect(reelDigits()).toEqual(['0', '4', '7']);
    } finally {
      window.matchMedia = original;
    }
  });

  it('un bloque normal sigue con el bombo y sortea todo de una vez', async () => {
    const sorteo = seedRaffle(MOCK_EVENT_ID, { nombre: 'Sorteo completo', estado: 'abierto' });
    const vale = seedPrize(sorteo.id, 'Vale', 2);
    seedBlock(sorteo.id, { lugares: [[vale.id, 2]] });
    await openDraw(sorteo.id);
    await waitFor(() => expect(screen.getByTestId('current-block')).toHaveTextContent('Bloque 1'));
    expect(screen.queryByTestId('one-by-one')).not.toBeInTheDocument();
    expect(screen.queryByTestId('reels')).not.toBeInTheDocument();
    expect(screen.getByTestId('draw-button')).toHaveTextContent('Sortear bloque');
  });
});

describe('resultados con un bloque a medias', () => {
  beforeEach(() => setMockSession(true));

  it('la tarjeta del bloque dice "En curso · 2 de 3" y trae los ganadores que ya salieron', async () => {
    const { sorteo } = setup({ progress: 2 });
    renderApp(`/admin/sorteos/${sorteo.id}/resultados`);
    const card = await screen.findByTestId('result-block');
    expect(within(card).getByTestId('result-in-progress')).toHaveTextContent('En curso · 2 de 3');
    expect(within(card).getAllByTestId('result-winner')).toHaveLength(2);
    expect(screen.getByTestId('total-sin-sortear')).toHaveTextContent('3');
  });
});
