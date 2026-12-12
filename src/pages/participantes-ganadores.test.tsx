import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';

import { setMockSession } from '@/mocks/handlers/auth.handlers';
import {
  MOCK_EVENT_ID,
  MOCK_WINNER_PARTICIPANT_ID,
} from '@/mocks/handlers/event-participants.handlers';
import { seedDrawnBlock, seedPrize, seedRaffle } from '@/mocks/handlers/raffles.handlers';
import { renderApp } from '@/test/render-app';

const PATH = `/admin/participantes?evento=${MOCK_EVENT_ID}`;

/** Elena (boleto 5) ganó un Smart TV en el bloque 1 del sorteo. */
function seedWinner() {
  const sorteo = seedRaffle(MOCK_EVENT_ID, { nombre: 'Sorteo de cierre', estado: 'abierto' });
  const tv = seedPrize(sorteo.id, 'Smart TV', 1);
  seedDrawnBlock(sorteo.id, tv.id, [
    { participantId: MOCK_WINNER_PARTICIPANT_ID, boleto: 5, nombre: 'Elena Cruz' },
  ]);
}

async function openList() {
  const result = renderApp(PATH);
  await screen.findByText('Ana Torres', undefined, { timeout: 8000 });
  return result;
}

const rowOf = (name: string) =>
  within(screen.getByRole('table')).getByText(name).closest('tr') as HTMLElement;

describe('/admin/participantes: ganadores', () => {
  beforeEach(() => setMockSession(true));

  it('el resumen cuenta a los ganadores del evento', async () => {
    seedWinner();
    await openList();
    await waitFor(() => expect(screen.getByTestId('summary-ganadores')).toHaveTextContent('1'));
  });

  it('el resumen muestra 0 si nadie ganó', async () => {
    await openList();
    await waitFor(() => expect(screen.getByTestId('summary-ganadores')).toHaveTextContent('0'));
    expect(screen.queryByTestId('winner-mark')).not.toBeInTheDocument();
  });

  it('la fila del ganador lleva la marca "Ganó · <premio>" con el sorteo y el bloque en el tooltip', async () => {
    seedWinner();
    await openList();
    const mark = await within(rowOf('Elena Cruz')).findByTestId('winner-mark');
    expect(mark).toHaveTextContent('Ganó · Smart TV');
    expect(mark).toHaveAttribute('title', expect.stringContaining('Sorteo de cierre · Bloque 1'));
    expect(within(rowOf('Ana Torres')).queryByTestId('winner-mark')).not.toBeInTheDocument();
  });

  it('"Quitar de la lista" queda deshabilitado para un ganador, con su explicación', async () => {
    seedWinner();
    const user = userEvent.setup();
    await openList();
    await within(rowOf('Elena Cruz')).findByTestId('winner-mark');
    await user.click(
      within(rowOf('Elena Cruz')).getByRole('button', { name: /Acciones de Elena/ }),
    );
    const item = await screen.findByRole('menuitem', { name: /Quitar de la lista/ });
    expect(item).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByText('Ganó un premio en este evento.')).toBeInTheDocument();
  });

  it('un participante que no ganó sí se puede quitar', async () => {
    seedWinner();
    const user = userEvent.setup();
    await openList();
    await user.click(within(rowOf('Ana Torres')).getByRole('button', { name: /Acciones de Ana/ }));
    const item = await screen.findByRole('menuitem', { name: /Quitar de la lista/ });
    expect(item).not.toHaveAttribute('aria-disabled', 'true');
  });

  it('el filtro Ganadores muestra a los ganadores con su premio, el sorteo y el bloque', async () => {
    seedWinner();
    const user = userEvent.setup();
    const { router } = await openList();
    await user.click(screen.getByRole('radio', { name: 'Ganadores' }));
    await waitFor(() =>
      expect(router.state.location.search).toMatchObject({ estado: 'ganadores' }),
    );
    const rows = await screen.findAllByTestId('event-winner');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toHaveTextContent('#005');
    expect(rows[0]).toHaveTextContent('Elena Cruz');
    expect(rows[0]).toHaveTextContent('Ganó · Smart TV');
    expect(rows[0]).toHaveTextContent('Sorteo de cierre · Bloque 1');
    expect(screen.queryByText('Ana Torres')).not.toBeInTheDocument();
  });

  it('el filtro Ganadores sin ganadores avisa', async () => {
    const user = userEvent.setup();
    await openList();
    await user.click(screen.getByRole('radio', { name: 'Ganadores' }));
    expect(await screen.findByText('Todavía no hay ganadores en este evento.')).toBeInTheDocument();
  });
});
