import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { toast } from 'sonner';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ballOutAt, drumEndsAt } from '@/features/raffles/draw-timing';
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
import { blockState, currentBlockIs, goToBlock, startBlock } from '@/test/draw-blocks';
import { renderApp } from '@/test/render-app';

const SPACE = { key: ' ', code: 'Space' } as const;

const press = (init: KeyboardEventInit) => fireEvent.keyDown(window, init);
const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

/** Los relojes falsos avanzan también con el tiempo real: las respuestas del mock siguen llegando. */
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

/** Abierta, con un bloque de 3 premios y otro de 2. */
function setup(options: { estado?: 'borrador' | 'abierto' | 'cerrado'; first?: number } = {}) {
  const sorteo = seedRaffle(MOCK_EVENT_ID, {
    nombre: 'Sorteo de cierre',
    estado: options.estado ?? 'abierto',
  });
  const termo = seedPrize(sorteo.id, 'Termo UNO', 3);
  const tv = seedPrize(sorteo.id, 'Smart TV', 2);
  const b1 = seedBlock(sorteo.id, { lugares: [[termo.id, options.first ?? 3]] });
  const b2 = seedBlock(sorteo.id, { lugares: [[tv.id, 2]] });
  return { sorteo, termo, tv, b1, b2 };
}

const winnerRows = () => screen.queryAllByTestId('winner-row');

async function drawUntilReveal(limit = 15000) {
  startBlock();
  let elapsed = 0;
  while (!screen.queryByTestId('reveal') && elapsed <= limit) {
    await advance(250);
    elapsed += 250;
  }
  return elapsed;
}

