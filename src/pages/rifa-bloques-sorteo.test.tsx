import { screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';

import { setMockSession } from '@/mocks/handlers/auth.handlers';
import { MOCK_EVENT_ID } from '@/mocks/handlers/event-participants.handlers';
import { seedBlock, seedPrize, seedRaffle } from '@/mocks/handlers/raffles.handlers';
import { renderApp } from '@/test/render-app';

describe('/admin/rifas/$id/bloques: sorteo (fase 3)', () => {
  beforeEach(() => setMockSession(true));

  it('"▶ Abrir pantalla de sorteo" abre /sorteo/<id> en una pestaña nueva', async () => {
    const rifa = seedRaffle(MOCK_EVENT_ID, { nombre: 'Rifa de cierre', estado: 'abierta' });
    seedPrize(rifa.id, 'Smart TV', 1);
    renderApp(`/admin/rifas/${rifa.id}/bloques`);
    const link = await screen.findByRole('link', { name: /Abrir pantalla de sorteo/ });
    expect(link).toHaveAttribute('href', `/sorteo/${rifa.id}`);
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', expect.stringContaining('noopener'));
  });

  it('los chips de un bloque sorteado muestran "premio → nombre", sin ✕ ni arrastre', async () => {
    const rifa = seedRaffle(MOCK_EVENT_ID, { nombre: 'Rifa de cierre', estado: 'abierta' });
    const tv = seedPrize(rifa.id, 'Smart TV', 1);
    const vale = seedPrize(rifa.id, 'Vale de compras', 2);
    seedBlock(rifa.id, {
      estado: 'sorteado',
      lugares: [
        [tv.id, 1],
        [vale.id, 2],
      ],
    });
    seedBlock(rifa.id);
    renderApp(`/admin/rifas/${rifa.id}/bloques`);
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
