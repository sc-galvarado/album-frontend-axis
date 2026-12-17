import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { setMockSession } from '@/mocks/handlers/auth.handlers';
import { MOCK_EVENT_ID } from '@/mocks/handlers/event-participants.handlers';
import { toAdminFoto } from '@/mocks/handlers/moderation.handlers';
import { TODAY_EVENT_SLUG } from '@/mocks/handlers/participants.handlers';
import {
  addPhotoMock,
  hidePhotoMock,
  seedAlbum,
  setAdminPhotosSession,
  showPhotoMock,
} from '@/mocks/handlers/photos.handlers';
import { server } from '@/mocks/node';
import { FakeEventSource } from '@/test/event-source';
import { FakeIntersectionObserver } from '@/test/intersection-observer';
import { renderApp } from '@/test/render-app';

const PATH = `/admin/eventos/${MOCK_EVENT_ID}/fotos`;

async function openPage(path = PATH) {
  setMockSession(true);
  const view = renderApp(path);
  await screen.findByRole('heading', { level: 1, name: 'Fiesta de fin de año' });
  return view;
}

/** Abre la pantalla con la lista ya cargada y el canal en vivo abierto. */
async function openList(path = PATH) {
  const view = await openPage(path);
  await waitFor(() => expect(rows().length).toBeGreaterThan(0));
  await waitFor(() => expect(FakeEventSource.instances.length).toBe(1));
  act(() => FakeEventSource.last.open());
  return view;
}

const rows = () => within(screen.getByRole('table')).getAllByRole('row').slice(1);
const rowIds = () =>
  rows().map((row) => row.querySelector<HTMLElement>('[data-foto-id]')?.dataset.fotoId);
const segment = (name: RegExp | string) => screen.getByRole('radio', { name });

function scrollTo(y: number) {
  Object.defineProperty(window, 'scrollY', { value: y, configurable: true });
  fireEvent.scroll(window);
}

/** Emite por el canal falso lo que el backend mandaría: `foto` como `FotoAdmin`. */
function emitPhoto(type: string, id: string) {
  act(() =>
    FakeEventSource.last.emit(type, {
      foto: toAdminFoto(id),
      resumen: { total: 0, visibles: 0, ocultas: 0 },
    }),
  );
}

