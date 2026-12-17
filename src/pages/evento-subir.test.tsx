import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import {
  flakyUploadHandler,
  getReceivedUploads,
  notYourPhotoBody,
  tooLargeBody,
  uploadForbiddenHandler,
  uploadTooLargeHandler,
  uploadUnsupportedHandler,
} from '@/mocks/handlers/photos.handlers';
import { TODAY_EVENT_SLUG } from '@/mocks/handlers/participants.handlers';
import { server } from '@/mocks/node';
import { useParticipantStore } from '@/store/participant.store';
import { registerPhone } from '@/test/participant';
import { renderApp } from '@/test/render-app';

const SUBIR = `/evento/${TODAY_EVENT_SLUG}/subir`;

function photo(name = 'a.jpg', type = 'image/jpeg'): File {
  return new File([new Uint8Array(10)], name, { type });
}

/** Frena los `POST` de subida hasta llamar a `release()` (después sigue el handler normal). */
function gateUploads(): () => void {
  let release: () => void = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  server.use(
    http.post('/api/album/:slug/fotos', async () => {
      await gate;
      return undefined;
    }),
  );
  return release;
}

async function openSubir() {
  registerPhone();
  const view = renderApp(SUBIR);
  await screen.findByRole('heading', { level: 1, name: 'Subir fotos' });
  return { ...view, user: userEvent.setup({ applyAccept: false }) };
}

/** Elige las fotos y toca "Subir N fotos": desde ahí se suben. */
async function pickAndSubmit(user: ReturnType<typeof userEvent.setup>, files: File | File[]) {
  await user.upload(gallery(), files);
  await user.click(await screen.findByTestId('upload-submit'));
}

const gallery = () => screen.getByLabelText('Elegir de la galería');
const rows = () =>
  within(screen.getByRole('list', { name: 'Fotos para subir' })).getAllByRole('listitem');

