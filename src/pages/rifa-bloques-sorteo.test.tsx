import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';

import { setMockSession } from '@/mocks/handlers/auth.handlers';
import { MOCK_EVENT_ID } from '@/mocks/handlers/event-participants.handlers';
import { annulRequests, seedBlock, seedPrize, seedRaffle } from '@/mocks/handlers/raffles.handlers';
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

describe('/admin/rifas/$id/bloques: repetir sorteo y resultados (fase 4)', () => {
  beforeEach(() => setMockSession(true));

  function setup(estado: 'borrador' | 'abierta' = 'abierta') {
    const rifa = seedRaffle(MOCK_EVENT_ID, { nombre: 'Rifa de cierre', estado });
    const tv = seedPrize(rifa.id, 'Smart TV', 1);
    const vale = seedPrize(rifa.id, 'Vale de compras', 2);
    const block = seedBlock(rifa.id, {
      estado: 'sorteado',
      lugares: [
        [tv.id, 1],
        [vale.id, 1],
      ],
    });
    seedBlock(rifa.id);
    return { rifa, block };
  }

  it('Repetir sorteo pide confirmación y el bloque vuelve a verse pendiente con sus chips', async () => {
    const { rifa, block } = setup();
    const user = userEvent.setup();
    renderApp(`/admin/rifas/${rifa.id}/bloques`);
    await screen.findByTestId('prize-inventory');
    const [drawn] = await screen.findAllByTestId('block-card');
    expect(drawn as HTMLElement).toHaveTextContent('Sorteado');

    await user.click(within(drawn as HTMLElement).getByRole('button', { name: /Repetir sorteo/ }));
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent('¿Repetir el sorteo del Bloque 1?');
    expect(dialog).toHaveTextContent(
      'Se borran sus 2 ganadores y vuelven a participar. No queda registro.',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Repetir sorteo' }));

    await waitFor(() => expect(annulRequests).toEqual([block.id]));
    await waitFor(() => {
      const [first] = screen.getAllByTestId('block-card');
      expect(first).toHaveAttribute('data-state', 'pendiente');
    });
    const [first] = screen.getAllByTestId('block-card');
    expect(
      within(first as HTMLElement)
        .getAllByTestId('slot-chip')
        .map((chip) => chip.textContent),
    ).toEqual(['Smart TV', 'Vale de compras']);
  });

  it('con la rifa en borrador, Repetir sorteo está deshabilitado', async () => {
    const { rifa } = setup('borrador');
    renderApp(`/admin/rifas/${rifa.id}/bloques`);
    await screen.findByTestId('prize-inventory');
    const [drawn] = await screen.findAllByTestId('block-card');
    expect(
      within(drawn as HTMLElement).getByRole('button', { name: /Repetir sorteo/ }),
    ).toBeDisabled();
  });

  it('el botón Resultados lleva a /admin/rifas/<id>/resultados', async () => {
    const { rifa } = setup();
    renderApp(`/admin/rifas/${rifa.id}/bloques`);
    const link = await screen.findByRole('link', { name: /Resultados/ });
    expect(link).toHaveAttribute('href', `/admin/rifas/${rifa.id}/resultados`);
  });
});
