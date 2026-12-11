import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';

import { setMockSession } from '@/mocks/handlers/auth.handlers';
import { setEventsMock } from '@/mocks/handlers/events.handlers';
import { MOCK_EVENT_ID } from '@/mocks/handlers/event-participants.handlers';
import { getMockRaffle, seedPrize, seedRaffle } from '@/mocks/handlers/raffles.handlers';
import { server } from '@/mocks/node';
import { renderApp } from '@/test/render-app';

const PATH = '/admin/rifas';

async function openPage(path = `${PATH}?evento=${MOCK_EVENT_ID}`) {
  const result = renderApp(path);
  await screen.findByRole('heading', { level: 1, name: 'Rifas' }, { timeout: 8000 });
  return result;
}

function cardOf(name: string) {
  return screen.getByText(name).closest('[data-testid="raffle-card"]') as HTMLElement;
}

async function openAction(user: ReturnType<typeof userEvent.setup>, name: string, action: string) {
  await user.click(await screen.findByRole('button', { name: `Más acciones de ${name}` }));
  await user.click(await screen.findByRole('menuitem', { name: action }));
}

describe('/admin/rifas', () => {
  beforeEach(() => {
    setMockSession(true);
    localStorage.clear();
  });

  it('lista las rifas del evento con estado, premios y lugares', async () => {
    const rifa = seedRaffle(MOCK_EVENT_ID, { nombre: 'Rifa de cierre', estado: 'abierta' });
    seedPrize(rifa.id, 'Smart TV', 1);
    seedPrize(rifa.id, 'Vale de compras', 3);
    await openPage();
    const card = within(await screen.findByTestId('raffle-card'));
    expect(card.getByText('Rifa de cierre')).toBeInTheDocument();
    expect(card.getByTestId('raffle-state')).toHaveTextContent('Abierta');
    expect(card.getByText('2 premios · 4 lugares')).toBeInTheDocument();
    expect(card.getByRole('link', { name: 'Abrir' })).toHaveAttribute(
      'href',
      `/admin/rifas/${rifa.id}/bloques`,
    );
    expect(screen.getByLabelText('Evento')).toHaveValue(MOCK_EVENT_ID);
  });

  it('sin ?evento= usa un evento y lo deja en la URL', async () => {
    const { router } = await openPage(PATH);
    await waitFor(() =>
      expect(router.state.location.search).toMatchObject({ evento: expect.any(String) }),
    );
  });

  it('cambiar el evento actualiza la URL y recuerda la elección', async () => {
    const { router } = await openPage();
    const other = '00000000-0000-4000-8000-000000000e02';
    await userEvent.setup().selectOptions(await screen.findByLabelText('Evento'), other);
    await waitFor(() => expect(router.state.location.search).toMatchObject({ evento: other }));
    expect(localStorage.getItem('album-rifas-evento')).toBe(other);
  });

  it('sin rifas muestra el vacío y Crear rifa abre el formulario', async () => {
    await openPage();
    expect(await screen.findByText('Este evento todavía no tiene rifas.')).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Crear rifa' }));
    expect(await screen.findByRole('dialog', { name: 'Nueva rifa' })).toBeInTheDocument();
  });

  it('sin eventos lleva a Eventos', async () => {
    setEventsMock([]);
    renderApp(PATH);
    expect(
      await screen.findByText(/Todavía no hay eventos/, undefined, { timeout: 8000 }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ir a Eventos' })).toHaveAttribute(
      'href',
      '/admin/eventos',
    );
  });

  it('con error muestra Reintentar y se recupera', async () => {
    server.use(
      http.get('/api/eventos/:eventoId/rifas', () =>
        HttpResponse.json(
          {
            statusCode: 500,
            title: 'Algo salió mal.',
            message: 'Probá de nuevo.',
            success: false,
            data: null,
          },
          { status: 500 },
        ),
      ),
    );
    await openPage();
    const retry = await screen.findByRole('button', { name: 'Reintentar' });
    server.resetHandlers();
    seedRaffle(MOCK_EVENT_ID, { nombre: 'Rifa recuperada' });
    await userEvent.setup().click(retry);
    expect(await screen.findByText('Rifa recuperada')).toBeInTheDocument();
  });

  it('crea una rifa desde el modal', async () => {
    await openPage();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Nueva rifa' }));
    const dialog = await screen.findByRole('dialog', { name: 'Nueva rifa' });
    await user.click(within(dialog).getByRole('button', { name: 'Crear rifa' }));
    expect(await within(dialog).findByText(/Escribí el nombre de la rifa/)).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText('Nombre'), 'Rifa nueva');
    await user.click(within(dialog).getByRole('button', { name: 'Crear rifa' }));
    expect(await screen.findByText('Rifa nueva')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(within(cardOf('Rifa nueva')).getByTestId('raffle-state')).toHaveTextContent('Borrador');
  });

  it('edita una rifa', async () => {
    seedRaffle(MOCK_EVENT_ID, { nombre: 'Rifa vieja' });
    await openPage();
    const user = userEvent.setup();
    await openAction(user, 'Rifa vieja', 'Editar');
    const dialog = await screen.findByRole('dialog', { name: 'Editar rifa' });
    const name = within(dialog).getByLabelText('Nombre');
    await user.clear(name);
    await user.type(name, 'Rifa editada');
    await user.click(within(dialog).getByRole('button', { name: 'Guardar cambios' }));
    expect(await screen.findByText('Rifa editada')).toBeInTheDocument();
    expect(screen.queryByText('Rifa vieja')).not.toBeInTheDocument();
  });

  it('cambia el estado desde el menú', async () => {
    const rifa = seedRaffle(MOCK_EVENT_ID, { nombre: 'Rifa de estado' });
    await openPage();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Más acciones de Rifa de estado' }));
    const trigger = await screen.findByRole('menuitem', { name: 'Cambiar estado' });
    trigger.focus();
    await user.keyboard('{ArrowRight}');
    const option = await screen.findByRole('menuitem', { name: 'Abierta' });
    option.focus();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(getMockRaffle(rifa.id)?.estado).toBe('abierta'));
    await waitFor(() =>
      expect(within(cardOf('Rifa de estado')).getByTestId('raffle-state')).toHaveTextContent(
        'Abierta',
      ),
    );
  });

  it('elimina una rifa tras confirmar', async () => {
    seedRaffle(MOCK_EVENT_ID, { nombre: 'Rifa a borrar' });
    await openPage();
    const user = userEvent.setup();
    await openAction(user, 'Rifa a borrar', 'Eliminar');
    expect(
      await screen.findByText(
        'Se elimina la rifa "Rifa a borrar" con su inventario. No se puede deshacer.',
      ),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Eliminar' }));
    await waitFor(() => expect(screen.queryByText('Rifa a borrar')).not.toBeInTheDocument());
  });
});
