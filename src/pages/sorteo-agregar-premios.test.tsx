import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';

import { setMockSession } from '@/mocks/handlers/auth.handlers';
import { MOCK_EVENT_ID } from '@/mocks/handlers/event-participants.handlers';
import { blockRequests, seedBlock, seedPrize, seedRaffle } from '@/mocks/handlers/raffles.handlers';
import { server } from '@/mocks/node';
import { renderApp } from '@/test/render-app';

const HELP = '¿Falta un premio? Subí su cantidad en el inventario y aparece acá.';

/** Termo ×3 y TV ×2 sin asignar, y un bloque pendiente con un Vale. */
function setup(estado: 'abierto' | 'cerrado' = 'abierto') {
  const sorteo = seedRaffle(MOCK_EVENT_ID, { nombre: 'Sorteo de cierre', estado });
  const termo = seedPrize(sorteo.id, 'Termo UNO', 3);
  const tv = seedPrize(sorteo.id, 'Smart TV', 2);
  const vale = seedPrize(sorteo.id, 'Vale', 1);
  const block = seedBlock(sorteo.id, { lugares: [[vale.id, 1]] });
  return { sorteo, termo, tv, vale, block };
}

async function openDialog(sorteoId: string) {
  const user = userEvent.setup();
  renderApp(`/admin/sorteos/${sorteoId}/bloques`);
  await user.click(await screen.findByRole('button', { name: /Agregar premios/ }));
  const dialog = await screen.findByRole('dialog', { name: 'Agregar premios al Bloque 1' });
  return { user, dialog };
}

const qty = (dialog: HTMLElement, name: string) =>
  within(dialog).getByRole('status', { name: new RegExp(`^${name}:`) });

