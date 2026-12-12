import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { toast } from 'sonner';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { setMockSession } from '@/mocks/handlers/auth.handlers';
import { server } from '@/mocks/node';
import { renderApp } from '@/test/render-app';

async function openPage(path = '/admin/eventos') {
  const result = renderApp(path);
  await screen.findByRole('heading', { level: 1, name: 'Eventos' }, { timeout: 8000 });
  return result;
}

function cardOf(name: string) {
  return screen.getByText(name).closest('li') as HTMLElement;
}

async function openAction(user: ReturnType<typeof userEvent.setup>, name: string, action: string) {
  await user.click(await screen.findByRole('button', { name: `Más acciones de ${name}` }));
  await user.click(await screen.findByRole('menuitem', { name: action }));
}

describe('/admin/eventos', () => {
  // "Hoy" fijo (solo `Date`; los timers siguen reales) para que próximos/anteriores no cambien.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 9, 12, 0, 0));
  });
  afterEach(() => vi.useRealTimers());

  it('separa Próximos y Anteriores, cada uno con su cantidad, y muestra la fecha en español y la URL', async () => {
    setMockSession(true);
    await openPage();
    expect(await screen.findByText('Fiesta de fin de año')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Próximos · 1' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Anteriores · 1' })).toBeInTheDocument();
    const proximos = within(screen.getByRole('list', { name: 'Próximos' }));
    expect(proximos.getByText('Fiesta de fin de año')).toBeInTheDocument();
    const anteriores = within(screen.getByRole('list', { name: 'Anteriores' }));
    expect(anteriores.getByText('Día de la familia UNO')).toBeInTheDocument();
    expect(cardOf('Fiesta de fin de año')).toHaveTextContent('20 de diciembre de 2026');
    expect(cardOf('Fiesta de fin de año')).toHaveTextContent('/evento/fiesta-de-fin-de-ano');
  });

  it('el enlace de la tarjeta es un link real que abre en otra pestaña', async () => {
    setMockSession(true);
    await openPage();
    await screen.findByText('Fiesta de fin de año');
    const link = within(cardOf('Fiesta de fin de año')).getByRole('link', {
      name: 'Abrir Fiesta de fin de año en otra pestaña',
    });
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(link).toHaveAttribute('href', expect.stringMatching(/\/evento\/fiesta-de-fin-de-ano$/));
  });

  it('sin descripción la tarjeta no muestra nada en su lugar', async () => {
    setMockSession(true);
    await openPage();
    await screen.findByText('Día de la familia UNO');
    expect(screen.queryByText('Sin descripción')).not.toBeInTheDocument();
  });

  it('cada tarjeta tiene lápiz, "Ver QR" y un menú solo con Copiar enlace y Eliminar', async () => {
    setMockSession(true);
    const user = userEvent.setup();
    await openPage();
    const card = within(
      await screen.findByText('Fiesta de fin de año').then(() => cardOf('Fiesta de fin de año')),
    );
    expect(card.getByRole('button', { name: 'Editar Fiesta de fin de año' })).toBeInTheDocument();
    expect(card.getByRole('button', { name: 'Ver QR' })).toBeInTheDocument();
    await user.click(card.getByRole('button', { name: 'Más acciones de Fiesta de fin de año' }));
    expect(await screen.findByRole('menuitem', { name: /Ver participantes/ })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: /Copiar enlace/ })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: /Eliminar/ })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: /Editar/ })).not.toBeInTheDocument();
  });

  it('muestra el Skeleton al cargar y el vacío sin eventos', async () => {
    setMockSession(true);
    server.use(
      http.get('/api/eventos', () =>
        HttpResponse.json({
          statusCode: 200,
          title: 'Eventos',
          message: 'Lista de eventos.',
          success: true,
          data: { eventos: [] },
        }),
      ),
    );
    await openPage();
    expect(screen.getByRole('status', { name: 'Cargando eventos' })).toBeInTheDocument();
    expect(
      await screen.findByText('Todavía no hay eventos. Tocá «Nuevo evento» para crear el primero.'),
    ).toBeInTheDocument();
  });

  it('muestra el error de la lista con Reintentar', async () => {
    setMockSession(true);
    server.use(
      http.get('/api/eventos', () =>
        HttpResponse.json(
          {
            statusCode: 500,
            title: 'Error del servidor',
            message: 'Falló.',
            success: false,
            data: null,
          },
          { status: 500 },
        ),
      ),
    );
    await openPage();
    expect(
      await screen.findByText('Error del servidor', {}, { timeout: 15_000 }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeInTheDocument();
  }, 20_000);

  it('crea un evento: la vista previa sigue el nombre y el slug sale generado', async () => {
    setMockSession(true);
    const user = userEvent.setup();
    await openPage();
    await user.click(await screen.findByRole('button', { name: 'Nuevo evento' }));

    const dialog = await screen.findByRole('dialog', { name: 'Nuevo evento' });
    await user.type(within(dialog).getByLabelText('Nombre'), 'Cena de Gala Año 2027');
    expect(within(dialog).getByTestId('slug-preview')).toHaveTextContent(
      '/evento/cena-de-gala-ano-2027',
    );
    await user.type(within(dialog).getByLabelText('Fecha'), '2027-01-15');
    await user.click(within(dialog).getByRole('button', { name: 'Crear evento' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await screen.findByText('Cena de Gala Año 2027')).toBeInTheDocument();
    expect(cardOf('Cena de Gala Año 2027')).toHaveTextContent('/evento/cena-de-gala-ano-2027');
  });

  it('avisa si la fecha ya pasó, sin bloquear el envío', async () => {
    setMockSession(true);
    const user = userEvent.setup();
    await openPage();
    await user.click(await screen.findByRole('button', { name: 'Nuevo evento' }));
    const dialog = await screen.findByRole('dialog', { name: 'Nuevo evento' });
    expect(within(dialog).queryByRole('note')).not.toBeInTheDocument();

    await user.type(within(dialog).getByLabelText('Nombre'), 'Evento viejo');
    const date = within(dialog).getByLabelText('Fecha');
    await user.type(date, '2026-12-01');
    const note = await within(dialog).findByRole('note');
    expect(note).toHaveTextContent('Esa fecha ya pasó. Revisá el año si el evento es próximo.');
    expect(date.getAttribute('aria-describedby')).toContain(note.id);

    await user.click(within(dialog).getByRole('button', { name: 'Crear evento' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await screen.findByText('Evento viejo')).toBeInTheDocument();
  });

  it('el modal de alta y los campos usan los textos nuevos', async () => {
    setMockSession(true);
    const user = userEvent.setup();
    await openPage();
    await user.click(await screen.findByRole('button', { name: 'Nuevo evento' }));
    const dialog = await screen.findByRole('dialog', { name: 'Nuevo evento' });
    expect(dialog).toHaveTextContent(
      'El nombre y la fecha son obligatorios. El enlace se genera con el nombre.',
    );
    expect(within(dialog).getByLabelText('Enlace (opcional)')).toHaveAttribute(
      'placeholder',
      'Ej.: cena-2027',
    );
    expect(within(dialog).getByLabelText(/Descripción/)).toHaveAttribute(
      'placeholder',
      'Ej.: Salón principal, 7:00 p. m.',
    );
  });

  it('valida el formulario sin llamar a la API', async () => {
    setMockSession(true);
    const user = userEvent.setup();
    await openPage();
    await user.click(await screen.findByRole('button', { name: 'Nuevo evento' }));
    const dialog = await screen.findByRole('dialog', { name: 'Nuevo evento' });
    await user.click(within(dialog).getByRole('button', { name: 'Crear evento' }));
    expect(
      await within(dialog).findByText('Escribí el nombre del evento (3 a 120 caracteres).'),
    ).toBeInTheDocument();
    expect(within(dialog).getByText('Elegí la fecha del evento.')).toBeInTheDocument();
  });

  it('pone el 409 del slug en el campo Enlace', async () => {
    setMockSession(true);
    const user = userEvent.setup();
    await openPage();
    await user.click(await screen.findByRole('button', { name: 'Nuevo evento' }));
    const dialog = await screen.findByRole('dialog', { name: 'Nuevo evento' });
    await user.type(within(dialog).getByLabelText('Nombre'), 'Otra fiesta');
    await user.type(within(dialog).getByLabelText('Fecha'), '2027-01-15');
    await user.type(within(dialog).getByLabelText(/Enlace/), 'fiesta-de-fin-de-ano');
    await user.click(within(dialog).getByRole('button', { name: 'Crear evento' }));

    expect(
      await within(dialog).findByText('Ya hay un evento con ese enlace. Elegí otro.'),
    ).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/Enlace/)).toHaveAttribute('aria-invalid', 'true');
  });

  it('al editar el enlace avisa antes de guardar y muestra el warnings de la API', async () => {
    setMockSession(true);
    const warning = vi.spyOn(toast, 'warning');
    const user = userEvent.setup();
    await openPage();
    await user.click(await screen.findByRole('button', { name: 'Editar Fiesta de fin de año' }));

    const dialog = await screen.findByRole('dialog', { name: 'Editar evento' });
    expect(within(dialog).queryByRole('note')).not.toBeInTheDocument();
    const slug = within(dialog).getByLabelText(/Enlace/);
    await user.clear(slug);
    await user.type(slug, 'fiesta-2026');
    expect(within(dialog).getByRole('note')).toHaveTextContent(
      'Si cambiás el enlace, los QR impresos dejan de funcionar.',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Guardar cambios' }));

    await waitFor(() =>
      expect(warning).toHaveBeenCalledWith(
        'El enlace del evento cambió: los QR impresos antes dejan de funcionar.',
        expect.anything(),
      ),
    );
    expect(await screen.findByText('/evento/fiesta-2026')).toBeInTheDocument();
  });

  it('el QR muestra la imagen y los dos botones de descarga', async () => {
    setMockSession(true);
    const user = userEvent.setup();
    await openPage();
    await user.click(
      within(
        await screen.findByText('Fiesta de fin de año').then(() => cardOf('Fiesta de fin de año')),
      ).getByRole('button', { name: 'Ver QR' }),
    );

    const dialog = await screen.findByRole('dialog', { name: 'QR del evento' });
    expect(within(dialog).getByText('Fiesta de fin de año')).toBeInTheDocument();
    expect(within(dialog).getByText(/\/evento\/fiesta-de-fin-de-ano$/)).toBeInTheDocument();
    expect(await within(dialog).findByRole('img', { name: /Código QR/ })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Descargar PNG' })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Descargar SVG' })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Copiar enlace' })).toBeInTheDocument();
  });

  it('elimina un evento tras confirmar', async () => {
    setMockSession(true);
    const user = userEvent.setup();
    await openPage();
    await openAction(user, 'Fiesta de fin de año', 'Eliminar');
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent('¿Eliminar «Fiesta de fin de año»?');
    expect(dialog).toHaveTextContent('Se borra el evento, y su enlace y su QR dejan de funcionar.');
    await user.click(within(dialog).getByRole('button', { name: 'Eliminar' }));
    await waitFor(() => expect(screen.queryByText('Fiesta de fin de año')).not.toBeInTheDocument());
  });

  it('muestra el 409 al eliminar con su title y message', async () => {
    setMockSession(true);
    const user = userEvent.setup();
    await openPage();
    await openAction(user, 'Día de la familia UNO', 'Eliminar');
    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: 'Eliminar' }));
    expect(await within(dialog).findByText('No se puede eliminar')).toBeInTheDocument();
    expect(
      within(dialog).getByText('El evento ya tiene participantes, fotos o sorteos.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Día de la familia UNO')).toBeInTheDocument();
  });
});

