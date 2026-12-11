import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import { api } from '@/features/axios/lib/axios.lib';
import { sessionExpiredBody, setMockSession } from '@/mocks/handlers/auth.handlers';
import { server } from '@/mocks/node';
import { useAuthStore } from '@/store/auth.store';
import { useModalUnauthorizedStore } from '@/store/modal-unauthorized.store';
import { renderApp } from '@/test/render-app';

describe('modal "Sesión expirada"', () => {
  it('aparece ante un 401 de un endpoint de gestión y "Aceptar" lleva al login con redirect', async () => {
    setMockSession(true);
    server.use(
      http.get('/api/admin/events', () => HttpResponse.json(sessionExpiredBody, { status: 401 })),
    );
    const { router, queryClient } = renderApp('/admin/eventos');
    expect(await screen.findByRole('heading', { level: 1, name: 'Eventos' })).toBeInTheDocument();

    // La cookie venció: el backend ya no la acepta.
    setMockSession(false);
    await api.get('/admin/events').catch(() => {});

    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent('Sesión expirada');
    expect(dialog).toHaveTextContent('Tu sesión terminó. Iniciá sesión nuevamente.');

    await userEvent.setup().click(screen.getByRole('button', { name: 'Aceptar' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Ingresar' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/admin/login');
    expect(router.state.location.search).toEqual({ redirect: '/admin/eventos' });
    expect(useAuthStore.getState().admin).toBeNull();
    expect(useModalUnauthorizedStore.getState().isOpen).toBe(false);
    expect(queryClient.getQueryData(['auth', 'me'])).toBeUndefined();
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
  });

  it('no aparece ante el 401 de /auth/me ni el de /auth/login', async () => {
    renderApp('/estado');
    await screen.findByText('API en línea');
    await api.get('/auth/me').catch(() => {});
    await api.post('/auth/login', { username: 'admin', password: 'mala' }).catch(() => {});
    expect(useModalUnauthorizedStore.getState().isOpen).toBe(false);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });
});