describe('Agregar premios a un bloque', () => {
  beforeEach(() => {
    setMockSession(true);
    blockRequests.length = 0;
  });

  it('el botón está a la vista en un bloque pendiente y no en uno sorteado ni con el sorteo cerrado', async () => {
    const { sorteo, termo } = setup();
    seedBlock(sorteo.id, { estado: 'sorteado', lugares: [[termo.id, 1]] });
    renderApp(`/admin/sorteos/${sorteo.id}/bloques`);
    const [pending, drawn] = await screen.findAllByTestId('block-card');
    const button = within(pending as HTMLElement).getByRole('button', { name: /Agregar premios/ });
    expect(button).toBeVisible();
    expect(button).toHaveClass('min-h-11');
    expect(
      within(drawn as HTMLElement).queryByRole('button', { name: /Agregar premios/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText('Sin asignar · usá "Agregar premios" en un bloque'),
    ).toBeInTheDocument();
  });

  it('con el sorteo cerrado no hay botón', async () => {
    const { sorteo } = setup('cerrado');
    renderApp(`/admin/sorteos/${sorteo.id}/bloques`);
    await screen.findByTestId('block-card');
    expect(screen.queryByRole('button', { name: /Agregar premios/ })).not.toBeInTheDocument();
  });

  it('elige cantidades de dos premios y las agrega con un solo pedido', async () => {
    const { sorteo, termo, tv } = setup();
    const { user, dialog } = await openDialog(sorteo.id);
    expect(dialog).toHaveTextContent(HELP);
    const rows = within(dialog).getAllByTestId('add-prize-row');
    expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringContaining('Termo UNO'),
      expect.stringContaining('Smart TV'),
    ]);
    expect(rows[0]).toHaveTextContent('3 sin asignar');
    const save = within(dialog).getByRole('button', { name: 'Agregar premios' });
    expect(save).toBeDisabled();

    await user.click(within(dialog).getByRole('button', { name: 'Sumar uno de Termo UNO' }));
    await user.click(within(dialog).getByRole('button', { name: 'Sumar uno de Termo UNO' }));
    // Tocar el nombre suma 1.
    await user.click(within(dialog).getByRole('button', { name: /^Smart TV/ }));
    expect(qty(dialog, 'Termo UNO')).toHaveTextContent('2');
    expect(qty(dialog, 'Smart TV')).toHaveTextContent('1');

    await user.click(within(dialog).getByRole('button', { name: 'Agregar 3 premios' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(blockRequests.at(-1)).toEqual({
      route: 'lugares',
      body: {
        premios: [
          { premioId: termo.id, cantidad: 2 },
          { premioId: tv.id, cantidad: 1 },
        ],
      },
    });
    expect(await screen.findByText('Agregamos 3 premios al Bloque 1')).toBeInTheDocument();
    const [card] = screen.getAllByTestId('block-card');
    await waitFor(() =>
      expect(within(card as HTMLElement).getByTestId('block-count')).toHaveTextContent('4 premios'),
    );
  });

  it('el selector no pasa de lo que queda sin asignar', async () => {
    const { sorteo } = setup();
    const { user, dialog } = await openDialog(sorteo.id);
    const plus = within(dialog).getByRole('button', { name: 'Sumar uno de Smart TV' });
    for (let index = 0; index < 5; index += 1) await user.click(plus);
    expect(qty(dialog, 'Smart TV')).toHaveTextContent('2');
    expect(plus).toBeDisabled();
    await user.click(within(dialog).getByRole('button', { name: /^Smart TV/ }));
    expect(qty(dialog, 'Smart TV')).toHaveTextContent('2');
    const minus = within(dialog).getByRole('button', { name: 'Quitar uno de Smart TV' });
    await user.click(minus);
    await user.click(minus);
    expect(minus).toBeDisabled();
    expect(within(dialog).getByRole('button', { name: 'Agregar premios' })).toBeDisabled();
  });

  it('sin premios sin asignar muestra solo la ayuda, sin lista', async () => {
    const sorteo = seedRaffle(MOCK_EVENT_ID, { nombre: 'Sorteo', estado: 'abierto' });
    const vale = seedPrize(sorteo.id, 'Vale', 1);
    seedBlock(sorteo.id, { lugares: [[vale.id, 1]] });
    const { dialog } = await openDialog(sorteo.id);
    expect(dialog).toHaveTextContent(HELP);
    expect(within(dialog).queryByRole('list')).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: /^Agregar/ })).not.toBeInTheDocument();
  });

  it('con un 409 el diálogo queda abierto, con lo elegido y el mensaje de la API', async () => {
    const { sorteo } = setup();
    server.use(
      http.post('/api/bloques/:bloqueId/lugares', () =>
        HttpResponse.json(
          {
            message: 'De "Termo UNO" quedan 1 sin asignar.',
            data: null,
            title: 'No alcanzan los premios',
            success: false,
            statusCode: 409,
          },
          { status: 409 },
        ),
      ),
    );
    const { user, dialog } = await openDialog(sorteo.id);
    await user.click(within(dialog).getByRole('button', { name: 'Sumar uno de Termo UNO' }));
    await user.click(within(dialog).getByRole('button', { name: 'Agregar 1 premio' }));
    expect(await within(dialog).findByTestId('add-prizes-error')).toHaveTextContent(
      'De "Termo UNO" quedan 1 sin asignar.',
    );
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(qty(dialog, 'Termo UNO')).toHaveTextContent('1');
  });

  it('con más de 8 premios sin asignar hay buscador', async () => {
    const sorteo = seedRaffle(MOCK_EVENT_ID, { nombre: 'Sorteo', estado: 'abierto' });
    for (let index = 1; index <= 9; index += 1) seedPrize(sorteo.id, `Premio ${index}`, 1);
    seedBlock(sorteo.id);
    const { user, dialog } = await openDialog(sorteo.id);
    await user.type(within(dialog).getByRole('searchbox', { name: 'Buscar premio' }), 'premio 7');
    expect(within(dialog).getAllByTestId('add-prize-row')).toHaveLength(1);
  });
});
