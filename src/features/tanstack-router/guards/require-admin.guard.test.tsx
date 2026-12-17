import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http } from 'msw';
import { describe, expect, it } from 'vitest';

import { setMockSession } from '@/mocks/handlers/auth.handlers';
import { server } from '@/mocks/node';
import { renderApp } from '@/test/render-app';

describe('rutas protegidas', () => {
  it.each([
    ['/admin/eventos', '/admin/eventos'],
    ['/admin/participantes', '/admin/participantes'],
    ['/admin/presentacion/3', '/admin/presentacion/3'],
  ])('sin sesión, %s manda a /admin/login?redirect=…', async (path, redirect) => {
    const { router } = renderApp(path);
    expect(await screen.findByRole('heading', { level: 1, name: 'Ingresar' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/admin/login');
    expect(router.state.location.search).toEqual({ redirect });
  });

  it('con sesión, muestra la página y el admin en el pie del sidebar', async () => {
    setMockSession(true);
    renderApp('/admin/eventos');
    expect(await screen.findByRole('heading', { level: 1, name: 'Eventos' })).toBeInTheDocument();
    expect(screen.getByText('admin')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cerrar sesión' })).toBeInTheDocument();
  });

  it('"Cerrar sesión" llama a logout, va al login y el panel vuelve a pedir sesión', async () => {
    setMockSession(true);
    let logoutCalls = 0;
    server.events.on('request:start', ({ request }) => {
      if (request.method === 'POST' && request.url.endsWith('/api/auth/logout')) logoutCalls += 1;
    });
    const { router } = renderApp('/admin/eventos');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Cerrar sesión' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Ingresar' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/admin/login');
    expect(logoutCalls).toBe(1);
    server.events.removeAllListeners();

    await router.navigate({ to: '/admin/eventos' });
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/login'));
  });

  it('un error que no es 401 al preguntar la sesión muestra la pantalla de error', async () => {
    server.use(http.get('/api/auth/me', () => Response.error()));
    renderApp('/admin/eventos');
    const alert = await screen.findByRole('alert');
    expect(within(alert).getByRole('heading', { name: 'Sin conexión' })).toBeInTheDocument();
  });
});
