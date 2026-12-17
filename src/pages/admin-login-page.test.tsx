import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import {
  loginTooManyAttemptsHandler,
  MOCK_ADMIN_PASSWORD,
  MOCK_ADMIN_USERNAME,
  setMockSession,
} from '@/mocks/handlers/auth.handlers';
import { MOCK_EVENT_ID } from '@/mocks/handlers/event-participants.handlers';
import { seedRaffle } from '@/mocks/handlers/raffles.handlers';
import { server } from '@/mocks/node';
import { useAuthStore } from '@/store/auth.store';
import { renderApp } from '@/test/render-app';

async function fillAndSubmit(username: string, password: string) {
  const user = userEvent.setup();
  if (username) await user.type(await screen.findByLabelText('Usuario'), username);
  if (password) await user.type(screen.getByLabelText('Contraseña'), password);
  await user.click(screen.getByRole('button', { name: 'Iniciar sesión' }));
  return user;
}

describe('/admin/login', () => {
  it('muestra la tarjeta "Ingresar" con usuario, contraseña y autocomplete', async () => {
    renderApp('/admin/login');
    expect(await screen.findByRole('heading', { level: 1, name: 'Ingresar' })).toBeInTheDocument();
    expect(screen.getByLabelText('Usuario')).toHaveAttribute('autocomplete', 'username');
    expect(screen.getByLabelText('Contraseña')).toHaveAttribute('autocomplete', 'current-password');
    expect(screen.getByLabelText('Contraseña')).toHaveAttribute('type', 'password');
  });

  it('usa el isotipo oficial en SVG como logo', async () => {
    renderApp('/admin/login');
    await screen.findByRole('heading', { level: 1, name: 'Ingresar' });
    expect(screen.getByRole('img', { name: 'UNO' })).toHaveAttribute(
      'src',
      '/images/brand/logo-uno-isotipo.svg',
    );
  });

  it('el botón del ojo muestra y oculta la contraseña', async () => {
    renderApp('/admin/login');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Mostrar contraseña' }));
    expect(screen.getByLabelText('Contraseña')).toHaveAttribute('type', 'text');
    await user.click(screen.getByRole('button', { name: 'Ocultar contraseña' }));
    expect(screen.getByLabelText('Contraseña')).toHaveAttribute('type', 'password');
  });

  it('valida los dos campos obligatorios sin llamar a la API', async () => {
    let calls = 0;
    server.events.on('request:start', ({ request }) => {
      if (request.url.endsWith('/api/auth/login')) calls += 1;
    });
    renderApp('/admin/login');
    await screen.findByRole('heading', { name: 'Ingresar' });
    await fillAndSubmit('', '');
    expect(await screen.findByText('Escribí tu usuario')).toBeInTheDocument();
    expect(screen.getByText('Escribí tu contraseña')).toBeInTheDocument();
    expect(calls).toBe(0);
    server.events.removeAllListeners();
  });

  it('un 401 muestra la alerta con title y message dentro de la tarjeta', async () => {
    renderApp('/admin/login');
    await fillAndSubmit('admin', 'mala');
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Credenciales incorrectas');
    expect(alert).toHaveTextContent('El usuario o la contraseña no son correctos.');
  });

  it('un 429 muestra la alerta con title y message', async () => {
    server.use(loginTooManyAttemptsHandler);
    renderApp('/admin/login');
    await fillAndSubmit(MOCK_ADMIN_USERNAME, MOCK_ADMIN_PASSWORD);
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Demasiados intentos');
    expect(alert).toHaveTextContent('Esperá un minuto y volvé a probar.');
  });

  it('el 6.º intento fallido en un minuto da 429 (mock con el límite del contrato)', async () => {
    renderApp('/admin/login');
    const user = await fillAndSubmit('admin', 'mala');
    for (let attempt = 2; attempt <= 6; attempt += 1) {
      await screen.findByText('Credenciales incorrectas');
      await user.click(screen.getByRole('button', { name: 'Iniciar sesión' }));
    }
    expect(await screen.findByText('Demasiados intentos')).toBeInTheDocument();
  });

  it('un 400 pone cada error en su campo', async () => {
    server.use(
      http.post('/api/auth/login', () =>
        HttpResponse.json(
          {
            message: 'Revisa los campos marcados.',
            data: [{ path: 'username', message: 'Usuario con formato raro' }],
            title: 'Datos inválidos',
            success: false,
            statusCode: 400,
          },
          { status: 400 },
        ),
      ),
    );
    renderApp('/admin/login');
    await fillAndSubmit('admin', 'x');
    expect(await screen.findByText('Usuario con formato raro')).toBeInTheDocument();
    expect(screen.getByLabelText('Usuario')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.queryByText('Datos inválidos')).not.toBeInTheDocument();
  });

  it('sin conexión muestra la alerta "Sin conexión"', async () => {
    server.use(http.post('/api/auth/login', () => HttpResponse.error()));
    renderApp('/admin/login');
    await fillAndSubmit('admin', 'x');
    expect(await screen.findByRole('alert')).toHaveTextContent('Sin conexión');
  });

  it('mientras espera, el botón dice "Ingresando…" y se deshabilita', async () => {
    let release: () => void = () => {};
    const pending = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.post('/api/auth/login', async () => {
        await pending;
        return HttpResponse.json({}, { status: 500 });
      }),
    );
    renderApp('/admin/login');
    await fillAndSubmit('admin', 'x');
    expect(await screen.findByRole('button', { name: 'Ingresando…' })).toBeDisabled();
    release();
    expect(await screen.findByRole('button', { name: 'Iniciar sesión' })).toBeEnabled();
  });

  it('con éxito guarda el admin y va a /admin/eventos sin redirect', async () => {
    const { router } = renderApp('/admin/login');
    await fillAndSubmit(' ADMIN ', MOCK_ADMIN_PASSWORD);
    expect(await screen.findByRole('heading', { level: 1, name: 'Eventos' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/admin/eventos');
    expect(useAuthStore.getState().admin?.username).toBe('admin');
  });

  it('con éxito vuelve al redirect de la URL', async () => {
    const { router } = renderApp('/admin/login?redirect=%2Fadmin%2Fsorteos');
    await fillAndSubmit(MOCK_ADMIN_USERNAME, MOCK_ADMIN_PASSWORD);
    expect(await screen.findByRole('heading', { level: 1, name: 'Sorteos' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/admin/sorteos');
  });

  it('ignora un redirect externo y va a /admin/eventos', async () => {
    const { router } = renderApp('/admin/login?redirect=https%3A%2F%2Fotro.sitio%2Fadmin');
    await fillAndSubmit(MOCK_ADMIN_USERNAME, MOCK_ADMIN_PASSWORD);
    expect(await screen.findByRole('heading', { level: 1, name: 'Eventos' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/admin/eventos');
    expect(router.state.location.href).not.toContain('otro.sitio');
  });

  it('si ya hay sesión, salta el formulario y va al redirect', async () => {
    setMockSession(true);
    const sorteo = seedRaffle(MOCK_EVENT_ID, { nombre: 'Sorteo de cierre', estado: 'abierto' });
    const { router } = renderApp(`/admin/login?redirect=%2Ftombola%2F${sorteo.id}`);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Sorteo de cierre' }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(`/tombola/${sorteo.id}`);
  });

  it('si ya hay sesión y no hay redirect, va a /admin/eventos', async () => {
    setMockSession(true);
    const { router } = renderApp('/admin/login');
    expect(await screen.findByRole('heading', { level: 1, name: 'Eventos' })).toBeInTheDocument();
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/eventos'));
  });
});
