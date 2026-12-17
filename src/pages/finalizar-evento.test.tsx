import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { toast } from 'sonner';

import { setMockSession } from '@/mocks/handlers/auth.handlers';
import { getEventMock, setEventsMock } from '@/mocks/handlers/events.handlers';
import {
  TODAY_EVENT_SLUG,
  existingParticipante,
  setEventFinalizedMock,
} from '@/mocks/handlers/participants.handlers';
import { getReceivedUploads, seedAlbum } from '@/mocks/handlers/photos.handlers';
import { server } from '@/mocks/node';
import { FakeEventSource } from '@/test/event-source';
import { registerPhone } from '@/test/participant';
import { renderApp } from '@/test/render-app';

const FINALIZED_AT = '2026-12-17T22:40:00.000Z';
const NOTICE = 'El evento finalizó: ya no se pueden subir fotos.';
const FINALIZED_MESSAGE = 'Este evento ya terminó: no se pueden subir más fotos.';

function photo(name = 'a.jpg'): File {
  return new File([new Uint8Array(10)], name, { type: 'image/jpeg' });
}

describe('finalizar evento: panel del Admin', () => {
  beforeEach(() => {
    setMockSession(true);
  });

  async function openPanel() {
    const view = renderApp('/admin/eventos');
    await screen.findByRole('heading', { level: 1, name: 'Eventos' }, { timeout: 8000 });
    await screen.findByText('Fiesta de fin de año');
    return view;
  }

  const cardOf = (name: string) => screen.getByText(name).closest('li') as HTMLElement;

  it('pide confirmar, finaliza, muestra el chip y ofrece Reabrir; reabrir vuelve a Finalizar', async () => {
    const success = vi.spyOn(toast, 'success');
    await openPanel();
    const user = userEvent.setup();
    expect(within(cardOf('Fiesta de fin de año')).queryByTestId('finalized-chip')).toBeNull();

    await user.click(
      await screen.findByRole('button', { name: 'Más acciones de Fiesta de fin de año' }),
    );
    await user.click(await screen.findByRole('menuitem', { name: 'Finalizar evento' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(
      within(dialog).getByRole('heading', { name: '¿Finalizar Fiesta de fin de año?' }),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText(
        'Ya no se van a poder subir fotos. El álbum, la presentación y los sorteos siguen funcionando. Lo podés reabrir cuando quieras.',
      ),
    ).toBeInTheDocument();
    // Antes de confirmar no se finalizó nada.
    expect(getEventMock('00000000-0000-4000-8000-000000000e01')?.finalizadoEn).toBeNull();
    await user.click(within(dialog).getByRole('button', { name: 'Finalizar evento' }));

    await waitFor(() =>
      expect(
        within(cardOf('Fiesta de fin de año')).getByTestId('finalized-chip'),
      ).toHaveTextContent(/^Finalizado · /),
    );
    expect(success).toHaveBeenCalledWith('Evento finalizado', {
      description: 'Ya no se pueden subir fotos.',
    });

    await user.click(screen.getByRole('button', { name: 'Más acciones de Fiesta de fin de año' }));
    expect(screen.queryByRole('menuitem', { name: 'Finalizar evento' })).not.toBeInTheDocument();
    await user.click(await screen.findByRole('menuitem', { name: 'Reabrir evento' }));
    await waitFor(() =>
      expect(within(cardOf('Fiesta de fin de año')).queryByTestId('finalized-chip')).toBeNull(),
    );
    expect(success).toHaveBeenCalledWith('Evento reabierto', {
      description: 'Ya se pueden subir fotos otra vez.',
    });
    await user.click(screen.getByRole('button', { name: 'Más acciones de Fiesta de fin de año' }));
    expect(await screen.findByRole('menuitem', { name: 'Finalizar evento' })).toBeInTheDocument();
  });

  it('Cancelar no finaliza', async () => {
    await openPanel();
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole('button', { name: 'Más acciones de Fiesta de fin de año' }),
    );
    await user.click(await screen.findByRole('menuitem', { name: 'Finalizar evento' }));
    await user.click(await screen.findByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(within(cardOf('Fiesta de fin de año')).queryByTestId('finalized-chip')).toBeNull();
  });
});

describe('finalizar evento: moderación', () => {
  it('muestra el chip Finalizado en la cabecera', async () => {
    FakeEventSource.install();
    setMockSession(true);
    const id = '00000000-0000-4000-8000-000000000e01';
    const { queryClient } = renderApp(`/admin/eventos/${id}/fotos`);
    await screen.findByRole(
      'heading',
      { level: 1, name: 'Fiesta de fin de año' },
      { timeout: 8000 },
    );
    expect(screen.queryByTestId('finalized-chip')).toBeNull();
    const evento = getEventMock(id);
    if (evento) setEventsMock([{ ...evento, finalizadoEn: FINALIZED_AT }]);
    await queryClient.invalidateQueries();
    expect(await screen.findByTestId('finalized-chip')).toHaveTextContent('Finalizado');
  });
});

describe('finalizar evento: participante', () => {
  beforeEach(() => {
    Object.defineProperty(window, 'innerWidth', { value: 390, configurable: true });
    Object.defineProperty(window, 'scrollY', { value: 0, configurable: true });
  });

  it('el álbum finalizado esconde los dos botones de Subir fotos y avisa', async () => {
    seedAlbum(TODAY_EVENT_SLUG, 3);
    setEventFinalizedMock(TODAY_EVENT_SLUG, FINALIZED_AT);
    registerPhone();
    renderApp(`/evento/${TODAY_EVENT_SLUG}/album`);
    await screen.findByRole('heading', { level: 1, name: 'Fiesta de fin de año' });
    expect(await screen.findByText(NOTICE)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Subir fotos/ })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Presentación/ })).toBeInTheDocument();
  });

  it('el álbum abierto sigue con su botón de Subir fotos y sin aviso', async () => {
    seedAlbum(TODAY_EVENT_SLUG, 3);
    registerPhone();
    renderApp(`/evento/${TODAY_EVENT_SLUG}/album`);
    await screen.findByRole('heading', { level: 1, name: 'Fiesta de fin de año' });
    expect((await screen.findAllByRole('link', { name: /Subir fotos/ })).length).toBeGreaterThan(0);
    expect(screen.queryByText(NOTICE)).not.toBeInTheDocument();
  });

  it('/subir finalizado no deja elegir fotos y ofrece volver al álbum', async () => {
    setEventFinalizedMock(TODAY_EVENT_SLUG, FINALIZED_AT);
    registerPhone();
    renderApp(`/evento/${TODAY_EVENT_SLUG}/subir`);
    await screen.findByRole('heading', { level: 1, name: 'Subir fotos' });
    expect(await screen.findByText(NOTICE)).toBeInTheDocument();
    expect(screen.queryByLabelText('Tomar foto')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Elegir de la galería')).not.toBeInTheDocument();
    expect(screen.queryByTestId('upload-submit')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Volver al álbum' })).toHaveAttribute(
      'href',
      `/evento/${TODAY_EVENT_SLUG}/album`,
    );
  });

  it('si finalizan mientras se sube: 409 con el mensaje de la API, sin reintento, y se esconde el selector', async () => {
    let posts = 0;
    const count = ({ request }: { request: Request }) => {
      if (request.method === 'POST' && request.url.includes('/api/album/')) posts += 1;
    };
    server.events.on('request:start', count);
    registerPhone();
    renderApp(`/evento/${TODAY_EVENT_SLUG}/subir`);
    await screen.findByRole('heading', { level: 1, name: 'Subir fotos' });
    const user = userEvent.setup({ applyAccept: false });
    await user.upload(screen.getByLabelText('Elegir de la galería'), [
      photo('a.jpg'),
      photo('b.jpg'),
    ]);
    const submit = await screen.findByTestId('upload-submit');

    // El Admin finaliza después de elegir y antes de tocar "Subir".
    setEventFinalizedMock(TODAY_EVENT_SLUG, FINALIZED_AT);
    await user.click(submit);

    await waitFor(() => expect(screen.getAllByText(FINALIZED_MESSAGE).length).toBeGreaterThan(0));
    // Solo se intentó la primera: la otra se marca sin pegarle al servidor, y nadie reintenta.
    await waitFor(() => expect(screen.getAllByText(FINALIZED_MESSAGE)).toHaveLength(2));
    expect(getReceivedUploads()).toHaveLength(0);
    expect(posts).toBe(1);
    server.events.removeListener('request:start', count);
    // La pantalla vuelve a pedir el evento y esconde el selector.
    expect(await screen.findByText(NOTICE)).toBeInTheDocument();
    expect(screen.queryByLabelText('Elegir de la galería')).not.toBeInTheDocument();
  });

  it('las fotos elegidas de /subir finalizado se pueden quitar y no se suben', async () => {
    registerPhone();
    const { queryClient } = renderApp(`/evento/${TODAY_EVENT_SLUG}/subir`);
    await screen.findByRole('heading', { level: 1, name: 'Subir fotos' });
    const user = userEvent.setup({ applyAccept: false });
    await user.upload(screen.getByLabelText('Elegir de la galería'), photo());
    await screen.findByTestId('upload-submit');
    setEventFinalizedMock(TODAY_EVENT_SLUG, FINALIZED_AT);
    await queryClient.invalidateQueries();
    expect(await screen.findByText(NOTICE)).toBeInTheDocument();
    expect(screen.queryByTestId('upload-submit')).not.toBeInTheDocument();
    // La foto elegida sigue en la lista y se puede quitar.
    const list = screen.getByRole('list', { name: 'Fotos para subir' });
    await user.click(within(list).getByRole('button', { name: /Quitar/ }));
    await waitFor(() =>
      expect(screen.queryByRole('list', { name: 'Fotos para subir' })).not.toBeInTheDocument(),
    );
    expect(getReceivedUploads()).toHaveLength(0);
  });

  it('el detalle de la foto no deja editar la descripción con el evento finalizado', async () => {
    const [id] = seedAlbum(TODAY_EVENT_SLUG, 2, { mineOf: existingParticipante.identidad });
    setEventFinalizedMock(TODAY_EVENT_SLUG, FINALIZED_AT);
    registerPhone();
    renderApp(`/f/${id}`);
    await screen.findByRole('link', { name: 'Descargar' });
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Editar descripción' })).not.toBeInTheDocument(),
    );
  });

  it('editar la descripción justo después de finalizar muestra el mensaje de la API', async () => {
    const [id] = seedAlbum(TODAY_EVENT_SLUG, 2, { mineOf: existingParticipante.identidad });
    registerPhone();
    renderApp(`/f/${id}`);
    await screen.findByRole('link', { name: 'Descargar' });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Editar descripción' }));
    setEventFinalizedMock(TODAY_EVENT_SLUG, FINALIZED_AT);
    await user.type(await screen.findByLabelText('Descripción de la foto'), ' más');
    await user.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(
      await screen.findByText('Este evento ya terminó: no se pueden subir más fotos.'),
    ).toBeInTheDocument();
  });

  it('el listado de / marca el evento finalizado (y se puede entrar)', async () => {
    setEventFinalizedMock(TODAY_EVENT_SLUG, FINALIZED_AT);
    registerPhone();
    renderApp('/');
    const list = await screen.findByRole('list', { name: 'Tus eventos' });
    const row = within(list).getByText('Fiesta de fin de año').closest('li') as HTMLElement;
    expect(within(row).getByTestId('finalized-chip')).toHaveTextContent('Finalizado');
    expect(within(row).getByRole('link')).toHaveAttribute('href', `/evento/${TODAY_EVENT_SLUG}`);
    const other = within(list).getByText('Día de la familia').closest('li') as HTMLElement;
    expect(within(other).queryByTestId('finalized-chip')).toBeNull();
  });
});
