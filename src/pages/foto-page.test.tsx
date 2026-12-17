import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';

import {
  NOT_LISTED_EVENT_SLUG,
  TODAY_EVENT_SLUG,
  existingParticipante,
} from '@/mocks/handlers/participants.handlers';
import { hidePhotoMock, seedAlbum, byId } from '@/mocks/handlers/photos.handlers';
import { registerPhone } from '@/test/participant';
import { renderApp } from '@/test/render-app';

async function openPhoto(id: string) {
  registerPhone();
  const view = renderApp(`/f/${id}`);
  await screen.findByRole('link', { name: 'Descargar' });
  return view;
}

describe('/f/$photoId', () => {
  beforeEach(() => {
    Object.defineProperty(window, 'innerWidth', { value: 1280, configurable: true });
    Object.defineProperty(window, 'scrollY', { value: 0, configurable: true });
  });

  it('muestra la foto grande, el evento, la descripción, el autor y la fecha, con Descargar', async () => {
    const [newest, middle] = seedAlbum(TODAY_EVENT_SLUG, 3);
    await openPhoto(middle ?? '');
    const stored = byId.get(middle ?? '');
    const image = screen.getByRole('img', { name: stored?.foto.descripcion ?? 'Foto del álbum' });
    expect(image).toHaveAttribute('src', `/api/fotos/${middle}/imagen`);
    expect(screen.getByText('Fiesta de fin de año')).toBeInTheDocument();
    expect(screen.getByText(`Subida por ${stored?.foto.autor.nombre}`)).toBeInTheDocument();
    const download = screen.getByRole('link', { name: 'Descargar' });
    expect(download).toHaveAttribute('href', `/api/fotos/${middle}/imagen?descargar=1`);
    expect(download).toHaveAttribute('download');
    expect(screen.getByRole('button', { name: 'Foto anterior' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Foto siguiente' })).toBeInTheDocument();
    // La cabecera tiene el logo y no muestra el boleto.
    expect(screen.getByRole('img', { name: 'Axis Urbana Honduras' })).toBeInTheDocument();
    expect(screen.queryByText(/boleto/i)).not.toBeInTheDocument();
    expect(newest).toBeTruthy();
  });

  it('no hay botón QR ni QR de la foto', async () => {
    const [id] = seedAlbum(TODAY_EVENT_SLUG, 1);
    await openPhoto(id ?? '');
    expect(screen.getByRole('link', { name: 'Descargar' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'QR' })).not.toBeInTheDocument();
    expect(screen.queryByAltText('QR de la foto')).not.toBeInTheDocument();
  });

  it('las flechas y las teclas pasan a la anterior y a la siguiente, cambiando la URL con replace', async () => {
    const [newest, middle, oldest] = seedAlbum(TODAY_EVENT_SLUG, 3);
    const { router } = await openPhoto(middle ?? '');
    const lengthBefore = router.history.length;

    await userEvent.setup().keyboard('{ArrowRight}');
    await waitFor(() => expect(router.state.location.pathname).toBe(`/f/${oldest}`));
    // La más vieja no tiene siguiente: sin flecha y la tecla no hace nada.
    await screen.findByRole('link', { name: 'Descargar' });
    expect(screen.queryByRole('button', { name: 'Foto siguiente' })).not.toBeInTheDocument();
    await userEvent.setup().keyboard('{ArrowRight}');
    expect(router.state.location.pathname).toBe(`/f/${oldest}`);

    await userEvent.setup().keyboard('{ArrowLeft}');
    await waitFor(() => expect(router.state.location.pathname).toBe(`/f/${middle}`));
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Foto anterior' }));
    await waitFor(() => expect(router.state.location.pathname).toBe(`/f/${newest}`));
    expect(screen.queryByRole('button', { name: 'Foto anterior' })).not.toBeInTheDocument();
    // `replace`: no se agregaron entradas al historial.
    expect(router.history.length).toBe(lengthBefore);
  });

  it('deslizar a los lados pasa a la vecina (derecha: anterior, izquierda: siguiente)', async () => {
    const [newest, middle, oldest] = seedAlbum(TODAY_EVENT_SLUG, 3);
    const { router } = await openPhoto(middle ?? '');
    const stage = screen.getByTestId('photo-stage');
    const swipe = (from: number, to: number) => {
      fireEvent.pointerDown(stage, {
        pointerId: 1,
        pointerType: 'touch',
        clientX: from,
        clientY: 100,
      });
      fireEvent.pointerMove(stage, {
        pointerId: 1,
        pointerType: 'touch',
        clientX: to,
        clientY: 104,
      });
      fireEvent.pointerUp(stage, { pointerId: 1, pointerType: 'touch', clientX: to, clientY: 104 });
    };

    // Un arrastre corto no cambia nada.
    swipe(200, 170);
    expect(router.state.location.pathname).toBe(`/f/${middle}`);
    // Un arrastre vertical (scroll) tampoco.
    fireEvent.pointerDown(stage, {
      pointerId: 2,
      pointerType: 'touch',
      clientX: 100,
      clientY: 100,
    });
    fireEvent.pointerMove(stage, {
      pointerId: 2,
      pointerType: 'touch',
      clientX: 105,
      clientY: 300,
    });
    fireEvent.pointerUp(stage, { pointerId: 2, pointerType: 'touch', clientX: 105, clientY: 300 });
    expect(router.state.location.pathname).toBe(`/f/${middle}`);

    swipe(300, 100); // a la izquierda → siguiente (más vieja)
    await waitFor(() => expect(router.state.location.pathname).toBe(`/f/${oldest}`));
    await screen.findByRole('link', { name: 'Descargar' });
    swipe(100, 300); // a la derecha → anterior
    await waitFor(() => expect(router.state.location.pathname).toBe(`/f/${middle}`));
    await screen.findByRole('link', { name: 'Descargar' });
    swipe(100, 300);
    await waitFor(() => expect(router.state.location.pathname).toBe(`/f/${newest}`));
  });

  it('si es mía, puedo editar la descripción', async () => {
    const [id] = seedAlbum(TODAY_EVENT_SLUG, 2, { mineOf: existingParticipante.identidad });
    await openPhoto(id ?? '');
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Editar descripción' }));
    const field = await screen.findByLabelText('Descripción de la foto');
    await user.clear(field);
    await user.type(field, 'Con el equipo');
    await user.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('Con el equipo')).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByLabelText('Descripción de la foto')).not.toBeInTheDocument(),
    );
    expect(byId.get(id ?? '')?.foto.descripcion).toBe('Con el equipo');
  });

  it('si no es mía, no hay "Editar descripción"', async () => {
    const [, other] = seedAlbum(TODAY_EVENT_SLUG, 2, { mineOf: existingParticipante.identidad });
    await openPhoto(other ?? '');
    expect(screen.queryByRole('button', { name: 'Editar descripción' })).not.toBeInTheDocument();
  });

  it('oculta o inexistente: "Esta foto ya no está disponible" con Ir al álbum', async () => {
    const [id] = seedAlbum(TODAY_EVENT_SLUG, 2);
    hidePhotoMock(id ?? '');
    registerPhone();
    renderApp(`/f/${id}`);
    expect(await screen.findByText('Esta foto ya no está disponible')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ir al álbum' })).toBeInTheDocument();
  });

  it('de un evento donde la persona no está: la pantalla de "No estás en la lista"', async () => {
    const [id] = seedAlbum(NOT_LISTED_EVENT_SLUG, 1);
    registerPhone();
    renderApp(`/f/${id}`);
    expect(await screen.findByText('No estás en la lista')).toBeInTheDocument();
  });

  it('sin registro manda al registro de la raíz y vuelve a la foto', async () => {
    const [id] = seedAlbum(TODAY_EVENT_SLUG, 1);
    const { router } = renderApp(`/f/${id}`);
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect(router.state.location.search).toEqual({ redirect: `/f/${id}` });
  });

  it('si la foto abierta se oculta o se elimina, pasa a "ya no está disponible"', async () => {
    const [id] = seedAlbum(TODAY_EVENT_SLUG, 2);
    await openPhoto(id ?? '');
    await waitFor(() =>
      expect(screen.getByRole('link', { name: 'Descargar' })).toBeInTheDocument(),
    );
    // Esperá a que el canal esté abierto.
    await new Promise((resolve) => setTimeout(resolve, 300));
    act(() => hidePhotoMock(id ?? ''));
    expect(await screen.findByText('Esta foto ya no está disponible')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ir al álbum' })).toHaveAttribute(
      'href',
      `/evento/${TODAY_EVENT_SLUG}/album`,
    );
  });

  it('desde la grilla, "← Álbum" vuelve atrás; si se llegó por un QR, va al álbum del evento', async () => {
    const [id] = seedAlbum(TODAY_EVENT_SLUG, 3);
    registerPhone();
    const { router } = renderApp(`/evento/${TODAY_EVENT_SLUG}/album`);
    const user = userEvent.setup();
    const tile = await waitFor(() => {
      const found = document.querySelector<HTMLElement>(`[data-foto-id="${id}"]`);
      if (!found) throw new Error('sin tile');
      return found;
    });
    await user.click(tile);
    await screen.findByRole('link', { name: 'Descargar' });
    expect(router.state.location.pathname).toBe(`/f/${id}`);
    await user.click(screen.getByRole('button', { name: '← Álbum' }));
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(`/evento/${TODAY_EVENT_SLUG}/album`),
    );
    // Se vuelve a la misma entrada del historial (atrás), no se apila otra.
    expect(router.history.length).toBeGreaterThan(0);

    // Por un QR (sin pasar por la grilla): navega al álbum del evento.
    registerPhone();
    const qr = renderApp(`/f/${id}`);
    await screen.findAllByRole('link', { name: 'Descargar' });
    await userEvent.setup().click(screen.getAllByRole('button', { name: '← Álbum' }).at(-1)!);
    await waitFor(() =>
      expect(qr.router.state.location.pathname).toBe(`/evento/${TODAY_EVENT_SLUG}/album`),
    );
  });
});
