import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { registroTooManyAttemptsHandler } from '@/mocks/handlers/participants.handlers';
import { server } from '@/mocks/node';
import { PARTICIPANT_STORAGE_KEY, useParticipantStore } from '@/store/participant.store';
import { renderApp } from '@/test/render-app';

async function fillAndSubmit(name: string, identidad: string) {
  const user = userEvent.setup();
  const identidadInput = await screen.findByLabelText('Número de identidad');
  if (identidad) await user.type(identidadInput, identidad);
  if (name) await user.type(screen.getByLabelText('Nombre completo'), name);
  await user.click(screen.getByRole('button', { name: 'Registrarse' }));
  return user;
}

describe('/ sin registro: formulario', () => {
  it('muestra el logo, identidad y nombre (en ese orden), el aviso de privacidad y "Registrarse"', async () => {
    renderApp('/');
    expect(await screen.findByRole('heading', { level: 1, name: 'Registro' })).toBeInTheDocument();
    expect(
      screen.getByText('Ingresá tu identidad y tu nombre para entrar a los álbumes.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'UNO' })).toHaveAttribute(
      'src',
      '/images/registro/logo-uno-icono.jpg',
    );
    const identidad = screen.getByLabelText('Número de identidad');
    expect(identidad).toHaveAttribute('inputmode', 'text');
    expect(identidad).toHaveAttribute('autocomplete', 'off');
    expect(identidad).toHaveAttribute('maxlength', '30');
    const nombre = screen.getByLabelText('Nombre completo');
    expect(nombre).toHaveAttribute('autocomplete', 'name');
    // Primero la identidad y después el nombre, como en el diseño.
    expect(screen.getAllByRole('textbox')).toEqual([identidad, nombre]);
    // 16 px: con menos, iOS hace zoom al enfocar.
    expect(identidad).toHaveClass('text-base');
    expect(nombre).toHaveClass('text-base');
    expect(
      screen.getByText(
        'Las fotos que compartas serán visibles para los asistentes de los eventos.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Registrarse' })).toBeEnabled();
  });

  it('el nombre deja solo letras (con tildes, ñ y ü) y espacios', async () => {
    renderApp('/');
    const user = userEvent.setup();
    const nombre = await screen.findByLabelText('Nombre completo');
    await user.type(nombre, 'Ana2 Pé$rez Ñúñez 3Güell!');
    expect(nombre).toHaveValue('Ana Pérez Ñúñez Güell');
    await user.clear(nombre);
    await user.click(nombre);
    await user.paste('José 123 López_');
    expect(nombre).toHaveValue('José  López');
  });

  it('una sola palabra pide nombre y apellido, sin llamar a la API', async () => {
    let calls = 0;
    server.events.on('request:start', ({ request }) => {
      if (request.url.endsWith('/api/participantes/registro')) calls += 1;
    });
    renderApp('/');
    await fillAndSubmit('Ana', '0801199704643');
    expect(await screen.findByText('Escribí tu nombre y apellido.')).toBeInTheDocument();
    expect(screen.getByLabelText('Nombre completo')).toHaveAttribute('aria-invalid', 'true');
    expect(calls).toBe(0);
    server.events.removeAllListeners();
  });

  it('es texto libre: no agrega ni mueve guiones mientras se escribe', async () => {
    renderApp('/');
    const user = userEvent.setup();
    const identidad = await screen.findByLabelText('Número de identidad');
    await user.type(identidad, '0801199704643');
    expect(identidad).toHaveValue('0801199704643');
    await user.clear(identidad);
    await user.type(identidad, '01-2507-2005-00044');
    expect(identidad).toHaveValue('01-2507-2005-00044');
  });

  it('filtra lo que no es letra, dígito o guion, también en lo pegado', async () => {
    renderApp('/');
    const user = userEvent.setup();
    const identidad = await screen.findByLabelText('Número de identidad');
    await user.click(identidad);
    await user.paste('ab 12_#3-4');
    expect(identidad).toHaveValue('ab123-4');
  });

  it('no deja escribir más de 30 caracteres', async () => {
    renderApp('/');
    const user = userEvent.setup();
    const identidad = await screen.findByLabelText('Número de identidad');
    await user.type(identidad, '1'.repeat(35));
    expect(identidad).toHaveValue('1'.repeat(30));
  });

  it('valida los campos sin llamar a la API', async () => {
    let calls = 0;
    server.events.on('request:start', ({ request }) => {
      if (request.url.endsWith('/api/participantes/registro')) calls += 1;
    });
    renderApp('/');
    await fillAndSubmit('', '');
    expect(await screen.findByText('Escribí tu nombre.')).toBeInTheDocument();
    expect(screen.getByText('Escribí una identidad válida.')).toBeInTheDocument();
    expect(screen.getByLabelText('Número de identidad')).toHaveAttribute('aria-invalid', 'true');
    expect(calls).toBe(0);
    server.events.removeAllListeners();
  });

  it('un 400 del servidor pone el error en su campo', async () => {
    server.use(
      http.post('/api/participantes/registro', () =>
        HttpResponse.json(
          {
            message: 'Revisa los campos marcados.',
            data: [{ path: 'identidad', message: 'Identidad rechazada por el servidor.' }],
            title: 'Datos inválidos',
            success: false,
            statusCode: 400,
          },
          { status: 400 },
        ),
      ),
    );
    renderApp('/');
    await fillAndSubmit('Ana Torres', '0801199704643');
    expect(await screen.findByText('Identidad rechazada por el servidor.')).toBeInTheDocument();
    expect(screen.getByLabelText('Número de identidad')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.queryByText('Datos inválidos')).not.toBeInTheDocument();
  });

  it('un 429 muestra la alerta con title y message', async () => {
    server.use(registroTooManyAttemptsHandler);
    renderApp('/');
    await fillAndSubmit('Ana Torres', '0801199704643');
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Demasiados intentos');
    expect(alert).toHaveTextContent('Esperá un minuto y volvé a probar.');
  });

  it('sin conexión muestra la alerta "Sin conexión"', async () => {
    server.use(http.post('/api/participantes/registro', () => HttpResponse.error()));
    renderApp('/');
    await fillAndSubmit('Ana Torres', '0801199704643');
    expect(await screen.findByRole('alert')).toHaveTextContent('Sin conexión');
    expect(useParticipantStore.getState().token).toBeNull();
  });

  it('mientras espera, el botón dice "Registrando…" y se deshabilita', async () => {
    let release: () => void = () => {};
    const pending = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.post('/api/participantes/registro', async () => {
        await pending;
        return HttpResponse.json({}, { status: 500 });
      }),
    );
    renderApp('/');
    await fillAndSubmit('Ana Torres', '0801199704643');
    expect(await screen.findByRole('button', { name: 'Registrando…' })).toBeDisabled();
    release();
    expect(await screen.findByRole('button', { name: 'Registrarse' })).toBeEnabled();
  });

  it('con éxito guarda el registro y se queda en / mostrando el listado', async () => {
    const { router } = renderApp('/');
    const background = await screen.findByTestId('sky-background');
    await fillAndSubmit('  Ana Torres ', '0802199900001');
    expect(await screen.findByRole('heading', { level: 1, name: 'Álbumes' })).toBeInTheDocument();
    // El fondo es el mismo (no se vuelve a montar ni a animar): solo cambia la tarjeta.
    expect(screen.getByTestId('sky-background')).toBe(background);
    expect(screen.getByText('Hola, Ana')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/');

    const { token, participante } = useParticipantStore.getState();
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(participante).toMatchObject({ name: 'Ana Torres', identidad: '0802199900001' });
    // Persistido en localStorage (sobrevive a recargas), nunca en la URL.
    expect(localStorage.getItem(PARTICIPANT_STORAGE_KEY)).toContain(token);
    expect(router.state.location.href).not.toContain(token);
  });

  it('con una identidad ya registrada muestra el nombre guardado, no el escrito', async () => {
    renderApp('/');
    await fillAndSubmit('Otra Persona', '0801199704643');
    expect(await screen.findByText('Hola, María')).toBeInTheDocument();
    expect(useParticipantStore.getState().participante?.name).toBe('María López');
  });

  it('con éxito vuelve al redirect de la URL (página del evento)', async () => {
    const { router } = renderApp('/?redirect=%2Fevento%2Ffiesta-de-fin-de-ano');
    // María López está en la lista de ese evento: entra a su álbum (el registro no cambia).
    await fillAndSubmit('María López', '0801199704643');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Fiesta de fin de año' }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/evento/fiesta-de-fin-de-ano/album');
  });

  it('ignora el redirect a la ruta vieja /e/… y se queda en /', async () => {
    const { router } = renderApp('/?redirect=%2Fe%2Fdemo%2Falbum');
    await fillAndSubmit('Ana Torres', '0802199900001');
    expect(await screen.findByText('Hola, Ana')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/');
  });

  it('ignora un redirect externo y se queda en / con el listado', async () => {
    const { router } = renderApp('/?redirect=https%3A%2F%2Fotro.sitio%2Fevento%2Fdemo');
    await fillAndSubmit('Ana Torres', '0802199900001');
    expect(await screen.findByRole('heading', { level: 1, name: 'Álbumes' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/');
    expect(router.state.location.href).not.toContain('otro.sitio');
  });
});

describe('/ sin registro: fondo', () => {
  const originalMatchMedia = window.matchMedia;

  afterEach(() => {
    window.matchMedia = originalMatchMedia;
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  function mockMatchMedia(matchingQuery: string) {
    window.matchMedia = (query: string): MediaQueryList => ({
      matches: query === matchingQuery,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    });
  }

  async function renderRegistro() {
    const consoleError = vi.spyOn(console, 'error');
    const result = renderApp('/');
    await screen.findByRole('heading', { level: 1, name: 'Registro' });
    const background = screen.getByTestId('sky-background');
    return { ...result, background, consoleError };
  }

  it('sin WebGL (jsdom) queda la foto, sin canvas y sin errores', async () => {
    const { background, consoleError } = await renderRegistro();
    expect(background.querySelector('.bg-registro-hero')).not.toBeNull();
    expect(background.querySelector('canvas')).toBeNull();
    expect(consoleError).not.toHaveBeenCalled();
  });

  it('con prefers-reduced-motion queda la foto, sin canvas y sin errores', async () => {
    // Aunque el navegador tenga WebGL, con movimiento reducido no se crea el contexto.
    vi.stubGlobal('WebGLRenderingContext', function WebGLRenderingContext() {});
    const getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext');
    mockMatchMedia('(prefers-reduced-motion: reduce)');
    const { background, consoleError } = await renderRegistro();
    expect(background.querySelector('.bg-registro-hero')).not.toBeNull();
    expect(background.querySelector('canvas')).toBeNull();
    expect(getContext).not.toHaveBeenCalled();
    expect(consoleError).not.toHaveBeenCalled();
  });

  it('si el navegador no da el contexto WebGL, queda la foto sin canvas', async () => {
    vi.stubGlobal('WebGLRenderingContext', function WebGLRenderingContext() {});
    const getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const { background, consoleError } = await renderRegistro();
    expect(getContext).toHaveBeenCalledWith('webgl', expect.any(Object));
    expect(background.querySelector('canvas')).toBeNull();
    expect(consoleError).not.toHaveBeenCalled();
  });
});