describe('/evento/$slug/subir', () => {
  it('muestra el evento, los dos selectores, el contador y el pie con la ayuda', async () => {
    await openSubir();
    // El nombre del evento está en la cabecera y en el bloque de la pantalla.
    expect(screen.getAllByText('Fiesta de fin de año')).toHaveLength(2);
    expect(screen.getByText('Cena y fotos con todo el equipo.')).toBeInTheDocument();
    const camera = screen.getByLabelText('Tomar foto');
    expect(camera).toHaveAttribute('accept', 'image/*');
    expect(camera).toHaveAttribute('capture', 'environment');
    expect(gallery()).toHaveAttribute('multiple');
    expect(await screen.findByTestId('upload-count')).toHaveTextContent('0 fotos');
    expect(screen.getByRole('link', { name: 'Listo, volver al álbum' })).toHaveAttribute(
      'href',
      `/evento/${TODAY_EVENT_SLUG}/album`,
    );
    // Sin fotos subiendo no hay aviso de "siguen subiendo".
    expect(
      screen.queryByText('Las fotos siguen subiendo aunque salgas de esta pantalla.'),
    ).not.toBeInTheDocument();
    // La cabecera del evento sigue arriba, sin boleto.
    expect(screen.getByRole('banner')).toHaveTextContent('Fiesta de fin de año');
    expect(screen.queryByText(/boleto/i)).not.toBeInTheDocument();
  });

  it('elegir dos fotos: las sube de a una, las marca Compartida y avisa "2 fotos compartidas"', async () => {
    const { user } = await openSubir();
    await pickAndSubmit(user, [photo('a.jpg'), photo('b.png', 'image/png')]);
    expect(await screen.findByTestId('upload-count')).toHaveTextContent(/^2 fotos/);
    expect(rows()).toHaveLength(2);
    await waitFor(() => expect(screen.getAllByText('Compartida')).toHaveLength(2));
    expect(await screen.findByText('2 fotos compartidas')).toBeInTheDocument();
    // Un ID de subida distinto por foto.
    const uploads = getReceivedUploads();
    expect(uploads).toHaveLength(2);
    expect(uploads[0]?.uploadId).not.toBe(uploads[1]?.uploadId);
  });

  it('una sola foto avisa "1 foto compartida · puedes seguir navegando"', async () => {
    const { user } = await openSubir();
    await pickAndSubmit(user, photo());
    expect(
      await screen.findByText('1 foto compartida · puedes seguir navegando'),
    ).toBeInTheDocument();
  });

  it('no hay tope: 60 fotos entran a la lista y el contador dice "60 fotos"', async () => {
    const { user } = await openSubir();
    await user.upload(
      gallery(),
      Array.from({ length: 60 }, (_, index) => photo(`f${index}.jpg`)),
    );
    expect(await screen.findByTestId('upload-count')).toHaveTextContent(/^60 fotos/);
    expect(rows()).toHaveLength(60);
    expect(screen.queryByText(/Podés subir hasta/)).not.toBeInTheDocument();
  });

  it('un video se rechaza al elegirlo: "Solo se pueden subir fotos."', async () => {
    const { user } = await openSubir();
    await user.upload(gallery(), photo('video.mp4', 'video/mp4'));
    expect(await screen.findByText('Solo se pueden subir fotos.')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Fotos para subir' })).not.toBeInTheDocument();
    expect(screen.getByTestId('upload-count')).toHaveTextContent('0 fotos');
  });

  describe('estados de cada fila', () => {
    it('Subiendo la que va y En cola las de atrás; al soltar, Compartida', async () => {
      const release = gateUploads();
      const { user } = await openSubir();
      await pickAndSubmit(user, [photo('a.jpg'), photo('b.jpg')]);
      expect(await screen.findByText(/^Subiendo \d+%$/)).toBeInTheDocument();
      expect(screen.getByText('En cola')).toBeInTheDocument();
      expect(screen.getByRole('progressbar')).toBeInTheDocument();
      release();
      await waitFor(() => expect(screen.getAllByText('Compartida')).toHaveLength(2));
    });

    it('un 503 que se recupera: "Sin señal · se reintentará sola" y termina Compartida', async () => {
      server.use(flakyUploadHandler(1));
      const { user } = await openSubir();
      await pickAndSubmit(user, photo());
      expect(await screen.findByText('Sin señal · se reintentará sola')).toBeInTheDocument();
      expect(await screen.findByText('Compartida')).toBeInTheDocument();
      // El reintento fue con el mismo ID de subida.
      const ids = getReceivedUploads().map((upload) => upload.uploadId);
      expect(new Set(ids).size).toBe(1);
    });

    it('sin red muestra "Sin señal" y reintenta de inmediato con el evento online', async () => {
      let calls = 0;
      server.use(
        http.post(
          '/api/album/:slug/fotos',
          () => {
            calls += 1;
            return HttpResponse.error();
          },
          { once: true },
        ),
      );
      const { user } = await openSubir();
      await pickAndSubmit(user, photo());
      expect(await screen.findByText('Sin señal · se reintentará sola')).toBeInTheDocument();
      window.dispatchEvent(new Event('online'));
      expect(await screen.findByText('Compartida')).toBeInTheDocument();
      expect(calls).toBe(1);
    });

    it.each([
      ['413', uploadTooLargeHandler, 'La foto supera los 15 MB.'],
      ['415', uploadUnsupportedHandler, 'Solo se pueden subir fotos JPEG, PNG o WebP.'],
      [
        '403',
        uploadForbiddenHandler,
        'Tu identidad no está en la lista de este evento. Hablá con el organizador.',
      ],
    ])(
      'un %s queda en error con el mensaje de la API, Reintentar y Quitar',
      async (_s, handler, message) => {
        server.use(handler);
        const { user } = await openSubir();
        await pickAndSubmit(user, photo());
        expect(await screen.findByText(message)).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Reintentar' })).toBeInTheDocument();
        await user.click(screen.getByRole('button', { name: 'Quitar' }));
        expect(screen.queryByRole('list', { name: 'Fotos para subir' })).not.toBeInTheDocument();
      },
    );

    it('"Reintentar" tras un error definitivo vuelve a subir con el mismo ID', async () => {
      const ids: string[] = [];
      server.use(
        http.post(
          '/api/album/:slug/fotos',
          async ({ request }) => {
            const form = await request.formData();
            ids.push(String(form.get('uploadId')));
            return HttpResponse.json(tooLargeBody, { status: 413 });
          },
          { once: true },
        ),
      );
      const { user } = await openSubir();
      await pickAndSubmit(user, photo());
      await user.click(await screen.findByRole('button', { name: 'Reintentar' }));
      expect(await screen.findByText('Compartida')).toBeInTheDocument();
      expect(getReceivedUploads()[0]?.uploadId).toBe(ids[0]);
    });

    it('✕ quita la foto que está subiendo y cancela el request', async () => {
      gateUploads();
      const { user } = await openSubir();
      await pickAndSubmit(user, photo('a.jpg'));
      await screen.findByText(/^Subiendo \d+%$/);
      await user.click(screen.getByRole('button', { name: 'Quitar a.jpg' }));
      expect(screen.queryByRole('list', { name: 'Fotos para subir' })).not.toBeInTheDocument();
      expect(screen.getByTestId('upload-count')).toHaveTextContent('0 fotos');
    });

    it('con todas compartidas, "Subir otras fotos" limpia el lote', async () => {
      const { user } = await openSubir();
      await pickAndSubmit(user, photo());
      await user.click(await screen.findByRole('button', { name: 'Subir otras fotos' }));
      expect(screen.queryByRole('list', { name: 'Fotos para subir' })).not.toBeInTheDocument();
      expect(screen.getByTestId('upload-count')).toHaveTextContent('0 fotos');
    });
  });

  describe('descripción', () => {
    it('escrita antes de que salga el request, viaja en el request (sin PATCH)', async () => {
      const release = gateUploads();
      let patches = 0;
      server.use(
        http.patch('/api/album/:slug/fotos/:fotoId', () => {
          patches += 1;
          return undefined;
        }),
      );
      const { user } = await openSubir();
      await pickAndSubmit(user, [photo('a.jpg'), photo('b.jpg')]);
      // `b.jpg` espera en la cola: su request todavía no salió.
      await user.type(screen.getByLabelText(/Descripción \(opcional\) de b\.jpg/), 'El brindis');
      release();
      await waitFor(() => expect(screen.getAllByText('Compartida')).toHaveLength(2));
      const second = getReceivedUploads()[1];
      expect(second?.descripcion).toBe('El brindis');
      expect(patches).toBe(0);
    });

    it('escrita después de subir, se guarda con el PATCH al salir del campo', async () => {
      const bodies: unknown[] = [];
      server.use(
        http.patch('/api/album/:slug/fotos/:fotoId', async ({ request }) => {
          bodies.push(await request.clone().json());
          return undefined;
        }),
      );
      const { user } = await openSubir();
      await pickAndSubmit(user, photo('a.jpg'));
      await screen.findByText('Compartida');
      const input = screen.getByLabelText(/Descripción \(opcional\) de a\.jpg/);
      await user.type(input, 'Bienvenida en el lobby');
      await user.tab();
      await waitFor(() => expect(bodies).toEqual([{ descripcion: 'Bienvenida en el lobby' }]));
      expect(input).toHaveValue('Bienvenida en el lobby');
    });

    it('si el PATCH falla (403) muestra el error en la fila sin perder lo escrito', async () => {
      server.use(
        http.patch('/api/album/:slug/fotos/:fotoId', () =>
          HttpResponse.json(notYourPhotoBody, { status: 403 }),
        ),
      );
      const { user } = await openSubir();
      await pickAndSubmit(user, photo('a.jpg'));
      await screen.findByText('Compartida');
      const input = screen.getByLabelText(/Descripción \(opcional\) de a\.jpg/);
      await user.type(input, 'Mi texto');
      await user.tab();
      expect(
        await screen.findByText('Solo quien subió la foto puede cambiar la descripción.'),
      ).toBeInTheDocument();
      expect(input).toHaveValue('Mi texto');
      expect(screen.getByText('Compartida')).toBeInTheDocument();
    });

    it('el contador de caracteres aparece al acercarse a 300', async () => {
      const { user } = await openSubir();
      await pickAndSubmit(user, photo('a.jpg'));
      await screen.findByText('Compartida');
      const input = screen.getByLabelText(/Descripción \(opcional\) de a\.jpg/);
      expect(screen.queryByText(/\/300$/)).not.toBeInTheDocument();
      await user.click(input);
      await user.paste('x'.repeat(260));
      expect(screen.getByText('260/300')).toBeInTheDocument();
      expect(input).toHaveAttribute('maxlength', '300');
    });
  });

  it('un 401 en la subida borra el registro y manda al registro (vuelve a /subir)', async () => {
    server.use(
      http.post('/api/album/:slug/fotos', () =>
        HttpResponse.json(
          {
            statusCode: 401,
            title: 'Registro no encontrado',
            message: 'Registrate para continuar.',
            success: false,
            data: null,
          },
          { status: 401 },
        ),
      ),
    );
    const { user, router } = await openSubir();
    await pickAndSubmit(user, photo());
    expect(await screen.findByRole('heading', { level: 1, name: 'Registro' })).toBeInTheDocument();
    expect(useParticipantStore.getState().token).toBeNull();
    expect(router.state.location.pathname).toBe('/');
    expect(router.state.location.search).toEqual({ redirect: SUBIR });
  });
});

describe('botón Subir', () => {
  it('elegir 3 fotos no llama a la API: quedan "Lista para subir" y el botón dice "Subir 3 fotos"', async () => {
    const { user } = await openSubir();
    await user.upload(gallery(), [photo('a.jpg'), photo('b.jpg'), photo('c.jpg')]);
    expect(await screen.findByRole('button', { name: 'Subir 3 fotos' })).toBeInTheDocument();
    expect(screen.getAllByText('Lista para subir')).toHaveLength(3);
    expect(screen.getByTestId('upload-count')).toHaveTextContent('3 fotos · 3 listas para subir');
    expect(screen.getByTestId('upload-count')).not.toHaveTextContent('subiendo');
    expect(screen.getByText('Tocá Subir para compartirlas.')).toBeInTheDocument();
    expect(
      screen.queryByText('Las fotos siguen subiendo aunque salgas de esta pantalla.'),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Listo, volver al álbum' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Volver al álbum' })).toBeInTheDocument();
    // Pasa un rato y sigue sin subir nada.
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(getReceivedUploads()).toHaveLength(0);
  });

  it('con una sola foto dice "Subir 1 foto"', async () => {
    const { user } = await openSubir();
    await user.upload(gallery(), photo());
    expect(await screen.findByRole('button', { name: 'Subir 1 foto' })).toBeInTheDocument();
  });

  it('"Subir 3 fotos" las sube y el botón vuelve a "Listo, volver al álbum"', async () => {
    const { user } = await openSubir();
    await user.upload(gallery(), [photo('a.jpg'), photo('b.jpg'), photo('c.jpg')]);
    await user.click(await screen.findByRole('button', { name: 'Subir 3 fotos' }));
    expect(await screen.findByRole('link', { name: 'Listo, volver al álbum' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Subir \d+ fotos?$/ })).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getAllByText('Compartida')).toHaveLength(3));
    expect(getReceivedUploads()).toHaveLength(3);
    expect(await screen.findByText('3 fotos compartidas')).toBeInTheDocument();
  });

  it('Quitar una elegida la saca sin llamar a la API y el botón pasa a "Subir 2 fotos"', async () => {
    const { user } = await openSubir();
    await user.upload(gallery(), [photo('a.jpg'), photo('b.jpg'), photo('c.jpg')]);
    await user.click(await screen.findByRole('button', { name: 'Quitar b.jpg' }));
    expect(screen.getByRole('button', { name: 'Subir 2 fotos' })).toBeInTheDocument();
    expect(rows()).toHaveLength(2);
    expect(getReceivedUploads()).toHaveLength(0);
  });

  it('una descripción escrita antes de subir queda en la foto subida', async () => {
    const { user } = await openSubir();
    await user.upload(gallery(), photo('a.jpg'));
    await user.type(await screen.findByLabelText('Descripción (opcional) de a.jpg'), 'En la cena');
    await user.click(screen.getByRole('button', { name: 'Subir 1 foto' }));
    await screen.findByText('Compartida');
    expect(getReceivedUploads()[0]?.descripcion).toBe('En la cena');
  });

  it('sumar más fotos antes de tocar Subir suma al contador y al botón', async () => {
    const { user } = await openSubir();
    await user.upload(gallery(), [photo('a.jpg'), photo('b.jpg')]);
    await user.upload(gallery(), photo('c.jpg'));
    expect(await screen.findByRole('button', { name: 'Subir 3 fotos' })).toBeInTheDocument();
    expect(screen.getByTestId('upload-count')).toHaveTextContent('3 fotos · 3 listas para subir');
  });

  it('salir de la pantalla y volver conserva las elegidas; no hay píldora de "subiendo"', async () => {
    const { user } = await openSubir();
    await user.upload(gallery(), [photo('a.jpg'), photo('b.jpg')]);
    await user.click(await screen.findByRole('link', { name: 'Volver al álbum' }));
    await screen.findByText('Todavía no hay fotos. ¡Subí la primera!');
    expect(screen.queryByRole('link', { name: /^Subiendo/ })).not.toBeInTheDocument();
    await user.click(screen.getAllByRole('link', { name: 'Subir fotos' }).at(-1)!);
    expect(await screen.findByRole('button', { name: 'Subir 2 fotos' })).toBeInTheDocument();
    expect(rows()).toHaveLength(2);
    expect(getReceivedUploads()).toHaveLength(0);
  });

  it('con unas subiendo y otras elegidas, el contador las separa', async () => {
    gateUploads();
    const { user } = await openSubir();
    await pickAndSubmit(user, photo('a.jpg'));
    await screen.findByText(/^Subiendo \d+%$/);
    await user.upload(gallery(), [photo('b.jpg'), photo('c.jpg')]);
    expect(await screen.findByTestId('upload-count')).toHaveTextContent(
      '3 fotos · 2 listas para subir · 1 subiendo',
    );
    expect(screen.getByRole('button', { name: 'Subir 2 fotos' })).toBeInTheDocument();
    expect(
      screen.getByText('Las fotos siguen subiendo aunque salgas de esta pantalla.'),
    ).toBeInTheDocument();
  });
});

