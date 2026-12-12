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

const PATH = '/admin/sorteos';

async function openPage(path = `${PATH}?evento=${MOCK_EVENT_ID}`) {
  const result = renderApp(path);
  await screen.findByRole('heading', { level: 1, name: 'Sorteos' }, { timeout: 8000 });
  return result;
}

function cardOf(name: string) {
  return screen.getByText(name).closest('[data-testid="raffle-card"]') as HTMLElement;
}

async function openAction(user: ReturnType<typeof userEvent.setup>, name: string, action: string) {
  await user.click(await screen.findByRole('button', { name: `Más acciones de ${name}` }));
  await user.click(await screen.findByRole('menuitem', { name: action }));
}

describe('/admin/sorteos', () => {
  beforeEach(() => {
    setMockSession(true);
    localStorage.clear();
  });

  it('lista los sorteos del evento con estado, premios y lugares', async () => {
    const sorteo = seedRaffle(MOCK_EVENT_ID, { nombre: 'Sorteo de cierre', estado: 'abierto' });
    seedPrize(sorteo.id, 'Smart TV', 1);
    seedPrize(sorteo.id, 'Vale de compras', 3);
    await openPage();
    const card = within(await screen.findByTestId('raffle-card'));
    expect(card.getByText('Sorteo de cierre')).toBeInTheDocument();
    expect(card.getByTestId('raffle-state')).toHaveTextContent('Abierto');
    expect(card.getByText('2 premios · 4 lugares')).toBeInTheDocument();
    expect(card.getByRole('link', { name: 'Abrir' })).toHaveAttribute(
      'href',
      `/admin/sorteos/${sorteo.id}/bloques`,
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
    expect(localStorage.getItem('album-sorteos-evento')).toBe(other);
  });

  it('sin sorteos muestra el vacío y Crear sorteo abre el formulario', async () => {
    await openPage();
    expect(await screen.findByText('Este evento todavía no tiene sorteos.')).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Crear sorteo' }));
    expect(await screen.findByRole('dialog', { name: 'Nuevo sorteo' })).toBeInTheDocument();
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
      http.get('/api/eventos/:eventoId/sorteos', () =>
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
    seedRaffle(MOCK_EVENT_ID, { nombre: 'Sorteo recuperada' });
    await userEvent.setup().click(retry);
    expect(await screen.findByText('Sorteo recuperada')).toBeInTheDocument();
  });

  it('crea un sorteo desde el modal', async () => {
    await openPage();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Nuevo sorteo' }));
    const dialog = await screen.findByRole('dialog', { name: 'Nuevo sorteo' });
    await user.click(within(dialog).getByRole('button', { name: 'Crear sorteo' }));
    expect(await within(dialog).findByText(/Escribí el nombre del sorteo/)).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText('Nombre'), 'Sorteo nuevo');
    await user.click(within(dialog).getByRole('button', { name: 'Crear sorteo' }));
    expect(await screen.findByText('Sorteo nuevo')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(within(cardOf('Sorteo nuevo')).getByTestId('raffle-state')).toHaveTextContent(
      'Borrador',
    );
  });

  it('edita un sorteo', async () => {
    seedRaffle(MOCK_EVENT_ID, { nombre: 'Sorteo vieja' });
    await openPage();
    const user = userEvent.setup();
    await openAction(user, 'Sorteo vieja', 'Editar');
    const dialog = await screen.findByRole('dialog', { name: 'Editar sorteo' });
    const name = within(dialog).getByLabelText('Nombre');
    await user.clear(name);
    await user.type(name, 'Sorteo editada');
    await user.click(within(dialog).getByRole('button', { name: 'Guardar cambios' }));
    expect(await screen.findByText('Sorteo editada')).toBeInTheDocument();
    expect(screen.queryByText('Sorteo vieja')).not.toBeInTheDocument();
  });

  it('cambia el estado desde el menú', async () => {
    const sorteo = seedRaffle(MOCK_EVENT_ID, { nombre: 'Sorteo de estado' });
    await openPage();
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole('button', { name: 'Más acciones de Sorteo de estado' }),
    );
    const trigger = await screen.findByRole('menuitem', { name: 'Cambiar estado' });
    trigger.focus();
    await user.keyboard('{ArrowRight}');
    const option = await screen.findByRole('menuitem', { name: 'Abierto' });
    option.focus();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(getMockRaffle(sorteo.id)?.estado).toBe('abierto'));
    await waitFor(() =>
      expect(within(cardOf('Sorteo de estado')).getByTestId('raffle-state')).toHaveTextContent(
        'Abierto',
      ),
    );
  });

  it('elimina un sorteo tras confirmar', async () => {
    seedRaffle(MOCK_EVENT_ID, { nombre: 'Sorteo a borrar' });
    await openPage();
    const user = userEvent.setup();
    await openAction(user, 'Sorteo a borrar', 'Eliminar');
    expect(
      await screen.findByText(
        'Se elimina el sorteo "Sorteo a borrar" con su inventario. No se puede deshacer.',
      ),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Eliminar' }));
    await waitFor(() => expect(screen.queryByText('Sorteo a borrar')).not.toBeInTheDocument());
  });
});
