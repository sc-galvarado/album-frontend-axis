import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { albumErrorHandler } from '@/mocks/handlers/album.handlers';
import { TODAY_EVENT_SLUG } from '@/mocks/handlers/participants.handlers';
import {
  addPhotoMock,
  broadcastReset,
  cutAlbumStreams,
  hidePhotoMock,
  seedAlbum,
  streamRequests,
} from '@/mocks/handlers/photos.handlers';
import { server } from '@/mocks/node';
import { EXISTING_PARTICIPANT_TOKEN } from '@/mocks/handlers/participants.handlers';
import { registerPhone } from '@/test/participant';
import { FakeIntersectionObserver } from '@/test/intersection-observer';
import { renderApp } from '@/test/render-app';

const ALBUM = `/evento/${TODAY_EVENT_SLUG}/album`;

async function openAlbum() {
  registerPhone();
  const view = renderApp(ALBUM);
  await screen.findByRole('heading', { level: 1, name: 'Fiesta de fin de año' });
  return view;
}

const tiles = () => document.querySelectorAll<HTMLElement>('[data-foto-id]');
/** Los ids en el orden del álbum (el DOM va por columnas). */
const tileIds = () =>
  [...tiles()]
    .sort((a, b) => Number(a.dataset.position) - Number(b.dataset.position))
    .map((tile) => tile.dataset.fotoId);
/** La columna (0, 1…) donde está cada foto. */
const columnOf = () => {
  const map = new Map<string, number>();
  document.querySelectorAll('[data-testid="album-grid"] > div').forEach((column, index) => {
    column.querySelectorAll<HTMLElement>('[data-foto-id]').forEach((tile) => {
      map.set(tile.dataset.fotoId ?? '', index);
    });
  });
  return map;
};

function scrollTo(y: number) {
  Object.defineProperty(window, 'scrollY', { value: y, configurable: true });
  fireEvent.scroll(window);
}

