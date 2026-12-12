import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import {
  EMPTY_LIST_PARTICIPANT_TOKEN,
  NOT_LISTED_EVENT_SLUG,
  PAST_EVENT_SLUG,
  TODAY_EVENT_SLUG,
} from '@/mocks/handlers/participants.handlers';
import { server } from '@/mocks/node';
import { useModalUnauthorizedStore } from '@/store/modal-unauthorized.store';
import { useParticipantStore } from '@/store/participant.store';
import { registerPhone } from '@/test/participant';
import { renderApp } from '@/test/render-app';

describe('entrada al evento: layout con el chip del boleto', () => {
  it('en la lista: la cabecera muestra el nombre, la fecha y el chip "Boleto #012" hacia el boleto', async () => {
    registerPhone();
    renderApp(`/evento/${TODAY_EVENT_SLUG}/album`);
    const chip = await screen.findByRole('link', { name: 'Boleto #012' });
    expect(chip).toHaveAttribute('href', `/evento/${TODAY_EVENT_SLUG}/boleto`);
    // El nombre está en la cabecera y en el título del álbum; la fecha, también en los dos.
    expect(screen.getAllByText('Fiesta de fin de año')).toHaveLength(2);
    expect(screen.getAllByText(/\d{1,2} de \w+ de \d{4}/).length).toBeGreaterThan(0);
  });

  it('manda el X-Device-Token al entrar al evento', async () => {
    registerPhone();
    let deviceToken: string | null = null;
    server.events.on('request:start', ({ request }) => {
      if (request.url.endsWith(`/api/participantes/me/eventos/${TODAY_EVENT_SLUG}`)) {
        deviceToken = request.headers.get('x-device-token');
      }
    });
    renderApp(`/evento/${TODAY_EVENT_SLUG}/album`);
    await screen.findByRole('link', { name: 'Boleto #012' });
    expect(deviceToken).toBe(useParticipantStore.getState().token);
    server.events.removeAllListeners();
  });

  it('el chip aparece en todas las páginas del evento', async () => {
    registerPhone();
    renderApp(`/evento/${PAST_EVENT_SLUG}/subir`);
    expect(await screen.findByRole('link', { name: 'Boleto #007' })).toBeInTheDocument();
  });

  it('mientras carga muestra un esqueleto del evento', async () => {
    registerPhone();
    server.use(
      http.get('/api/participantes/me/eventos/:slug', async () => {
        await new Promise((resolve) => setTimeout(resolve, 400));
        return HttpResponse.error();
      }),
    );
    renderApp(`/evento/${TODAY_EVENT_SLUG}/album`);
    expect(await screen.findByRole('status', { name: 'Cargando el evento' })).toBeInTheDocument();
  });
});

describe('/evento/$slug', () => {
  it('redirige al álbum con replace (el botón atrás no vuelve a la redirección)', async () => {
    registerPhone();
    const { router } = renderApp(`/evento/${TODAY_EVENT_SLUG}`);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Fiesta de fin de año' }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(`/evento/${TODAY_EVENT_SLUG}/album`);
    expect(await screen.findByText('Todavía no hay fotos. ¡Subí la primera!')).toBeInTheDocument();
    expect(screen.queryByText('Próximamente')).not.toBeInTheDocument();
    // Una sola entrada en el historial: no queda la redirección detrás.
    expect(router.history.length).toBe(1);
  });

  it('sin registro manda al registro y, al registrarse, vuelve al álbum del evento', async () => {
    const { router } = renderApp(`/evento/${TODAY_EVENT_SLUG}`);
    expect(await screen.findByRole('heading', { level: 1, name: 'Registro' })).toBeInTheDocument();
    expect(router.state.location.search).toEqual({ redirect: `/evento/${TODAY_EVENT_SLUG}` });
  });
});