describe('sidebar y rutas', () => {
  it('marca Participantes como activo en /admin/participantes', async () => {
    setMockSession(true);
    renderApp('/admin/participantes');
    await screen.findByRole('heading', { level: 1, name: 'Participantes' }, { timeout: 8000 });
    const nav = screen.getByRole('link', { name: 'Participantes' });
    expect(nav.closest('[data-active]')).toHaveAttribute('data-active', 'true');
    expect(screen.getByRole('link', { name: 'Eventos' })).toHaveAttribute('data-active', 'false');
    const labels = screen.getAllByRole('link').map((link) => link.textContent);
    expect(labels.indexOf('Eventos')).toBeLessThan(labels.indexOf('Participantes'));
    expect(labels.indexOf('Participantes')).toBeLessThan(labels.indexOf('Sorteos'));
  });

  it('"Ver participantes" abre la lista de ese evento', async () => {
    setMockSession(true);
    const { router } = await openPage();
    const user = userEvent.setup();
    await screen.findByText('Día de la familia UNO');
    await openAction(user, 'Día de la familia UNO', 'Ver participantes');
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/participantes'));
    expect(router.state.location.search).toMatchObject({
      evento: '00000000-0000-4000-8000-000000000e02',
    });
    expect(await screen.findByText('José Ramírez', {}, { timeout: 8000 })).toBeInTheDocument();
  });

  it('/admin/contactos redirige a /admin/participantes conservando la búsqueda', async () => {
    setMockSession(true);
    const { router } = renderApp('/admin/contactos?buscar=ana');
    await screen.findByRole('heading', { level: 1, name: 'Participantes' }, { timeout: 8000 });
    expect(router.state.location.pathname).toBe('/admin/participantes');
    expect(router.state.location.search).toMatchObject({ buscar: 'ana' });
  });
});
