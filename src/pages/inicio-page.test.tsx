import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import { EMPTY_LIST_PARTICIPANT_TOKEN } from '@/mocks/handlers/participants.handlers';
import { server } from '@/mocks/node';
import { participantMeOptions } from '@/queries/participants/participants.queries';
import { useModalUnauthorizedStore } from '@/store/modal-unauthorized.store';
import { useParticipantStore } from '@/store/participant.store';
import { registerPhone } from '@/test/participant';
import { renderApp } from '@/test/render-app';

describe('/ con registro: listado de álbumes', () => {
  it('muestra el saludo, "Álbumes" y los eventos de la persona, del más reciente al más viejo', async () => {
    registerPhone();
    const { router } = renderApp('/');
    expect(await screen.findByRole('heading', { level: 1, name: 'Álbumes' })).toBeInTheDocument();
    expect(screen.getByText('Hola, María')).toBeInTheDocument();
    const rows = await screen.findAllByRole('link');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent('Fiesta de fin de año');
    expect(rows[0]).toHaveTextContent('#012');
    expect(rows[0]).toHaveAttribute('href', '/evento/fiesta-de-fin-de-ano');
    expect(rows[1]).toHaveTextContent('Día de la familia');
    expect(rows[1]).toHaveTextContent('#007');
    expect(screen.queryByLabelText('Número de identidad')).not.toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/');
  });

  it('marca "Hoy" solo en el evento de hoy', async () => {
    registerPhone();
    renderApp('/');
    const rows = await screen.findAllByRole('link');
    const [today, past] = [rows[0]!, rows[1]!];
    expect(within(today).getByText('Hoy')).toBeInTheDocument();
    expect(within(past).queryByText('Hoy')).not.toBeInTheDocument();
  });

  it('al tocar un evento va a /evento/$slug (y de ahí al álbum)', async () => {
    registerPhone();
    const { router } = renderApp('/');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('link', { name: /Día de la familia/ }));
    expect(await screen.findByRole('link', { name: 'Boleto #007' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/evento/dia-de-la-familia/album');
  });

  it('sin eventos muestra el estado vacío', async () => {
    registerPhone(EMPTY_LIST_PARTICIPANT_TOKEN);
    renderApp('/');
    expect(
      await screen.findByText(
        'Todavía no estás en ningún evento. Cuando el organizador te agregue a uno, aparece acá.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Tus eventos' })).not.toBeInTheDocument();
  });

  it('con un error muestra el mensaje y "Reintentar" vuelve a pedir los eventos', async () => {
    registerPhone();
    let calls = 0;
    server.use(
      http.get('/api/participantes/me/eventos', () => {
        calls += 1;
        if (calls === 1) return HttpResponse.error();
        return HttpResponse.json({
          statusCode: 200,
          title: 'Tus eventos',
          message: 'Eventos en los que estás en la lista.',
          success: true,
          data: { eventos: [] },
        });
      }),
    );
    renderApp('/');
    const user = userEvent.setup();
    expect(await screen.findByRole('alert')).toHaveTextContent('Revisa tu conexión');
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByText(/Todavía no estás en ningún evento/)).toBeInTheDocument();
    expect(calls).toBe(2);
  });

  it('manda el X-Device-Token al pedir los eventos', async () => {
    registerPhone();
    let deviceToken: string | null = null;
    server.events.on('request:start', ({ request }) => {
      if (request.url.endsWith('/api/participantes/me/eventos')) {
        deviceToken = request.headers.get('x-device-token');
      }
    });
    renderApp('/');
    await screen.findByRole('list', { name: 'Tus eventos' });
    expect(deviceToken).toBe(useParticipantStore.getState().token);
    server.events.removeAllListeners();
  });

  it('valida el registro guardado con GET /participantes/me y el X-Device-Token', async () => {
    registerPhone();
    let deviceToken: string | null = null;
    server.events.on('request:start', ({ request }) => {
      if (request.url.endsWith('/api/participantes/me')) {
        deviceToken = request.headers.get('x-device-token');
      }
    });
    renderApp('/');
    await screen.findByRole('heading', { level: 1, name: 'Álbumes' });
    expect(deviceToken).toBe(useParticipantStore.getState().token);
    server.events.removeAllListeners();
  });

  it('si me responde 401, borra el registro y muestra el formulario (sin el modal del Admin)', async () => {
    registerPhone('token-que-ya-no-vale');
    const { queryClient } = renderApp('/');
    expect(await screen.findByRole('heading', { level: 1, name: 'Registro' })).toBeInTheDocument();
    expect(useParticipantStore.getState()).toMatchObject({ token: null, participante: null });
    expect(useModalUnauthorizedStore.getState().isOpen).toBe(false);
    expect(queryClient.getQueryData(participantMeOptions().queryKey)).toBeUndefined();
  });

  it('sin conexión, confía en el registro guardado y muestra el listado', async () => {
    registerPhone();
    server.use(http.get('/api/participantes/me', () => HttpResponse.error()));
    renderApp('/');
    expect(await screen.findByRole('heading', { level: 1, name: 'Álbumes' })).toBeInTheDocument();
    expect(useParticipantStore.getState().token).not.toBeNull();
  });

  it('un 500 tampoco borra el registro', async () => {
    registerPhone();
    server.use(
      http.get('/api/participantes/me', () =>
        HttpResponse.json(
          { statusCode: 500, title: 'Error', message: 'Falló.', success: false, data: null },
          { status: 500 },
        ),
      ),
    );
    renderApp('/');
    expect(await screen.findByRole('heading', { level: 1, name: 'Álbumes' })).toBeInTheDocument();
    expect(useParticipantStore.getState().token).not.toBeNull();
  });

  it('"Cambiar de persona" borra el registro y vuelve al formulario', async () => {
    registerPhone();
    renderApp('/');
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole('button', { name: '¿No sos vos? Cambiar de persona' }),
    );
    expect(await screen.findByRole('heading', { level: 1, name: 'Registro' })).toBeInTheDocument();
    expect(useParticipantStore.getState()).toMatchObject({ token: null, participante: null });
  });

  it('después de cambiar de persona, el nuevo registro muestra su nombre', async () => {
    registerPhone();
    renderApp('/');
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole('button', { name: '¿No sos vos? Cambiar de persona' }),
    );
    await user.type(await screen.findByLabelText('Número de identidad'), '0802199900001');
    await user.type(screen.getByLabelText('Nombre completo'), 'Ana Torres');
    await user.click(screen.getByRole('button', { name: 'Registrarse' }));
    expect(await screen.findByText('Hola, Ana')).toBeInTheDocument();
    await waitFor(() =>
      expect(useParticipantStore.getState().participante?.identidad).toBe('0802199900001'),
    );
  });
});