describe('403 No estás en la lista', () => {
  it('muestra el aviso, el nombre registrado y el enlace a "Ver mis álbumes"', async () => {
    registerPhone();
    renderApp(`/evento/${NOT_LISTED_EVENT_SLUG}/album`);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'No estás en la lista' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'Tu identidad no está en la lista de este evento. Hablá con el organizador.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('Te registraste como María López.')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'UNO' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ver mis álbumes' })).toHaveAttribute('href', '/');
    // No hay chip ni cabecera del evento.
    expect(screen.queryByRole('link', { name: /^Boleto/ })).not.toBeInTheDocument();
  });

  it('"Cambiar de persona" borra el registro y manda a /?redirect=/evento/<slug>', async () => {
    registerPhone();
    const { router } = renderApp(`/evento/${NOT_LISTED_EVENT_SLUG}/album`);
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole('button', { name: '¿No sos vos? Cambiar de persona' }),
    );
    expect(await screen.findByRole('heading', { level: 1, name: 'Registro' })).toBeInTheDocument();
    expect(useParticipantStore.getState()).toMatchObject({ token: null, participante: null });
    expect(router.state.location.pathname).toBe('/');
    expect(router.state.location.search).toEqual({ redirect: `/evento/${NOT_LISTED_EVENT_SLUG}` });
  });

  it('al registrarse con otra identidad vuelve al evento (y entra si ahí está en la lista)', async () => {
    registerPhone(EMPTY_LIST_PARTICIPANT_TOKEN);
    const { router } = renderApp(`/evento/${TODAY_EVENT_SLUG}`);
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole('button', { name: '¿No sos vos? Cambiar de persona' }),
    );
    await user.type(await screen.findByLabelText('Número de identidad'), '0801199704643');
    await user.type(screen.getByLabelText('Nombre completo'), 'María López');
    await user.click(screen.getByRole('button', { name: 'Registrarse' }));
    expect(await screen.findByRole('link', { name: 'Boleto #012' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(`/evento/${TODAY_EVENT_SLUG}/album`);
  });
});

describe('404 Evento no disponible', () => {
  it('muestra el aviso y el enlace a "Ver mis álbumes"', async () => {
    registerPhone();
    renderApp('/evento/no-existe/album');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Este evento ya no está disponible' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Puede que lo hayan cambiado o eliminado.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ver mis álbumes' })).toHaveAttribute('href', '/');
    expect(useParticipantStore.getState().token).not.toBeNull();
  });
});

describe('401 en el evento', () => {
  it('borra el registro del teléfono y manda a /?redirect=<página pedida> (sin el modal del Admin)', async () => {
    registerPhone('token-que-ya-no-vale');
    const { router } = renderApp(`/evento/${TODAY_EVENT_SLUG}/boleto`);
    expect(await screen.findByRole('heading', { level: 1, name: 'Registro' })).toBeInTheDocument();
    expect(useParticipantStore.getState()).toMatchObject({ token: null, participante: null });
    expect(router.state.location.pathname).toBe('/');
    expect(router.state.location.search).toEqual({
      redirect: `/evento/${TODAY_EVENT_SLUG}/boleto`,
    });
    expect(useModalUnauthorizedStore.getState().isOpen).toBe(false);
  });
});

describe('sin conexión u otro error', () => {
  it('muestra el mensaje con "Reintentar" (no borra el registro) y al reintentar entra', async () => {
    registerPhone();
    // Solo la primera llamada falla: la segunda la atiende el handler de los mocks.
    server.use(
      http.get('/api/participantes/me/eventos/:slug', () => HttpResponse.error(), { once: true }),
    );
    renderApp(`/evento/${TODAY_EVENT_SLUG}/album`);
    expect(await screen.findByRole('alert')).toHaveTextContent('Revisa tu conexión');
    expect(useParticipantStore.getState().token).not.toBeNull();
    expect(screen.queryByRole('link', { name: /^Boleto/ })).not.toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByRole('link', { name: 'Boleto #012' })).toBeInTheDocument();
  });
});

describe('boleto', () => {
  it('muestra el boleto en grande, el nombre de la persona y del evento, sin asistencia ni exclusión', async () => {
    registerPhone();
    const { router } = renderApp(`/evento/${TODAY_EVENT_SLUG}/boleto`);
    expect(await screen.findByRole('heading', { level: 1, name: 'Tu boleto' })).toBeInTheDocument();
    expect(within(screen.getByRole('main')).getByText('#012')).toBeInTheDocument();
    expect(screen.getByText('María López')).toBeInTheDocument();
    expect(screen.getAllByText('Fiesta de fin de año').length).toBeGreaterThan(0);
    expect(screen.getByText('Es tu número en los sorteos del evento.')).toBeInTheDocument();
    expect(screen.queryByText(/presente|excluid|invitado/i)).not.toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(screen.getByRole('link', { name: 'Ir al álbum' }));
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(`/evento/${TODAY_EVENT_SLUG}/album`),
    );
  });

  it('el chip de la cabecera lleva al boleto', async () => {
    registerPhone();
    const { router } = renderApp(`/evento/${PAST_EVENT_SLUG}/album`);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('link', { name: 'Boleto #007' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Tu boleto' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(`/evento/${PAST_EVENT_SLUG}/boleto`);
  });
});