describe('/admin/eventos/$id/fotos', () => {
  beforeEach(() => {
    FakeEventSource.install();
    Object.defineProperty(window, 'innerWidth', { value: 1280, configurable: true });
    Object.defineProperty(window, 'scrollY', { value: 0, configurable: true });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('muestra el encabezado, los contadores del segmentado y una fila por foto, con la oculta marcada', async () => {
    const ids = seedAlbum(TODAY_EVENT_SLUG, 5);
    hidePhotoMock(ids[1] ?? '');
    await openList();
    expect(screen.getByTestId('moderation-eyebrow')).toHaveTextContent('Moderación · 5 fotos');
    expect(segment(/Todas · 5/)).toBeInTheDocument();
    expect(segment(/Visibles · 4/)).toBeInTheDocument();
    expect(segment(/Ocultas · 1/)).toBeInTheDocument();
    expect(rows()).toHaveLength(5);
    const hidden = rows().filter((row) => row.dataset.oculta === 'true');
    expect(hidden).toHaveLength(1);
    expect(within(hidden[0] as HTMLElement).getByText('Oculta')).toBeInTheDocument();
    expect(within(hidden[0] as HTMLElement).getByRole('button', { name: 'Mostrar' })).toBeVisible();
    expect(screen.getAllByRole('button', { name: 'Ocultar' })).toHaveLength(4);
    // El autor (sin boleto) y la descripción o "Sin descripción".
    expect(screen.getAllByText(/^Subida por /).length).toBeGreaterThan(0);
    expect(screen.queryByText(/#\d{3}/)).not.toBeInTheDocument();
    expect(screen.getAllByText('Sin descripción').length).toBeGreaterThan(0);
    // El enlace para volver (el del menú lateral también se llama Eventos).
    const back = screen.getAllByRole('link', { name: 'Eventos' });
    expect(back.every((link) => link.getAttribute('href') === '/admin/eventos')).toBe(true);
    // La miniatura se pide perezosa.
    expect(rows()[0]?.querySelector('img')).toHaveAttribute('loading', 'lazy');
    await waitFor(() =>
      expect(screen.getByTestId('live-indicator')).toHaveAttribute('data-status', 'en-vivo'),
    );
    // El canal arranca desde el último cambio de la primera página.
    expect(FakeEventSource.last.url).toMatch(
      new RegExp(`/api/eventos/${MOCK_EVENT_ID}/fotos/eventos\\?desde=\\d+$`),
    );
    expect(FakeEventSource.last.withCredentials).toBe(true);
  });

  it('el segmentado filtra y vive en la URL (?estado=)', async () => {
    const ids = seedAlbum(TODAY_EVENT_SLUG, 4);
    hidePhotoMock(ids[0] ?? '');
    const { router } = await openList();
    const user = userEvent.setup();

    await user.click(segment(/Ocultas/));
    await waitFor(() => expect(router.state.location.search).toMatchObject({ estado: 'ocultas' }));
    await waitFor(() => expect(rows()).toHaveLength(1));
    expect(rowIds()).toEqual([ids[0]]);

    await user.click(segment(/Visibles/));
    await waitFor(() => expect(rows()).toHaveLength(3));
    expect(router.state.location.search).toMatchObject({ estado: 'visibles' });

    await user.click(segment(/Todas/));
    await waitFor(() => expect(rows()).toHaveLength(4));
    expect(router.state.location.search).toEqual({});
  });

  it('abre directo en el filtro de la URL y el vacío de ocultas lo explica', async () => {
    seedAlbum(TODAY_EVENT_SLUG, 2);
    await openPage(`${PATH}?estado=ocultas`);
    expect(await screen.findByText('No hay fotos ocultas.')).toBeInTheDocument();
    expect(segment(/Ocultas/)).toBeChecked();
  });

  it('un evento sin fotos: "Todavía no hay fotos en este evento." y el ZIP deshabilitado', async () => {
    await openPage();
    expect(await screen.findByText('Todavía no hay fotos en este evento.')).toBeInTheDocument();
    const zip = screen.getByRole('link', { name: /Descargar todo \(ZIP\)/ });
    await waitFor(() => expect(zip).toHaveAttribute('aria-disabled', 'true'));
    expect(zip.className).toMatch(/pointer-events-none/);
  });

  it('Ocultar cambia al instante, avisa con Deshacer y Mostrar la devuelve', async () => {
    const ids = seedAlbum(TODAY_EVENT_SLUG, 3);
    await openList();
    const user = userEvent.setup();
    const row = () => rows().find((item) => item.querySelector(`[data-foto-id="${ids[0]}"]`))!;

    await user.click(within(row()).getByRole('button', { name: 'Ocultar' }));
    await waitFor(() => expect(row().dataset.oculta).toBe('true'));
    expect(await screen.findByText('Foto oculta')).toBeInTheDocument();
    await waitFor(() => expect(segment(/Ocultas · 1/)).toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: 'Deshacer' }));
    await waitFor(() => expect(row().dataset.oculta).toBe('false'));
    await waitFor(() => expect(segment(/Ocultas · 0/)).toBeInTheDocument());
    expect(within(row()).getByRole('button', { name: 'Ocultar' })).toBeInTheDocument();

    await user.click(within(row()).getByRole('button', { name: 'Ocultar' }));
    await waitFor(() => expect(row().dataset.oculta).toBe('true'));
    await user.click(within(row()).getByRole('button', { name: 'Mostrar' }));
    await waitFor(() => expect(row().dataset.oculta).toBe('false'));
    expect(await screen.findByText('Foto visible')).toBeInTheDocument();
  });

  it('si ocultar falla, vuelve atrás', async () => {
    const ids = seedAlbum(TODAY_EVENT_SLUG, 2);
    await openList();
    server.use(
      http.put('/api/fotos/:fotoId/visibilidad', () =>
        HttpResponse.json(
          {
            statusCode: 500,
            title: 'Error',
            message: 'Algo salió mal.',
            success: false,
            data: null,
          },
          { status: 500 },
        ),
      ),
    );
    const user = userEvent.setup();
    const row = rows().find((item) => item.querySelector(`[data-foto-id="${ids[0]}"]`))!;
    await user.click(within(row).getByRole('button', { name: 'Ocultar' }));
    await waitFor(() => expect(screen.queryByText('Foto oculta')).not.toBeInTheDocument());
    await waitFor(() => {
      const again = rows().find((item) => item.querySelector(`[data-foto-id="${ids[0]}"]`))!;
      expect(again.dataset.oculta).toBe('false');
    });
  });

  it('en la lista "Visibles", ocultar saca la fila', async () => {
    const ids = seedAlbum(TODAY_EVENT_SLUG, 3);
    await openList(`${PATH}?estado=visibles`);
    expect(rows()).toHaveLength(3);
    const user = userEvent.setup();
    const row = rows().find((item) => item.querySelector(`[data-foto-id="${ids[1]}"]`))!;
    await user.click(within(row).getByRole('button', { name: 'Ocultar' }));
    await waitFor(() => expect(rows()).toHaveLength(2));
  });

  it('Eliminar pide confirmación: cancelar no borra y confirmar la saca', async () => {
    const ids = seedAlbum(TODAY_EVENT_SLUG, 3);
    await openList();
    const user = userEvent.setup();
    const rowOf = (id: string | undefined) =>
      rows().find((item) => item.querySelector(`[data-foto-id="${id}"]`));

    await user.click(within(rowOf(ids[0])!).getByRole('button', { name: /Eliminar la foto de/ }));
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent(
      /Se elimina la foto de .+ para todos\. No se puede deshacer\./,
    );
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(rows()).toHaveLength(3);

    await user.click(within(rowOf(ids[0])!).getByRole('button', { name: /Eliminar la foto de/ }));
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Eliminar' }),
    );
    await waitFor(() => expect(rows()).toHaveLength(2));
    expect(rowIds()).not.toContain(ids[0]);
    expect(await screen.findByText('Foto eliminada')).toBeInTheDocument();
    await waitFor(() => expect(segment(/Todas · 2/)).toBeInTheDocument());
  });

  it('tocar la miniatura abre la foto grande, también la oculta', async () => {
    const ids = seedAlbum(TODAY_EVENT_SLUG, 2);
    hidePhotoMock(ids[0] ?? '');
    await openList();
    await userEvent.setup().click(rows()[0]!.querySelector('button[data-foto-id]') as HTMLElement);
    const dialog = await screen.findByRole('dialog');
    const image = within(dialog).getByRole('img');
    expect(image).toHaveAttribute('src', `/api/fotos/${ids[0]}/imagen`);
  });

  describe('en vivo', () => {
    it('una foto nueva entra arriba con la persona arriba, y los contadores se actualizan', async () => {
      seedAlbum(TODAY_EVENT_SLUG, 3);
      await openList();
      const nueva = addPhotoMock(TODAY_EVENT_SLUG, 'Luis Gómez');
      emitPhoto('foto-nueva', nueva.id);
      await waitFor(() => expect(rows()).toHaveLength(4));
      expect(rowIds()[0]).toBe(nueva.id);
      await waitFor(() => expect(segment(/Todas · 4/)).toBeInTheDocument());
      expect(screen.getByTestId('moderation-eyebrow')).toHaveTextContent('4 fotos');
    });

    it('con la persona más abajo la lista no se mueve: píldora, y al tocarla muestra las nuevas', async () => {
      seedAlbum(TODAY_EVENT_SLUG, 3);
      await openList();
      scrollTo(900);
      const before = rowIds();
      const nueva = addPhotoMock(TODAY_EVENT_SLUG);
      emitPhoto('foto-nueva', nueva.id);
      const pill = await screen.findByRole('button', { name: '1 foto nueva' });
      expect(rowIds()).toEqual(before);
      await userEvent.setup().click(pill);
      await waitFor(() => expect(rows()).toHaveLength(4));
      expect(rowIds()[0]).toBe(nueva.id);
      expect(screen.queryByRole('button', { name: /foto nueva/ })).not.toBeInTheDocument();
    });

    it('ocultar, mostrar y eliminar desde otra pestaña se reflejan', async () => {
      const ids = seedAlbum(TODAY_EVENT_SLUG, 3);
      await openList();
      hidePhotoMock(ids[0] ?? '');
      emitPhoto('foto-oculta', ids[0] ?? '');
      await waitFor(() =>
        expect(
          rows().find((row) => row.querySelector(`[data-foto-id="${ids[0]}"]`))?.dataset.oculta,
        ).toBe('true'),
      );
      await waitFor(() => expect(segment(/Ocultas · 1/)).toBeInTheDocument());

      showPhotoMock(ids[0] ?? '');
      emitPhoto('foto-visible', ids[0] ?? '');
      await waitFor(() =>
        expect(
          rows().find((row) => row.querySelector(`[data-foto-id="${ids[0]}"]`))?.dataset.oculta,
        ).toBe('false'),
      );

      act(() =>
        FakeEventSource.last.emit('foto-eliminada', {
          id: ids[2],
          resumen: { total: 2, visibles: 2, ocultas: 0 },
        }),
      );
      await waitFor(() => expect(rows()).toHaveLength(2));
      expect(rowIds()).not.toContain(ids[2]);
    });

    it('la descripción cambiada en otro lado se actualiza en su fila', async () => {
      const ids = seedAlbum(TODAY_EVENT_SLUG, 2);
      await openList();
      const foto = toAdminFoto(ids[1] ?? '')!;
      act(() =>
        FakeEventSource.last.emit('foto-actualizada', {
          foto: { ...foto, descripcion: 'Cambiada afuera' },
          resumen: { total: 2, visibles: 2, ocultas: 0 },
        }),
      );
      expect(await screen.findByText('Cambiada afuera')).toBeInTheDocument();
    });

    it('muestra Reconectando… si se corta y vuelve a En vivo; reset recarga todo', async () => {
      seedAlbum(TODAY_EVENT_SLUG, 2);
      await openList();
      act(() => FakeEventSource.last.fail(false));
      await waitFor(() =>
        expect(screen.getByTestId('live-indicator')).toHaveAttribute('data-status', 'reconectando'),
      );
      act(() => FakeEventSource.last.open());
      await waitFor(() =>
        expect(screen.getByTestId('live-indicator')).toHaveAttribute('data-status', 'en-vivo'),
      );
      seedAlbum(TODAY_EVENT_SLUG, 2);
      act(() => FakeEventSource.last.emit('reset', { ultimoCambio: 9 }));
      await waitFor(() => expect(rows()).toHaveLength(4));
    });

    it('un canal perdido (401) abre el modal "Sesión expirada"', async () => {
      seedAlbum(TODAY_EVENT_SLUG, 2);
      await openList();
      setAdminPhotosSession(false);
      act(() => FakeEventSource.last.fail(true));
      expect(await screen.findByText('Sesión expirada')).toBeInTheDocument();
    });
  });

  describe('ZIP', () => {
    it('es un enlace al ZIP del evento y descarga cuando hay fotos visibles', async () => {
      seedAlbum(TODAY_EVENT_SLUG, 2);
      await openList();
      const zip = screen.getByRole('link', { name: /Descargar todo \(ZIP\)/ });
      expect(zip).toHaveAttribute('href', `/api/eventos/${MOCK_EVENT_ID}/fotos/zip`);
      expect(zip).toHaveAttribute('download');
      const click = vi
        .spyOn(HTMLAnchorElement.prototype, 'click')
        .mockImplementation(() => undefined);
      await userEvent.setup().click(zip);
      await waitFor(() => expect(click).toHaveBeenCalled());
      click.mockRestore();
    });

    it('si ya no quedan fotos visibles al tocarlo, avisa con un toast en vez de bajar un JSON', async () => {
      const ids = seedAlbum(TODAY_EVENT_SLUG, 1);
      await openList();
      hidePhotoMock(ids[0] ?? '');
      const click = vi
        .spyOn(HTMLAnchorElement.prototype, 'click')
        .mockImplementation(() => undefined);
      await userEvent.setup().click(screen.getByRole('link', { name: /Descargar todo \(ZIP\)/ }));
      expect(await screen.findByText('No hay fotos para descargar')).toBeInTheDocument();
      expect(screen.getByText('El álbum todavía no tiene fotos visibles.')).toBeInTheDocument();
      expect(click).not.toHaveBeenCalled();
      click.mockRestore();
    });
  });

  it('el infinite scroll pide las páginas que siguen (de a 50)', async () => {
    seedAlbum(TODAY_EVENT_SLUG, 70);
    await openList();
    expect(rows()).toHaveLength(50);
    act(() => FakeIntersectionObserver.intersectAll());
    await waitFor(() => expect(rows()).toHaveLength(70));
    expect(new Set(rowIds()).size).toBe(70);
  });

  it('si el evento no existe: toast "Ese evento ya no existe." y vuelve a Eventos', async () => {
    setMockSession(true);
    const { router } = renderApp('/admin/eventos/00000000-0000-4000-8000-0000000000ff/fotos');
    expect(await screen.findByText('Ese evento ya no existe.')).toBeInTheDocument();
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/eventos'));
  });

  it('un error al cargar la lista muestra Reintentar', async () => {
    server.use(
      http.get('/api/eventos/:eventoId/fotos', () =>
        HttpResponse.json(
          {
            statusCode: 500,
            title: 'Error',
            message: 'Algo salió mal.',
            success: false,
            data: null,
          },
          { status: 500 },
        ),
      ),
    );
    await openPage();
    expect(await screen.findByText('Algo salió mal.')).toBeInTheDocument();
    server.resetHandlers();
    seedAlbum(TODAY_EVENT_SLUG, 2);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Reintentar' }));
    await waitFor(() => expect(rows()).toHaveLength(2));
  });
});

describe('Eventos: menú ⋮', () => {
  it('"Fotos" lleva a la moderación del evento', async () => {
    setMockSession(true);
    FakeEventSource.install();
    seedAlbum(TODAY_EVENT_SLUG, 1);
    const { router } = renderApp('/admin/eventos');
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole('button', { name: 'Más acciones de Fiesta de fin de año' }),
    );
    await user.click(await screen.findByRole('menuitem', { name: /Fotos/ }));
    await waitFor(() => expect(router.state.location.pathname).toBe(PATH));
    await screen.findByRole('heading', { level: 1, name: 'Fiesta de fin de año' });
    vi.unstubAllGlobals();
  });
});