describe('subidas fuera de la pantalla', () => {
  it('en otra página del evento, la cabecera muestra "Subiendo 1 foto…" y lleva a /subir', async () => {
    const release = gateUploads();
    const { user, router } = await openSubir();
    await pickAndSubmit(user, photo());
    await screen.findByText(/^Subiendo \d+%$/);
    // En /subir no se repite la píldora: la pantalla ya muestra el estado.
    expect(screen.queryByRole('link', { name: /^Subiendo 1 foto/ })).not.toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: 'Listo, volver al álbum' }));
    const pill = await screen.findByRole('link', { name: 'Subiendo 1 foto…' });
    expect(pill).toHaveAttribute('href', SUBIR);
    expect(router.state.location.pathname).toBe(`/evento/${TODAY_EVENT_SLUG}/album`);

    release();
    await waitFor(() =>
      expect(screen.queryByRole('link', { name: 'Subiendo 1 foto…' })).not.toBeInTheDocument(),
    );
    expect(
      await screen.findByText('1 foto compartida · puedes seguir navegando'),
    ).toBeInTheDocument();
  });

  it('sin señal la píldora dice "Sin señal · 1 foto esperando"', async () => {
    server.use(http.post('/api/album/:slug/fotos', () => HttpResponse.error()));
    const { user } = await openSubir();
    await pickAndSubmit(user, photo());
    await screen.findByText('Sin señal · se reintentará sola');
    await user.click(screen.getByRole('link', { name: 'Listo, volver al álbum' }));
    expect(
      await screen.findByRole('link', { name: 'Sin señal · 1 foto esperando' }),
    ).toBeInTheDocument();
  });

  it('las fotos siguen subiendo aunque se salga de la pantalla y se vuelva: la fila sigue ahí', async () => {
    const release = gateUploads();
    const { user } = await openSubir();
    await pickAndSubmit(user, photo('a.jpg'));
    await screen.findByText(/^Subiendo \d+%$/);
    await user.click(screen.getByRole('link', { name: 'Listo, volver al álbum' }));
    await user.click(await screen.findByRole('link', { name: 'Subiendo 1 foto…' }));
    expect(await screen.findByText(/^Subiendo \d+%$/)).toBeInTheDocument();
    release();
    expect(await screen.findByText('Compartida')).toBeInTheDocument();
  });
});

describe('álbum: botón "Subir fotos"', () => {
  it('lleva a /evento/$slug/subir', async () => {
    registerPhone();
    const { router } = renderApp(`/evento/${TODAY_EVENT_SLUG}/album`);
    // Con el álbum vacío el botón es el del aviso (el de escritorio de la cabecera es otro).
    await screen.findByText('Todavía no hay fotos. ¡Subí la primera!');
    const button = screen.getAllByRole('link', { name: 'Subir fotos' }).at(-1)!;
    expect(button).toHaveAttribute('href', SUBIR);
    await userEvent.setup().click(button);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Subir fotos' }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(SUBIR);
  });
});
