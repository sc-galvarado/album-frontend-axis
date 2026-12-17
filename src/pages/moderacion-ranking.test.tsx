import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { setMockSession } from '@/mocks/handlers/auth.handlers';
import { MOCK_EVENT_ID } from '@/mocks/handlers/event-participants.handlers';
import { TODAY_EVENT_SLUG } from '@/mocks/handlers/participants.handlers';
import { seedAlbum } from '@/mocks/handlers/photos.handlers';
import { toAdminFoto } from '@/mocks/handlers/moderation.handlers';
import { server } from '@/mocks/node';
import { FakeEventSource } from '@/test/event-source';
import { renderApp } from '@/test/render-app';

const PATH = `/admin/eventos/${MOCK_EVENT_ID}/fotos`;

async function openPage() {
  setMockSession(true);
  renderApp(PATH);
  await screen.findByRole('heading', { level: 1, name: 'Fiesta de fin de año' });
}

describe('moderación: los que más fotos subieron', () => {
  beforeEach(() => {
    FakeEventSource.install();
    Object.defineProperty(window, 'innerWidth', { value: 1280, configurable: true });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('muestra el top con posición, nombre y fotos visibles (sin boleto), y las ocultas al lado', async () => {
    server.use(
      http.get('/api/eventos/:eventoId/fotos/ranking', () =>
        HttpResponse.json({
          title: 'Ranking de fotos',
          message: 'ok',
          success: true,
          statusCode: 200,
          data: {
            ranking: [
              {
                posicion: 1,
                participante: { id: 'a', nombre: 'Ana Torres', boleto: 47 },
                visibles: 12,
                ocultas: 2,
              },
              {
                posicion: 2,
                participante: { id: 'b', nombre: 'Luis Hernández', boleto: 84 },
                visibles: 1,
                ocultas: 0,
              },
            ],
          },
        }),
      ),
    );
    await openPage();
    const rows = await screen.findAllByTestId('ranking-row');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent('Ana Torres');
    expect(rows[0]).not.toHaveTextContent('#047');
    expect(rows[0]).toHaveTextContent('12 fotos');
    expect(within(rows[0] as HTMLElement).getByTestId('ranking-hidden')).toHaveTextContent(
      '+2 ocultas',
    );
    expect(rows[1]).toHaveTextContent('1 foto');
    expect(within(rows[1] as HTMLElement).queryByTestId('ranking-hidden')).not.toBeInTheDocument();
  });

  it('sin fotos dice "Todavía nadie subió fotos"', async () => {
    await openPage();
    expect(await screen.findByText('Todavía nadie subió fotos')).toBeInTheDocument();
  });

  it('en el celular es plegable y arranca cerrado', async () => {
    await openPage();
    const toggle = await screen.findByRole('button', { name: /Los que más fotos subieron/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(
      screen.getByTestId('photo-ranking').querySelector('#photo-ranking-body'),
    ).toHaveAttribute('data-open', 'false');
    await userEvent.setup().click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
  });

  it('se vuelve a pedir con un evento en vivo (con debounce)', async () => {
    let calls = 0;
    server.use(
      http.get('/api/eventos/:eventoId/fotos/ranking', () => {
        calls += 1;
        return HttpResponse.json({
          title: 'Ranking de fotos',
          message: 'ok',
          success: true,
          statusCode: 200,
          data: { ranking: [] },
        });
      }),
    );
    const ids = seedAlbum(TODAY_EVENT_SLUG, 2);
    await openPage();
    await waitFor(() => expect(FakeEventSource.instances.length).toBe(1));
    await waitFor(() => expect(calls).toBe(1));
    act(() => FakeEventSource.last.open());
    const emitHidden = () =>
      act(() =>
        FakeEventSource.last.emit('foto-oculta', {
          foto: toAdminFoto(ids[0] ?? ''),
          resumen: { total: 2, visibles: 1, ocultas: 1 },
        }),
      );
    // Varios cambios seguidos se juntan en un solo pedido.
    emitHidden();
    emitHidden();
    emitHidden();
    expect(calls).toBe(1);
    await waitFor(() => expect(calls).toBe(2));
    await new Promise((resolve) => setTimeout(resolve, 1800));
    expect(calls).toBe(2);
  });
});