describe('/evento/$slug/album', () => {
  beforeEach(() => {
    // Celular de 390 px (2 columnas), arriba de todo.
    Object.defineProperty(window, 'innerWidth', { value: 390, configurable: true });
    Object.defineProperty(window, 'scrollY', { value: 0, configurable: true });
  });

  it('muestra el encabezado, el contador, las miniaturas y "En vivo"', async () => {
    seedAlbum(TODAY_EVENT_SLUG, 5);
    await openAlbum();
    expect(screen.getByText('Álbum del evento')).toBeInTheDocument();
    expect(screen.getByText('Cena y sorteos con todo el equipo.')).toBeInTheDocument();
    await waitFor(() => expect(tiles()).toHaveLength(5));
    expect(screen.getByTestId('album-total')).toHaveTextContent('5 fotos');
    expect(screen.getByText('Más recientes primero')).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByTestId('live-indicator')).toHaveAttribute('data-status', 'en-vivo'),
    );
    expect(screen.getByTestId('live-indicator')).toHaveTextContent('En vivo');
    const image = tiles()[0]?.querySelector('img');
    expect(image?.getAttribute('src')).toMatch(/\/api\/fotos\/.+\/miniatura$/);
    expect(image).toHaveAttribute('loading', 'lazy');
    expect(image).toHaveAttribute('decoding', 'async');
    expect(image).toHaveAttribute('width');
    expect(image).toHaveAttribute('height');
    expect(screen.getByRole('link', { name: /Presentación/ })).toHaveAttribute(
      'href',
      `/evento/${TODAY_EVENT_SLUG}/presentacion`,
    );
    expect(screen.getByText('No hay más fotos.')).toBeInTheDocument();
    // El stream se abrió con el token del teléfono y, como el álbum no tenía cambios, desde 0.
    await waitFor(() => expect(streamRequests.length).toBeGreaterThan(0));
    expect(streamRequests[0]?.token).toBe(EXISTING_PARTICIPANT_TOKEN);
  });

  it('el álbum vacío invita a subir la primera foto', async () => {
    await openAlbum();
    expect(await screen.findByText('Todavía no hay fotos. ¡Subí la primera!')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Subir fotos' }).length).toBeGreaterThan(0);
  });

  it('si la primera página falla, muestra el error con Reintentar', async () => {
    server.use(albumErrorHandler);
    await openAlbum();
    expect(await screen.findByText('No pudimos cargar el álbum')).toBeInTheDocument();
    seedAlbum(TODAY_EVENT_SLUG, 3);
    server.resetHandlers();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Reintentar' }));
    await waitFor(() => expect(tiles()).toHaveLength(3));
  });

  it('el scroll infinito pide las páginas que siguen y las ya puestas no se mueven', async () => {
    seedAlbum(TODAY_EVENT_SLUG, 70);
    await openAlbum();
    await waitFor(() => expect(tiles()).toHaveLength(30));
    expect(screen.getByText('Cargando más fotos…')).toBeInTheDocument();
    const firstIds = tileIds();
    const before = columnOf();

    act(() => FakeIntersectionObserver.intersectAll());
    await waitFor(() => expect(tiles()).toHaveLength(60));
    const after = columnOf();
    for (const [id, column] of before) expect(after.get(id)).toBe(column);
    expect(tileIds().slice(0, 30)).toEqual(firstIds);

    act(() => FakeIntersectionObserver.intersectAll());
    await waitFor(() => expect(tiles()).toHaveLength(70));
    expect(new Set(tileIds()).size).toBe(70);
    expect(await screen.findByText('No hay más fotos.')).toBeInTheDocument();
  });

  it('una foto nueva con la persona arriba de todo entra al principio y sube el contador', async () => {
    seedAlbum(TODAY_EVENT_SLUG, 3);
    await openAlbum();
    await waitFor(() => expect(tiles()).toHaveLength(3));
    await waitFor(() =>
      expect(screen.getByTestId('live-indicator')).toHaveAttribute('data-status', 'en-vivo'),
    );
    const nueva = addPhotoMock(TODAY_EVENT_SLUG, 'Luis Gómez', 'Recién llegada');
    await waitFor(() => expect(tiles()).toHaveLength(4));
    expect(tileIds()[0]).toBe(nueva.id);
    expect(screen.getByTestId('album-total')).toHaveTextContent('4 fotos');
    expect(screen.queryByRole('button', { name: /foto nueva/ })).not.toBeInTheDocument();
  });

  it('con la persona más abajo la grilla no se mueve: aparece la píldora y al tocarla sube y las muestra', async () => {
    seedAlbum(TODAY_EVENT_SLUG, 4);
    await openAlbum();
    await waitFor(() => expect(tiles()).toHaveLength(4));
    await waitFor(() =>
      expect(screen.getByTestId('live-indicator')).toHaveAttribute('data-status', 'en-vivo'),
    );
    scrollTo(800);
    const before = tileIds();

    const first = addPhotoMock(TODAY_EVENT_SLUG);
    const pill = await screen.findByRole('button', { name: '1 foto nueva' });
    expect(tileIds()).toEqual(before);
    // El contador sí sube (es el total del álbum).
    expect(screen.getByTestId('album-total')).toHaveTextContent('5 fotos');

    const second = addPhotoMock(TODAY_EVENT_SLUG);
    expect(await screen.findByRole('button', { name: '2 fotos nuevas' })).toBeInTheDocument();
    expect(tileIds()).toEqual(before);

    const scrollSpy = vi.spyOn(window, 'scrollTo');
    await userEvent
      .setup()
      .click(pill.isConnected ? pill : screen.getByRole('button', { name: '2 fotos nuevas' }));
    expect(scrollSpy).toHaveBeenCalledWith(expect.objectContaining({ top: 0 }));
    await waitFor(() => expect(tiles()).toHaveLength(6));
    expect(tileIds().slice(0, 2)).toEqual([second.id, first.id]);
    expect(screen.queryByRole('button', { name: /fotos? nuevas?/ })).not.toBeInTheDocument();
  });

  it('una foto oculta o eliminada desaparece de la grilla y de la píldora', async () => {
    const ids = seedAlbum(TODAY_EVENT_SLUG, 4);
    await openAlbum();
    await waitFor(() => expect(tiles()).toHaveLength(4));
    await waitFor(() =>
      expect(screen.getByTestId('live-indicator')).toHaveAttribute('data-status', 'en-vivo'),
    );
    hidePhotoMock(ids[1] ?? '');
    await waitFor(() => expect(tiles()).toHaveLength(3));
    expect(tileIds()).not.toContain(ids[1]);
    expect(screen.getByTestId('album-total')).toHaveTextContent('3 fotos');

    scrollTo(900);
    const nueva = addPhotoMock(TODAY_EVENT_SLUG);
    await screen.findByRole('button', { name: '1 foto nueva' });
    hidePhotoMock(nueva.id);
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /foto nueva/ })).not.toBeInTheDocument(),
    );
    expect(tiles()).toHaveLength(3);
  });

  it('al cortarse la conexión muestra "Reconectando…", reabre con Last-Event-ID y la foto perdida aparece una sola vez', async () => {
    seedAlbum(TODAY_EVENT_SLUG, 2);
    await openAlbum();
    await waitFor(() => expect(tiles()).toHaveLength(2));
    await waitFor(() =>
      expect(screen.getByTestId('live-indicator')).toHaveAttribute('data-status', 'en-vivo'),
    );
    const first = addPhotoMock(TODAY_EVENT_SLUG);
    await waitFor(() => expect(tiles()).toHaveLength(3));
    const lastSeen = streamRequests.length;

    cutAlbumStreams();
    await waitFor(() =>
      expect(screen.getByTestId('live-indicator')).toHaveAttribute('data-status', 'reconectando'),
    );
    expect(screen.getByTestId('live-indicator')).toHaveTextContent('Reconectando…');
    const lost = addPhotoMock(TODAY_EVENT_SLUG, 'Marta Ruiz');

    // El servidor mandó `retry: 3000`: vuelve solo a los 3 s.
    await waitFor(() => expect(streamRequests.length).toBe(lastSeen + 1), { timeout: 6000 });
    expect(streamRequests.at(-1)?.lastEventId).toBe('1');
    await waitFor(() => expect(tileIds()).toContain(lost.id));
    expect(tiles()).toHaveLength(4);
    expect(tileIds().filter((id) => id === lost.id)).toHaveLength(1);
    expect(tileIds().filter((id) => id === first.id)).toHaveLength(1);
    await waitFor(() =>
      expect(screen.getByTestId('live-indicator')).toHaveAttribute('data-status', 'en-vivo'),
    );
  }, 15_000);

  it('un reset recarga el álbum desde cero', async () => {
    seedAlbum(TODAY_EVENT_SLUG, 2);
    await openAlbum();
    await waitFor(() => expect(tiles()).toHaveLength(2));
    await waitFor(() =>
      expect(screen.getByTestId('live-indicator')).toHaveAttribute('data-status', 'en-vivo'),
    );
    // Aparece una foto sin avisar (el servidor perdió el historial) y manda `reset`.
    seedAlbum(TODAY_EVENT_SLUG, 3);
    broadcastReset(TODAY_EVENT_SLUG);
    await waitFor(() => expect(tiles()).toHaveLength(5));
  });

  it('cada foto es un enlace al detalle y la grilla se arma con columnas', async () => {
    seedAlbum(TODAY_EVENT_SLUG, 6);
    await openAlbum();
    await waitFor(() => expect(tiles()).toHaveLength(6));
    const grid = screen.getByTestId('album-grid');
    expect(within(grid).getAllByRole('link')).toHaveLength(6);
    expect(tiles()[0]).toHaveAttribute('href', expect.stringMatching(/^\/f\/[0-9a-f-]{36}$/));
    expect(grid.children).toHaveLength(2);
  });

  it('una sola conexión por evento: el álbum y el detalle la comparten', async () => {
    const [id] = seedAlbum(TODAY_EVENT_SLUG, 3);
    const { router } = await openAlbum();
    await waitFor(() => expect(tiles()).toHaveLength(3));
    await waitFor(() =>
      expect(screen.getByTestId('live-indicator')).toHaveAttribute('data-status', 'en-vivo'),
    );
    expect(streamRequests.filter((request) => request.slug === TODAY_EVENT_SLUG)).toHaveLength(1);

    await userEvent.setup().click(tiles()[0] as HTMLElement);
    await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/f\//));
    await screen.findByRole('link', { name: 'Descargar' });
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(streamRequests.filter((request) => request.slug === TODAY_EVENT_SLUG)).toHaveLength(1);
    expect(id).toBeTruthy();
  });
});
