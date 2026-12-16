import { screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';

import { setMockSession } from '@/mocks/handlers/auth.handlers';
import { MOCK_EVENT_ID } from '@/mocks/handlers/event-participants.handlers';
import { seedBlock, seedPrize, seedRaffle } from '@/mocks/handlers/raffles.handlers';
import { renderApp } from '@/test/render-app';

describe('/admin/sorteos/$id/bloques: tómbola (fase 3)', () => {
  beforeEach(() => setMockSession(true));

  it('"▶ Abrir tómbola" abre /tombola/<id> en una pestaña nueva', async () => {
    const sorteo = seedRaffle(MOCK_EVENT_ID, { nombre: 'Sorteo de cierre', estado: 'abierto' });
    seedPrize(sorteo.id, 'Smart TV', 1);
    renderApp(`/admin/sorteos/${sorteo.id}/bloques`);
    const link = await screen.findByRole('link', { name: /Abrir tómbola/ });
    expect(link).toHaveAttribute('href', `/tombola/${sorteo.id}`);
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', expect.stringContaining('noopener'));
  });

  it('los chips de un bloque sorteado muestran "premio → nombre", sin ✕ ni arrastre', async () => {
    const sorteo = seedRaffle(MOCK_EVENT_ID, { nombre: 'Sorteo de cierre', estado: 'abierto' });
    const tv = seedPrize(sorteo.id, 'Smart TV', 1);
    const vale = seedPrize(sorteo.id, 'Vale de compras', 2);
    seedBlock(sorteo.id, {
      estado: 'sorteado',
      lugares: [
        [tv.id, 1],
        [vale.id, 2],
      ],
    });
    seedBlock(sorteo.id);
    renderApp(`/admin/sorteos/${sorteo.id}/bloques`);
    await screen.findByTestId('prize-inventory');
    const [drawn, pending] = await screen.findAllByTestId('block-card');
    const chips = within(drawn as HTMLElement).getAllByTestId('slot-chip');
    expect(chips.map((chip) => chip.textContent)).toEqual([
      'Smart TV → Ana Torres',
      'Vale de compras → Luis Hernández',
      'Vale de compras → María López',
    ]);
    for (const chip of chips) {
      expect(chip).toHaveAttribute('data-locked', 'true');
      expect(chip).not.toHaveAttribute('draggable', 'true');
      expect(within(chip).queryByRole('button')).not.toBeInTheDocument();
    }
    expect(within(pending as HTMLElement).queryAllByTestId('slot-chip')).toHaveLength(0);
  });
});

describe('/admin/sorteos/$id/bloques: resultados y sin volver a sortear', () => {
  beforeEach(() => setMockSession(true));

  function setup(estado: 'borrador' | 'abierto' = 'abierto') {
    const sorteo = seedRaffle(MOCK_EVENT_ID, { nombre: 'Sorteo de cierre', estado });
    const tv = seedPrize(sorteo.id, 'Smart TV', 1);
    const vale = seedPrize(sorteo.id, 'Vale de compras', 2);
    const block = seedBlock(sorteo.id, {
      estado: 'sorteado',
      lugares: [
        [tv.id, 1],
        [vale.id, 1],
      ],
    });
    seedBlock(sorteo.id);
    return { sorteo, block };
  }

  it.each(['abierto', 'borrador'] as const)(
    'un bloque sorteado no ofrece volver a sortear (sorteo %s)',
    async (estado) => {
      const { sorteo } = setup(estado);
      renderApp(`/admin/sorteos/${sorteo.id}/bloques`);
      await screen.findByTestId('prize-inventory');
      const [drawn] = await screen.findAllByTestId('block-card');
      expect(drawn as HTMLElement).toHaveTextContent('Sorteado');
      expect(screen.queryByRole('button', { name: /Volver a sortear/ })).not.toBeInTheDocument();
    },
  );

  it('el botón Resultados lleva a /admin/sorteos/<id>/resultados', async () => {
    const { sorteo } = setup();
    renderApp(`/admin/sorteos/${sorteo.id}/bloques`);
    const link = await screen.findByRole('link', { name: /Resultados/ });
    expect(link).toHaveAttribute('href', `/admin/sorteos/${sorteo.id}/resultados`);
  });
});
