import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MOCK_EVENT_ID } from '@/mocks/handlers/event-participants.handlers';
import { TODAY_EVENT_SLUG } from '@/mocks/handlers/participants.handlers';
import {
  addPhotoMock,
  byId,
  hidePhotoMock,
  publishChange,
  seedAlbum,
} from '@/mocks/handlers/photos.handlers';
import { toAdminFoto } from '@/mocks/handlers/moderation.handlers';
import { setMockSession } from '@/mocks/handlers/auth.handlers';
import { FakeEventSource } from '@/test/event-source';
import { registerPhone } from '@/test/participant';
import { renderApp } from '@/test/render-app';

const PATH = `/evento/${TODAY_EVENT_SLUG}/presentacion`;

const currentId = () => screen.getByTestId('slide').dataset.fotoId;
const advance = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
/** Deja correr el canal en vivo (el mock entrega el cambio por un stream de verdad). */
const settle = () => act(async () => void (await vi.advanceTimersByTimeAsync(300)));
const press = (key: string) => act(() => void fireEvent.keyDown(window, { key }));

/** Abre la presentación con `count` fotos; `ids` va de la más vieja a la más nueva. */
async function open(count: number) {
  const ids = seedAlbum(TODAY_EVENT_SLUG, count).reverse();
  registerPhone();
  renderApp(PATH);
  if (count > 0) await screen.findByTestId('slide');
  else await screen.findByText('Todavía no hay fotos');
  await waitFor(() =>
    expect(screen.getByTestId('presentation-live')).toHaveAttribute('data-status', 'en-vivo'),
  );
  return ids;
}