describe('/tombola/$sorteoId', () => {
  beforeEach(() => {
    setMockSession(true);
    setMockElegibles(87);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('muestra las cifras, los bloques y deja elegido el siguiente pendiente', async () => {
    const { sorteo } = setup();
    await openDraw(sorteo.id);
    expect(screen.getByRole('heading', { level: 1, name: 'Sorteo de cierre' })).toBeInTheDocument();
    expect(screen.getByTestId('stat-elegibles')).toHaveTextContent('87');
    expect(screen.getByTestId('stat-por-sortear')).toHaveTextContent('5');
    expect(screen.getByTestId('stat-ganadores')).toHaveTextContent('0');
    // Sin ganadores revelados no hay lista de ganadores ni columna de bloques.
    expect(screen.queryByTestId('winners')).not.toBeInTheDocument();
    expect(screen.queryByTestId('draw-block')).not.toBeInTheDocument();
    expect(currentBlockIs(1)).toBe(true);
    expect(screen.getByTestId('current-block-state')).toHaveTextContent('Siguiente');
    // Sin bloques sorteados no hay a dónde ir con ↑/↓: no se muestra la ayuda.
    expect(screen.queryByText(/ver bloques sorteados/)).not.toBeInTheDocument();
    expect(screen.getByText('Sorteo completo · 3 premios')).toBeInTheDocument();
    expect(screen.getByTestId('draw-root')).not.toHaveTextContent(/Termo|Smart TV/);
    expect(screen.getByTestId('current-block')).toHaveTextContent('Bloque 1');
    expect(screen.getByRole('button', { name: 'Sortear bloque' })).toBeEnabled();
  });

  describe('sortear', () => {
    it('Espacio sortea una sola vez, aunque se presione dos veces', async () => {
      const { sorteo } = setup();
      await openDraw(sorteo.id);
      startBlock();
      press(SPACE);
      await advance(500);
      press(SPACE);
      expect(drawRequests).toHaveLength(1);
      expect(screen.getByRole('button', { name: /Sorteando|Sortear bloque/ })).toBeDisabled();
    });

    it('durante el bombo la lista queda vacía y solo crece al revelar, con 10 premios en menos de 15 s', async () => {
      const sorteo = seedRaffle(MOCK_EVENT_ID, { nombre: 'Sorteo grande', estado: 'abierto' });
      const vale = seedPrize(sorteo.id, 'Vale', 10);
      seedBlock(sorteo.id, { lugares: [[vale.id, 10]] });
      await openDraw(sorteo.id);

      startBlock();
      await advance(500); // la respuesta ya llegó: el bombo gira
      expect(winnerRows()).toHaveLength(0);
      expect(screen.queryByTestId('winners')).not.toBeInTheDocument();
      expect(screen.getByTestId('draw-body')).toHaveAttribute('data-winners', 'false');

      // Salen todas las bolas y la lista sigue vacía, sin números ni nombres.
      await advance(ballOutAt(9, 10, false) - 600);
      expect(winnerRows()).toHaveLength(0);
      expect(screen.queryByText('Ana Torres')).not.toBeInTheDocument();
      expect(screen.queryByTestId('reveal')).not.toBeInTheDocument();

      // Y se abre la revelación antes de los 15 s desde la tecla.
      expect(drumEndsAt(10, false)).toBeLessThan(15_000);
      await advance(drumEndsAt(10, false) - ballOutAt(9, 10, false) + 700);
      expect(await screen.findByTestId('reveal')).toBeInTheDocument();

      // Cada Espacio suma una fila (nombre y premio, sin boleto); ← la saca.
      expect(screen.getByTestId('draw-body')).toHaveAttribute('data-winners', 'true');
      expect(winnerRows()).toHaveLength(1);
      expect(winnerRows()[0]).toHaveTextContent('Ana Torres');
      expect(winnerRows()[0]).toHaveTextContent('Vale');
      expect(winnerRows()[0]).not.toHaveTextContent(/\d/);
      press(SPACE);
      expect(winnerRows()).toHaveLength(2);
      press({ key: 'ArrowLeft' });
      expect(winnerRows()).toHaveLength(1);
    });

    it('un bloque grande no se hace eterno: el total baja de 15 s con hasta 100 premios', () => {
      for (const total of [1, 10, 25, 50, 100]) {
        expect(drumEndsAt(total, false)).toBeLessThan(15_000);
      }
      expect(drumEndsAt(10, false)).toBeGreaterThan(10_000);
    });

    it('con reduced-motion no hay giro: las bolas salen enseguida', async () => {
      const original = window.matchMedia;
      window.matchMedia = ((query: string) => ({
        ...original(query),
        matches: query.includes('prefers-reduced-motion'),
      })) as typeof window.matchMedia;
      try {
        const { sorteo } = setup();
        await openDraw(sorteo.id);
        startBlock();
        await advance(300);
        await waitFor(() => expect(winnerRows().length).toBeGreaterThan(0));
        const elapsed = await drawUntilRevealAfterStart();
        expect(elapsed).toBeLessThan(4000);
      } finally {
        window.matchMedia = original;
      }
    });

    it('no responde ninguna tecla mientras corre la tómbola', async () => {
      const { sorteo } = setup();
      await openDraw(sorteo.id);
      startBlock();
      await advance(1000);
      press({ key: 'ArrowDown' });
      press({ key: 'ArrowRight' });
      press({ key: 'f' });
      expect(currentBlockIs(1)).toBe(true);
      expect(drawRequests).toHaveLength(1);
    });
  });

  describe('la revelación de a uno', () => {
    it('→ avanza, ← vuelve y Espacio después del último cierra', async () => {
      const { sorteo } = setup();
      await openDraw(sorteo.id);
      await drawUntilReveal();

      expect(screen.getByTestId('reveal-count')).toHaveTextContent('1 de 3');
      expect(screen.getByTestId('reveal-name')).toHaveTextContent('Ana Torres');
      expect(screen.getByTestId('reveal-ball')).toHaveTextContent('047');
      expect(screen.getByTestId('reveal-prize')).toHaveTextContent('Termo UNO');
      const rows = screen.getAllByTestId('reveal-row');
      expect(rows.map((row) => row.dataset.state)).toEqual(['current', 'wait', 'wait']);
      expect(rows[1]).toHaveTextContent('Ganador 2');
      expect(rows[1]).not.toHaveTextContent('Luis Hernández');

      press({ key: 'ArrowRight' });
      expect(screen.getByTestId('reveal-count')).toHaveTextContent('2 de 3');
      expect(screen.getByTestId('reveal-name')).toHaveTextContent('Luis Hernández');
      press({ key: 'ArrowLeft' });
      expect(screen.getByTestId('reveal-count')).toHaveTextContent('1 de 3');
      press({ key: 'ArrowLeft' }); // no pasa del primero
      expect(screen.getByTestId('reveal-count')).toHaveTextContent('1 de 3');
      press(SPACE);
      press(SPACE);
      expect(screen.getByTestId('reveal-count')).toHaveTextContent('3 de 3');
      expect(screen.getByTestId('reveal-name')).toHaveTextContent('María López');

      press(SPACE);
      await waitFor(() => expect(screen.queryByTestId('reveal')).not.toBeInTheDocument());
      // La lista de la derecha ya muestra los nombres y queda elegido el siguiente bloque.
      expect(winnerRows().map((row) => within(row).getByTestId('winner-name').textContent)).toEqual(
        ['Ana Torres', 'Luis Hernández', 'María López'],
      );
      expect(currentBlockIs(2)).toBe(true);
      // Al pasar al bloque 2 se anuncia; con Esc se cierra y se puede mirar el bloque 1.
      expect(screen.getByTestId('block-announce')).toHaveTextContent('Bloque 2');
      press({ key: 'Escape' });
      expect(blockState(1)).toContain('Sorteado');
      expect(screen.getByTestId('stat-ganadores')).toHaveTextContent('3');
      expect(screen.getByTestId('stat-elegibles')).toHaveTextContent('84');
      expect(screen.getByTestId('stat-por-sortear')).toHaveTextContent('2');
    });

    it('con 12 ganadores la lista tiene scroll y la fila actual se desplaza sola a la vista', async () => {
      const scrollIntoView = vi.fn();
      Element.prototype.scrollIntoView = scrollIntoView;
      const sorteo = seedRaffle(MOCK_EVENT_ID, { nombre: 'Sorteo grande', estado: 'abierto' });
      const termo = seedPrize(sorteo.id, 'Termo UNO', 12);
      seedBlock(sorteo.id, { lugares: [[termo.id, 12]] });
      await openDraw(sorteo.id);
      await drawUntilReveal();

      const list = screen.getByRole('list', { name: 'Ganadores del bloque' });
      expect(list).toHaveClass('overflow-y-auto', 'min-h-0');
      expect(list).not.toHaveClass('overflow-hidden');
      expect(within(list).getAllByTestId('reveal-row')).toHaveLength(12);
      expect(scrollIntoView).toHaveBeenLastCalledWith({ block: 'nearest', behavior: 'smooth' });

      press({ key: 'ArrowRight' });
      const calls = scrollIntoView.mock.calls.length;
      expect(scrollIntoView.mock.contexts.at(-1)).toBe(
        within(list).getAllByTestId('reveal-row')[1],
      );
      press({ key: 'ArrowLeft' });
      expect(scrollIntoView.mock.calls.length).toBeGreaterThan(calls);
      expect(scrollIntoView.mock.contexts.at(-1)).toBe(
        within(list).getAllByTestId('reveal-row')[0],
      );
    });

    it('un click sobre la revelación también avanza', async () => {
      const { sorteo } = setup();
      await openDraw(sorteo.id);
      await drawUntilReveal();
      fireEvent.click(screen.getByTestId('reveal'));
      expect(screen.getByTestId('reveal-count')).toHaveTextContent('2 de 3');
    });
  });

  describe('los bloques', () => {
    it('un bloque sorteado muestra sus ganadores con nombre y el botón dice "Sorteado"', async () => {
      const sorteo = seedRaffle(MOCK_EVENT_ID, { nombre: 'Sorteo', estado: 'abierto' });
      const termo = seedPrize(sorteo.id, 'Termo UNO', 2);
      const tv = seedPrize(sorteo.id, 'Smart TV', 1);
      seedBlock(sorteo.id, {
        estado: 'sorteado',
        lugares: [
          [termo.id, 2],
          [tv.id, 1],
        ],
      });
      seedBlock(sorteo.id);
      await openDraw(sorteo.id);
      goToBlock(1);
      expect(blockState(1)).toContain('Sorteado');
      expect(winnerRows()).toHaveLength(3);
      expect(winnerRows()[0]).toHaveTextContent('Ana Torres');
      expect(screen.getByTestId('stat-ganadores')).toHaveTextContent('3');
      const button = screen.getByRole('button', { name: 'Sorteado' });
      expect(button).toBeDisabled();
      press(SPACE);
      expect(drawRequests).toHaveLength(0);
    });
  });

  describe('cuando no se puede sortear', () => {
    it.each([['borrador'], ['cerrado']] as const)(
      'con el sorteo en %s el botón está deshabilitado y avisa',
      async (estado) => {
        const { sorteo } = setup({ estado });
        await openDraw(sorteo.id);
        expect(screen.getByRole('button', { name: 'Sortear bloque' })).toBeDisabled();
        expect(screen.getByTestId('draw-disabled-reason')).toHaveTextContent(
          `El sorteo está en ${estado}. Abrilo desde el panel para sortear.`,
        );
        press(SPACE);
        expect(drawRequests).toHaveLength(0);
      },
    );

    it('con el bloque vacío el botón está deshabilitado', async () => {
      const sorteo = seedRaffle(MOCK_EVENT_ID, { nombre: 'Sorteo', estado: 'abierto' });
      seedPrize(sorteo.id, 'Termo UNO', 1);
      seedBlock(sorteo.id);
      await openDraw(sorteo.id);
      expect(screen.getByRole('button', { name: 'Sortear bloque' })).toBeDisabled();
      expect(screen.getByTestId('draw-disabled-reason')).toHaveTextContent(
        'Este bloque no tiene premios.',
      );
      press(SPACE);
      expect(drawRequests).toHaveLength(0);
    });

    it('si faltan participantes muestra el mensaje en grande y no anima nada', async () => {
      setMockElegibles(2);
      const { sorteo } = setup();
      await openDraw(sorteo.id);
      startBlock();
      const notice = await screen.findByTestId('draw-notice');
      expect(notice).toHaveTextContent('Faltan participantes');
      expect(notice).toHaveTextContent('Hay 3 premios y solo 2 participantes elegibles.');
      await advance(8000);
      expect(winnerRows()).toHaveLength(0);
      expect(screen.queryByTestId('reveal')).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Sortear bloque' })).toBeEnabled();
    });
  });

  it('si la respuesta se pierde vuelve a pedir la pantalla, revela lo guardado y no reintenta el POST', async () => {
    setMockDrawLost(true);
    const { sorteo } = setup();
    await openDraw(sorteo.id);
    startBlock();
    expect(await screen.findByTestId('reveal')).toBeInTheDocument();
    expect(screen.getByTestId('reveal-count')).toHaveTextContent('1 de 3');
    expect(screen.getByTestId('reveal-name')).toHaveTextContent('Ana Torres');
    await advance(5000);
    expect(drawRequests).toHaveLength(1);
  });

  it('si el sorteo no existe avisa y vuelve a /admin/sorteos', async () => {
    const warning = vi.spyOn(toast, 'warning');
    const { router } = renderApp('/tombola/00000000-0000-4000-8000-000000000999');
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/sorteos'));
    expect(warning).toHaveBeenCalledWith('Ese sorteo ya no existe.');
  });

  describe('el escenario', () => {
    const resize = (width: number, height: number) => {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: width });
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: height });
      fireEvent(window, new Event('resize'));
    };
    afterEach(() => resize(1024, 768));

    it('en 1280 x 720 escala el escenario de 1920 x 1080', async () => {
      resize(1280, 720);
      const { sorteo } = setup();
      await openDraw(sorteo.id);
      const stage = screen.getByTestId('stage');
      expect(stage).toHaveAttribute('data-fluid', 'false');
      expect(stage.style.width).toBe('1920px');
      expect(stage.style.height).toBe('1080px');
      const scale = Number(/scale\(([\d.]+)\)/.exec(stage.style.transform)?.[1]);
      expect(scale).toBeCloseTo(Math.min(1280 / 1920, 720 / 1080), 4);
    });

    it('con menos de 900 px se apila, sin escalar', async () => {
      resize(390, 844);
      const { sorteo } = setup();
      await openDraw(sorteo.id);
      const stage = screen.getByTestId('stage');
      expect(stage).toHaveAttribute('data-fluid', 'true');
      expect(stage.style.transform).toBe('');
      expect(screen.getByRole('button', { name: 'Sortear bloque' })).toBeEnabled();
    });
  });
});

/** Con reduced-motion: cuánto pasa (en pasos de 250 ms) hasta la revelación, ya empezado el sorteo. */
async function drawUntilRevealAfterStart(limit = 15000) {
  let elapsed = 0;
  while (!screen.queryByTestId('reveal') && elapsed <= limit) {
    await advance(250);
    elapsed += 250;
  }
  return elapsed;
}
