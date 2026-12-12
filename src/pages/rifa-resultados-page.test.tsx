import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { toast } from 'sonner';

import { setMockSession } from '@/mocks/handlers/auth.handlers';
import { MOCK_EVENT_ID } from '@/mocks/handlers/event-participants.handlers';
import { seedBlock, seedPrize, seedRaffle } from '@/mocks/handlers/raffles.handlers';
import { renderApp } from '@/test/render-app';

async function openResults(id: string) {
  const result = renderApp(`/admin/rifas/${id}/resultados`);
  await screen.findByRole('heading', { level: 1 }, { timeout: 8000 });
  return result;
}

describe('/admin/rifas/$id/resultados', () => {
  beforeEach(() => setMockSession(true));

  it('muestra el encabezado, los totales, una tarjeta por bloque sorteado y "Sin sortear"', async () => {
    const rifa = seedRaffle(MOCK_EVENT_ID, { nombre: 'Rifa de cierre', estado: 'abierta' });
    const tv = seedPrize(rifa.id, 'Smart TV', 1);
    const vale = seedPrize(rifa.id, 'Vale de compras', 3, { foto: true });
    seedBlock(rifa.id, {
      estado: 'sorteado',
      lugares: [
        [tv.id, 1],
        [vale.id, 1],
      ],
    });
    seedBlock(rifa.id, { lugares: [[vale.id, 2]] });
    await openResults(rifa.id);

    expect(screen.getByRole('heading', { level: 1, name: 'Rifa de cierre' })).toBeInTheDocument();
    expect(screen.getByText(/^Resultados · /)).toBeInTheDocument();
    expect(screen.getByTestId('total-premios')).toHaveTextContent('4');
    expect(screen.getByTestId('total-sorteados')).toHaveTextContent('2');
    expect(screen.getByTestId('total-sin-sortear')).toHaveTextContent('2');
    expect(screen.getByTestId('total-ganadores')).toHaveTextContent('2');

    const cards = screen.getAllByTestId('result-block');
    expect(cards).toHaveLength(1);
    expect(cards[0]).toHaveTextContent(/Bloque 1 · /);
    const rows = within(cards[0] as HTMLElement).getAllByTestId('result-winner');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent('#047');
    expect(rows[0]).toHaveTextContent('Ana Torres');
    expect(rows[0]).toHaveTextContent('0801-1990-00047');
    expect(rows[0]).toHaveTextContent('Smart TV');
    expect(
      within(rows[1] as HTMLElement).getByRole('presentation', { hidden: true }),
    ).toHaveAttribute('src', expect.stringContaining('/foto'));

    expect(
      within(screen.getByTestId('unraffled')).getByText('Vale de compras ×2'),
    ).toBeInTheDocument();
  });

  it('Descargar CSV es un enlace normal al endpoint', async () => {
    const rifa = seedRaffle(MOCK_EVENT_ID, { nombre: 'Rifa de cierre', estado: 'abierta' });
    seedPrize(rifa.id, 'Smart TV', 1);
    await openResults(rifa.id);
    const link = screen.getByRole('link', { name: /Descargar CSV/ });
    expect(link).toHaveAttribute('href', `/api/rifas/${rifa.id}/resultados.csv`);
    expect(link).toHaveAttribute('download');
  });

  it('sin bloques sorteados: "Todavía no se sorteó ningún bloque."', async () => {
    const rifa = seedRaffle(MOCK_EVENT_ID, { nombre: 'Rifa de cierre', estado: 'abierta' });
    const tv = seedPrize(rifa.id, 'Smart TV', 1);
    seedBlock(rifa.id, { lugares: [[tv.id, 1]] });
    await openResults(rifa.id);
    expect(screen.getByText('Todavía no se sorteó ningún bloque.')).toBeInTheDocument();
    expect(screen.queryAllByTestId('result-block')).toHaveLength(0);
    expect(screen.getByTestId('total-ganadores')).toHaveTextContent('0');
    expect(within(screen.getByTestId('unraffled')).getByText('Smart TV ×1')).toBeInTheDocument();
  });

  it('si ya se sorteó todo: "Se sortearon todos los premios."', async () => {
    const rifa = seedRaffle(MOCK_EVENT_ID, { nombre: 'Rifa de cierre', estado: 'cerrada' });
    const tv = seedPrize(rifa.id, 'Smart TV', 1);
    seedBlock(rifa.id, { estado: 'sorteado', lugares: [[tv.id, 1]] });
    await openResults(rifa.id);
    expect(screen.getByText('Se sortearon todos los premios.')).toBeInTheDocument();
    expect(screen.getByTestId('total-sin-sortear')).toHaveTextContent('0');
  });

  it('el menú ⋮ de una rifa tiene la opción Resultados', async () => {
    const rifa = seedRaffle(MOCK_EVENT_ID, { nombre: 'Rifa de cierre', estado: 'abierta' });
    const user = userEvent.setup();
    const { router } = renderApp(`/admin/rifas?evento=${MOCK_EVENT_ID}`);
    await user.click(await screen.findByRole('button', { name: 'Más acciones de Rifa de cierre' }));
    await user.click(await screen.findByRole('menuitem', { name: /Resultados/ }));
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(`/admin/rifas/${rifa.id}/resultados`),
    );
  });

  it('si la rifa no existe avisa y vuelve a /admin/rifas', async () => {
    const warning = vi.spyOn(toast, 'warning');
    const { router } = renderApp('/admin/rifas/00000000-0000-4000-8000-000000000999/resultados');
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/rifas'));
    expect(warning).toHaveBeenCalledWith('Esa rifa ya no existe.');
  });
});