describe('/evento/$slug/presentacion', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('muestra la más vieja primero, con descripción, autor y el logo, sin la cabecera del evento', async () => {
    const ids = await open(3);
    expect(currentId()).toBe(ids[0]);
    expect(screen.getByText(/Subida por/)).toBeInTheDocument();
    expect(screen.getByText('Fiesta de fin de año')).toBeInTheDocument();
    expect(screen.getByAltText('Axis Urbana Honduras')).toHaveAttribute(
      'src',
      '/images/brand/logo-axis.jpg',
    );
    expect(screen.queryByText(/Boleto/)).not.toBeInTheDocument();
  });

  it('avanza a los 7 segundos y vuelve a empezar al terminar', async () => {
    const ids = await open(3);
    advance(6_900);
    expect(currentId()).toBe(ids[0]);
    advance(200);
    expect(currentId()).toBe(ids[1]);
    advance(7_000);
    expect(currentId()).toBe(ids[2]);
    advance(7_000);
    expect(currentId()).toBe(ids[0]);
  });

  it('Espacio pausa y sigue', async () => {
    const ids = await open(3);
    press(' ');
    expect(screen.getByText('En pausa')).toBeInTheDocument();
    advance(20_000);
    expect(currentId()).toBe(ids[0]);
    press(' ');
    expect(screen.queryByText('En pausa')).not.toBeInTheDocument();
    advance(7_100);
    expect(currentId()).toBe(ids[1]);
  });

  it('Escape sale de la presentación y vuelve al álbum', async () => {
    await open(2);
    press('Escape');
    await waitFor(() => expect(screen.queryByTestId('slide')).not.toBeInTheDocument());
  });

  it('→ y ← pasan a la siguiente y a la anterior', async () => {
    const ids = await open(3);
    press('ArrowRight');
    expect(currentId()).toBe(ids[1]);
    press('ArrowLeft');
    expect(currentId()).toBe(ids[0]);
    press('ArrowLeft');
    expect(currentId()).toBe(ids[2]);
  });

  it('los controles se esconden a los 3 segundos sin actividad y vuelven con el mouse', async () => {
    await open(2);
    const controls = screen.getByTestId('presentation-controls');
    expect(controls).toHaveAttribute('data-visible', 'true');
    advance(3_100);
    expect(controls).toHaveAttribute('data-visible', 'false');
    act(() => void fireEvent.pointerMove(screen.getByTestId('presentation')));
    expect(controls).toHaveAttribute('data-visible', 'true');
    advance(3_100);
    expect(controls).toHaveAttribute('data-visible', 'false');
  });

  it('una foto nueva pasa a ser la siguiente en mostrarse', async () => {
    const ids = await open(3);
    const nueva = addPhotoMock(TODAY_EVENT_SLUG, 'Nora Vega', 'Recién llegada');
    await settle();
    press('ArrowRight');
    expect(currentId()).toBe(nueva.id);
    expect(ids).not.toContain(nueva.id);
    expect(screen.getByText('Recién llegada')).toBeInTheDocument();
    expect(screen.getByText('Subida por Nora Vega')).toBeInTheDocument();
  });

  it('una foto oculta que se estaba mostrando pasa a la siguiente al instante', async () => {
    const ids = await open(3);
    hidePhotoMock(ids[0] ?? '');
    await waitFor(() => expect(currentId()).toBe(ids[1]));
    press('ArrowLeft');
    expect(currentId()).toBe(ids[2]);
  });

  it('foto-actualizada cambia la descripción de la que se está mostrando', async () => {
    const ids = await open(3);
    const stored = byId.get(ids[0] ?? '');
    if (!stored) throw new Error('falta la foto');
    publishChange({
      slug: TODAY_EVENT_SLUG,
      type: 'foto-actualizada',
      fotoId: stored.foto.id,
      foto: { ...stored.foto, descripcion: 'Descripción nueva' },
    });
    expect(await screen.findByText('Descripción nueva')).toBeInTheDocument();
  });

  it('la pantalla vacía espera y arranca sola con la primera foto', async () => {
    await open(0);
    expect(screen.getByText('Las fotos que se compartan van a aparecer acá.')).toBeInTheDocument();
    const nueva = addPhotoMock(TODAY_EVENT_SLUG, 'Nora Vega');
    await waitFor(() => expect(currentId()).toBe(nueva.id));
    expect(screen.queryByText('Todavía no hay fotos')).not.toBeInTheDocument();
  });

  it('una imagen que falla se saltea', async () => {
    const ids = await open(3);
    act(() => void fireEvent.error(screen.getByTestId('slide')));
    expect(currentId()).toBe(ids[1]);
    advance(7_100);
    expect(currentId()).toBe(ids[2]);
    advance(7_100);
    expect(currentId()).toBe(ids[1]);
  });
});

describe('/admin/presentacion/$id', () => {
  beforeEach(() => {
    setMockSession(true);
    FakeEventSource.install();
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('muestra las fotos sin el panel del Admin', async () => {
    seedAlbum(TODAY_EVENT_SLUG, 2);
    renderApp(`/admin/presentacion/${MOCK_EVENT_ID}`);
    expect(await screen.findByTestId('slide')).toBeInTheDocument();
    expect(screen.queryByText('Eventos')).not.toBeInTheDocument();
  });

  it('una foto oculta por el canal del Admin sale al instante', async () => {
    const ids = seedAlbum(TODAY_EVENT_SLUG, 3).reverse();
    renderApp(`/admin/presentacion/${MOCK_EVENT_ID}`);
    await screen.findByTestId('slide');
    await waitFor(() => expect(FakeEventSource.instances.length).toBe(1));
    act(() => FakeEventSource.last.open());
    expect(FakeEventSource.last.url).toContain('/fotos/eventos?desde=');
    act(() =>
      FakeEventSource.last.emit('foto-oculta', {
        foto: toAdminFoto(ids[0] ?? ''),
        resumen: { total: 3, visibles: 2, ocultas: 1 },
      }),
    );
    await waitFor(() => expect(currentId()).toBe(ids[1]));
  });

  it('un evento que no existe avisa y vuelve a Eventos', async () => {
    const { router } = renderApp('/admin/presentacion/00000000-0000-4000-8000-0000000000ff');
    expect(await screen.findByText('Ese evento ya no existe.')).toBeInTheDocument();
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/eventos'));
  });
});
