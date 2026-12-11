import { screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';

import { setMockSession } from '@/mocks/handlers/auth.handlers';
import { registerPhone } from '@/test/participant';
import { renderApp } from '@/test/render-app';

describe('ruteo', () => {
  // Las rutas de gestión piden sesión (ver require-admin.guard.test.tsx) y las del evento, el
  // registro del teléfono (ver require-participant.guard.test.tsx).
  beforeEach(() => {
    setMockSession(true);
    registerPhone();
  });

  it('una ruta inexistente muestra la página 404', async () => {
    renderApp('/no-existe');
    expect(await screen.findByText('Esta página no existe')).toBeInTheDocument();
  });

  it('la raíz ya no redirige al panel: es la página del invitado', async () => {
    const { router } = renderApp('/');
    expect(await screen.findByRole('heading', { level: 1, name: 'Álbumes' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/');
  });

  it.each([['/sorteo/3', 'Sorteo']])('%s muestra "%s" y "Próximamente"', async (path, title) => {
    renderApp(path);
    expect(await screen.findByRole('heading', { level: 1, name: title })).toBeInTheDocument();
    expect(screen.getByText('Próximamente')).toBeInTheDocument();
  });

  it('/f/<id> de una foto que no existe muestra "Esta foto ya no está disponible"', async () => {
    renderApp('/f/abc123');
    expect(await screen.findByText('Esta foto ya no está disponible')).toBeInTheDocument();
  });
});
