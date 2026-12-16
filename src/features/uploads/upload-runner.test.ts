import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createUploadRunner, type UploadRunnerDeps } from '@/features/uploads/upload-runner';
import { NotAnImageError, UnreadableImageError } from '@/lib/image-prepare';
import {
  apiErrorBody,
  axiosCanceledError,
  axiosNetworkError,
  axiosResponseError,
} from '@/test/axios-error';
import { createUploadQueueStore, isPending, type UploadItem } from '@/store/upload-queue.store';
import type { Foto, UploadPhotoInput } from '@/types/photos/photos.type';

function foto(id: string, descripcion: string | null = null): Foto {
  return {
    id,
    descripcion,
    ancho: 800,
    alto: 600,
    autor: { nombre: 'María López' },
    createdAt: '2026-12-20T20:15:42.123Z',
    urls: { imagen: `/api/fotos/${id}/imagen`, miniatura: `/api/fotos/${id}/miniatura` },
  };
}

function image(name = 'a.jpg', type = 'image/jpeg'): File {
  return new File([new Uint8Array(10)], name, { type });
}

interface PendingUpload {
  input: UploadPhotoInput;
  resolve: (value: Foto) => void;
  reject: (error: unknown) => void;
}

/** Los runners de la prueba en curso: se sueltan al terminar (enganchan `beforeunload` y `online` de `window`). */
const runners: Array<{ dispose: () => void }> = [];

function setup(overrides: Partial<UploadRunnerDeps> = {}) {
  const store = createUploadQueueStore();
  const uploads: PendingUpload[] = [];
  let counter = 0;
  const deps: UploadRunnerDeps = {
    prepare: vi.fn((file: File) =>
      Promise.resolve({ blob: file, preview: new Blob(['p']), width: 1, height: 1, asIs: true }),
    ),
    upload: vi.fn(
      (input: UploadPhotoInput) =>
        new Promise<Foto>((resolve, reject) => {
          uploads.push({ input, resolve, reject });
        }),
    ),
    updateDescription: vi.fn((_slug, fotoId, body) =>
      Promise.resolve(foto(fotoId, body.descripcion)),
    ),
    newUploadId: () => `id-${(counter += 1)}`,
    createObjectURL: vi.fn(() => `blob:preview-${(counter += 1)}`),
    revokeObjectURL: vi.fn(),
    retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 30_000),
    notify: { shared: vi.fn(), rejected: vi.fn() },
    ...overrides,
  };
  const raw = createUploadRunner(deps, store);
  runners.push(raw);
  // Casi todas las pruebas quieren fotos ya confirmadas: `addFiles` las elige y `submit` las manda.
  // Las de `elegida` usan `raw` (elegir sin subir).
  const runner = {
    ...raw,
    addFiles: (slug: string, files: File[]) => {
      const created = raw.addFiles(slug, files);
      raw.submit(slug);
      return created;
    },
  };
  const items = (): UploadItem[] => store.getState().items;
  return { store, deps, runner, raw, uploads, items };
}

/** Deja correr las promesas pendientes y los timers que vencen en `ms`. */
const tick = (ms = 0) => vi.advanceTimersByTimeAsync(ms);

describe('cola de subidas', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    for (const runner of runners.splice(0)) runner.dispose();
    vi.useRealTimers();
  });

  describe('elegir y subir (botón Subir)', () => {
    it('elegir no achica ni sube: quedan en elegida, con vista previa del archivo y sin pendientes', async () => {
      const { raw, items, deps, store } = setup();
      raw.addFiles('fiesta', [image('a.jpg'), image('b.jpg'), image('c.jpg')]);
      await tick(50);
      expect(items().map((item) => item.status)).toEqual(['elegida', 'elegida', 'elegida']);
      expect(items().every((item) => item.previewUrl?.startsWith('blob:preview-'))).toBe(true);
      expect(deps.prepare).not.toHaveBeenCalled();
      expect(deps.upload).not.toHaveBeenCalled();
      expect(items().filter(isPending)).toHaveLength(0);
      expect(store.getState().items).toHaveLength(3);
    });

    it('submit pasa solo las elegidas de ese evento a la cola y suelta la vista previa del archivo', async () => {
      const { raw, items, deps, uploads } = setup();
      raw.addFiles('fiesta', [image('a.jpg'), image('b.jpg')]);
      raw.addFiles('otro', [image('z.jpg')]);
      const before = items()
        .filter((item) => item.slug === 'fiesta')
        .map((item) => item.previewUrl);
      expect(raw.submit('fiesta')).toBe(2);
      for (const url of before) expect(deps.revokeObjectURL).toHaveBeenCalledWith(url);
      await tick();
      expect(uploads).toHaveLength(1);
      expect(items().find((item) => item.slug === 'otro')?.status).toBe('elegida');
    });

    it('quitar una elegida la saca sin tocar el servidor y libera su vista previa', () => {
      const { raw, items, deps } = setup();
      const [created] = raw.addFiles('fiesta', [image('a.jpg'), image('b.jpg')]);
      raw.remove(created?.localId ?? '');
      expect(items()).toHaveLength(1);
      expect(deps.revokeObjectURL).toHaveBeenCalledWith(created?.previewUrl);
      expect(deps.upload).not.toHaveBeenCalled();
    });

    it('la descripción escrita mientras es elegida viaja con la subida', async () => {
      const { raw, uploads } = setup();
      const [created] = raw.addFiles('fiesta', [image('a.jpg')]);
      raw.setDescription(created?.localId ?? '', '  En la cena  ');
      raw.submit('fiesta');
      await tick();
      expect(uploads[0]?.input.descripcion).toBe('En la cena');
    });

    it('el aviso final cuenta solo las que se subieron, no las elegidas que esperan', async () => {
      const { raw, uploads, deps } = setup();
      const [first] = raw.addFiles('fiesta', [image('a.jpg')]);
      raw.submit('fiesta');
      raw.addFiles('fiesta', [image('b.jpg'), image('c.jpg')]);
      await tick();
      uploads[0]?.resolve(foto('f1'));
      await tick();
      expect(first?.localId).toBeTruthy();
      expect(deps.notify.shared).toHaveBeenCalledTimes(1);
      expect(deps.notify.shared).toHaveBeenCalledWith(1);
    });
  });

  describe('agregar', () => {
    it('cada foto tiene su ID de subida y pasa de preparando a en-cola con su vista previa', async () => {
      const { runner, items, deps } = setup();
      const created = runner.addFiles('fiesta', [image('a.jpg'), image('b.jpg')]);
      expect(created).toHaveLength(2);
      expect(created[0]?.uploadId).not.toBe(created[1]?.uploadId);
      expect(items().every((item) => item.status === 'preparando')).toBe(true);
      await tick();
      // Solo se achica la que sigue; la segunda espera a que la primera se suba.
      expect(deps.prepare).toHaveBeenCalledTimes(1);
      expect(items()[0]?.previewUrl).toMatch(/^blob:preview-/);
      expect(items()[1]?.status).toBe('preparando');
    });

    it('achica de a una foto por vez', async () => {
      let active = 0;
      let maxActive = 0;
      const { runner } = setup({
        prepare: async (file) => {
          active += 1;
          maxActive = Math.max(maxActive, active);
          await new Promise((resolve) => setTimeout(resolve, 10));
          active -= 1;
          return { blob: file, preview: null, width: 1, height: 1, asIs: true };
        },
      });
      runner.addFiles('fiesta', [image('a.jpg'), image('b.jpg'), image('c.jpg')]);
      await tick(100);
      expect(maxActive).toBe(1);
    });

    it('rechaza lo que no es imagen con el aviso "Solo se pueden subir fotos."', () => {
      const { runner, items, deps } = setup();
      runner.addFiles('fiesta', [image('v.mp4', 'video/mp4'), image('a.jpg')]);
      expect(deps.notify.rejected).toHaveBeenCalledWith('Solo se pueden subir fotos.');
      expect(items()).toHaveLength(1);
    });

    it('no tiene tope: entran todas las fotos, de cualquier cantidad, sin avisos', () => {
      const { runner, items, deps } = setup();
      const many = Array.from({ length: 60 }, (_, index) => image(`${index}.jpg`));
      runner.addFiles('fiesta', many);
      runner.addFiles('fiesta', [image('extra.jpg')]);
      expect(items()).toHaveLength(61);
      expect(deps.notify.rejected).not.toHaveBeenCalled();
    });

    it('con muchas fotos achica una sola a la vez y la siguiente recién cuando la anterior se subió', async () => {
      const prepared: string[] = [];
      const { runner, uploads, items } = setup({
        prepare: async (file) => {
          prepared.push(file.name);
          return { blob: file, preview: null, width: 1, height: 1, asIs: true };
        },
      });
      runner.addFiles('fiesta', [image('a.jpg'), image('b.jpg'), image('c.jpg')]);
      await tick();
      expect(prepared).toEqual(['a.jpg']);
      expect(items().filter((item) => item.status === 'en-cola')).toHaveLength(0);

      uploads[0]?.resolve(foto('f1'));
      await tick();
      expect(prepared).toEqual(['a.jpg', 'b.jpg']);
      uploads[1]?.resolve(foto('f2'));
      await tick();
      expect(prepared).toEqual(['a.jpg', 'b.jpg', 'c.jpg']);
      uploads[2]?.resolve(foto('f3'));
      await tick();
      expect(items().every((item) => item.status === 'compartida')).toBe(true);
    });

    it('el máximo es por evento: otro evento tiene su propio lote', () => {
      const { runner, items } = setup();
      runner.addFiles('uno', [image('1.jpg'), image('2.jpg')]);
      runner.addFiles('dos', [image('3.jpg')]);
      expect(items()).toHaveLength(3);
    });

    it('una HEIC que el navegador no puede leer queda en error con "No pudimos leer esta foto. Probá con otra."', async () => {
      const { runner, items } = setup({
        prepare: () => Promise.reject(new UnreadableImageError()),
      });
      runner.addFiles('fiesta', [image('iphone.heic', 'image/heic')]);
      await tick();
      expect(items()[0]).toMatchObject({
        status: 'error',
        errorMessage: 'No pudimos leer esta foto. Probá con otra.',
      });
    });

    it('un error de preparación que no es de imagen también se muestra como foto ilegible', async () => {
      const { runner, items } = setup({ prepare: () => Promise.reject(new NotAnImageError()) });
      runner.addFiles('fiesta', [image('a.jpg')]);
      await tick();
      expect(items()[0]?.errorMessage).toBe('Solo se pueden subir fotos.');
    });
  });

  describe('subir', () => {
    it('sube de a una por vez, en orden, aunque haya varias en cola', async () => {
      const { runner, uploads, items } = setup();
      runner.addFiles('fiesta', [image('a.jpg'), image('b.jpg'), image('c.jpg')]);
      await tick();
      expect(uploads).toHaveLength(1);
      expect(items().map((item) => item.status)).toEqual(['subiendo', 'preparando', 'preparando']);

      uploads[0]?.resolve(foto('f1'));
      await tick();
      expect(uploads).toHaveLength(2);
      expect(items().map((item) => item.status)).toEqual(['compartida', 'subiendo', 'preparando']);
    });

    it('manda el slug, el uploadId y el archivo, y refleja el progreso', async () => {
      const { runner, uploads, items } = setup();
      const [created] = runner.addFiles('fiesta', [image('a.jpg')]);
      await tick();
      const sent = uploads[0]?.input;
      expect(sent).toMatchObject({ slug: 'fiesta', uploadId: created?.uploadId });
      sent?.onProgress?.(62);
      expect(items()[0]).toMatchObject({ status: 'subiendo', progress: 62 });
    });

    it('al terminar guarda la foto devuelta y la marca compartida', async () => {
      const { runner, uploads, items } = setup();
      runner.addFiles('fiesta', [image('a.jpg')]);
      await tick();
      uploads[0]?.resolve(foto('f1'));
      await tick();
      expect(items()[0]).toMatchObject({ status: 'compartida', progress: 100 });
      expect(items()[0]?.foto?.id).toBe('f1');
    });

    it('avisa una sola vez cuando termina todo el lote: "1 foto compartida" y "3 fotos compartidas"', async () => {
      const first = setup();
      first.runner.addFiles('fiesta', [image('a.jpg')]);
      await tick();
      first.uploads[0]?.resolve(foto('f1'));
      await tick();
      expect(first.deps.notify.shared).toHaveBeenCalledExactlyOnceWith(1);

      const batch = setup();
      batch.runner.addFiles('fiesta', [image('a.jpg'), image('b.jpg'), image('c.jpg')]);
      await tick();
      for (const id of ['f1', 'f2', 'f3']) {
        batch.uploads.at(-1)?.resolve(foto(id));
        await tick();
        if (id !== 'f3') expect(batch.deps.notify.shared).not.toHaveBeenCalled();
      }
      expect(batch.deps.notify.shared).toHaveBeenCalledExactlyOnceWith(3);
    });
  });

  describe('reintentos solos', () => {
    it('ante un error de red reintenta con el MISMO uploadId y con espera creciente 1 s, 2 s, 4 s…', async () => {
      const { runner, uploads, items } = setup();
      const [created] = runner.addFiles('fiesta', [image('a.jpg')]);
      await tick();

      uploads[0]?.reject(axiosNetworkError());
      await tick();
      expect(items()[0]?.status).toBe('reintentando');
      expect(uploads).toHaveLength(1);
      await tick(999);
      expect(uploads).toHaveLength(1);
      await tick(1);
      expect(uploads).toHaveLength(2);

      uploads[1]?.reject(axiosNetworkError());
      await tick(1999);
      expect(uploads).toHaveLength(2);
      await tick(1);
      expect(uploads).toHaveLength(3);

      uploads[2]?.reject(axiosNetworkError());
      await tick(3999);
      expect(uploads).toHaveLength(3);
      await tick(1);
      expect(uploads).toHaveLength(4);

      expect(uploads.map((upload) => upload.input.uploadId)).toEqual(
        Array(4).fill(created?.uploadId),
      );
    });

    it('la espera no pasa de 30 s y no tiene límite de intentos', async () => {
      const { runner, uploads } = setup();
      runner.addFiles('fiesta', [image('a.jpg')]);
      await tick();
      for (let attempt = 0; attempt < 12; attempt += 1) {
        uploads.at(-1)?.reject(axiosNetworkError());
        await tick(30_000);
      }
      expect(uploads).toHaveLength(13);
    });

    it.each([500, 503, 408])('un %i también se reintenta solo', async (status) => {
      const { runner, uploads, items } = setup();
      runner.addFiles('fiesta', [image('a.jpg')]);
      await tick();
      uploads[0]?.reject(axiosResponseError(status, apiErrorBody(status, 'Error', 'Falló.')));
      await tick();
      expect(items()[0]?.status).toBe('reintentando');
      await tick(1000);
      expect(uploads).toHaveLength(2);
    });

    it('un 429 respeta Retry-After (en segundos) en vez de la espera creciente', async () => {
      const { runner, uploads, items } = setup();
      runner.addFiles('fiesta', [image('a.jpg')]);
      await tick();
      uploads[0]?.reject(
        axiosResponseError(429, apiErrorBody(429, 'Demasiadas fotos', 'Esperá.'), {
          'retry-after': '20',
        }),
      );
      await tick();
      expect(items()[0]?.status).toBe('reintentando');
      await tick(19_999);
      expect(uploads).toHaveLength(1);
      await tick(1);
      expect(uploads).toHaveLength(2);
    });

    it('el evento `online` reintenta de inmediato', async () => {
      const { runner, uploads } = setup();
      runner.start();
      runner.addFiles('fiesta', [image('a.jpg')]);
      await tick();
      uploads[0]?.reject(axiosNetworkError());
      await tick();
      expect(uploads).toHaveLength(1);
      window.dispatchEvent(new Event('online'));
      await tick();
      expect(uploads).toHaveLength(2);
      runner.dispose();
    });

    it('mientras reintenta, la foto de atrás espera (sigue de a una)', async () => {
      const { runner, uploads, items } = setup();
      runner.addFiles('fiesta', [image('a.jpg'), image('b.jpg')]);
      await tick();
      uploads[0]?.reject(axiosNetworkError());
      await tick(500);
      expect(items().map((item) => item.status)).toEqual(['reintentando', 'preparando']);
      expect(uploads).toHaveLength(1);
    });

    it('un 503 que se recupera termina compartida', async () => {
      const { runner, uploads, items } = setup();
      runner.addFiles('fiesta', [image('a.jpg')]);
      await tick();
      uploads[0]?.reject(axiosResponseError(503, apiErrorBody(503, 'No disponible', 'Falló.')));
      await tick(1000);
      uploads[1]?.resolve(foto('f1'));
      await tick();
      expect(items()[0]?.status).toBe('compartida');
    });
  });

  describe('errores definitivos', () => {
    it.each([
      [
        403,
        'No estás en la lista',
        'Tu identidad no está en la lista de este evento. Hablá con el organizador.',
      ],
      [404, 'Evento no disponible', 'Este evento ya no está disponible.'],
      [413, 'Foto muy pesada', 'La foto supera los 15 MB.'],
      [415, 'Formato no soportado', 'Solo se pueden subir fotos JPEG, PNG o WebP.'],
    ])(
      'un %i deja la foto en error con el mensaje de la API, sin reintentar',
      async (status, title, message) => {
        const { runner, uploads, items } = setup();
        runner.addFiles('fiesta', [image('a.jpg')]);
        await tick();
        uploads[0]?.reject(axiosResponseError(status, apiErrorBody(status, title, message)));
        await tick(60_000);
        expect(items()[0]).toMatchObject({ status: 'error', errorMessage: message });
        expect(uploads).toHaveLength(1);
      },
    );

    it('un 400 muestra el motivo del campo', async () => {
      const { runner, uploads, items } = setup();
      runner.addFiles('fiesta', [image('a.jpg')]);
      await tick();
      uploads[0]?.reject(
        axiosResponseError(
          400,
          apiErrorBody(400, 'Datos inválidos', 'Revisa los campos marcados.', [
            { path: 'foto', message: 'Elegí una foto para subir.' },
          ]),
        ),
      );
      await tick();
      expect(items()[0]?.errorMessage).toBe('Elegí una foto para subir.');
    });

    it('"Reintentar" vuelve a la cola con el mismo uploadId', async () => {
      const { runner, uploads, items } = setup();
      const [created] = runner.addFiles('fiesta', [image('a.jpg')]);
      await tick();
      uploads[0]?.reject(
        axiosResponseError(413, apiErrorBody(413, 'Foto muy pesada', 'La foto supera los 15 MB.')),
      );
      await tick();
      runner.retry(created?.localId ?? '');
      await tick();
      expect(uploads).toHaveLength(2);
      expect(uploads[1]?.input.uploadId).toBe(created?.uploadId);
      expect(items()[0]?.status).toBe('subiendo');
    });

    it('tras un 409 "Reintentar" genera un uploadId NUEVO', async () => {
      const { runner, uploads } = setup();
      const [created] = runner.addFiles('fiesta', [image('a.jpg')]);
      await tick();
      uploads[0]?.reject(
        axiosResponseError(
          409,
          apiErrorBody(409, 'ID de subida repetido', 'Generá un ID nuevo para esta foto.'),
        ),
      );
      await tick();
      runner.retry(created?.localId ?? '');
      await tick();
      expect(uploads[1]?.input.uploadId).not.toBe(created?.uploadId);
      // Y ese nuevo se reutiliza en los reintentos siguientes.
      uploads[1]?.reject(axiosNetworkError());
      await tick(1000);
      expect(uploads[2]?.input.uploadId).toBe(uploads[1]?.input.uploadId);
    });

    it('una foto que no se pudo leer vuelve a prepararse al reintentar', async () => {
      const prepare = vi
        .fn<UploadRunnerDeps['prepare']>()
        .mockRejectedValueOnce(new UnreadableImageError())
        .mockImplementation((file) =>
          Promise.resolve({ blob: file, preview: null, width: 1, height: 1, asIs: true }),
        );
      const { runner, uploads, items } = setup({ prepare });
      const [created] = runner.addFiles('fiesta', [image('a.jpg')]);
      await tick();
      expect(items()[0]?.status).toBe('error');
      runner.retry(created?.localId ?? '');
      await tick();
      expect(prepare).toHaveBeenCalledTimes(2);
      expect(uploads).toHaveLength(1);
    });

    it('un 401 vacía la cola (el registro ya se borró)', async () => {
      const { runner, uploads, items } = setup();
      runner.addFiles('fiesta', [image('a.jpg'), image('b.jpg')]);
      await tick();
      uploads[0]?.reject(
        axiosResponseError(
          401,
          apiErrorBody(401, 'Registro no encontrado', 'Registrate para continuar.'),
        ),
      );
      await tick();
      expect(items()).toHaveLength(0);
      expect(uploads).toHaveLength(1);
    });
  });

  describe('quitar y cancelar', () => {
    it('quitar una foto que espera su turno la saca de la cola', async () => {
      const { runner, uploads, items, deps } = setup();
      const created = runner.addFiles('fiesta', [image('a.jpg'), image('b.jpg')]);
      await tick();
      runner.remove(created[1]?.localId ?? '');
      expect(items().map((item) => item.fileName)).toEqual(['a.jpg']);
      // Solo las dos vistas previas del archivo que soltó submit: la quitada no tenía otra.
      expect(deps.revokeObjectURL).toHaveBeenCalledTimes(2);
      uploads[0]?.resolve(foto('f1'));
      await tick();
      expect(uploads).toHaveLength(1);
    });

    it('quitar la que está subiendo cancela el request con AbortSignal y sigue con la siguiente', async () => {
      const { runner, uploads, items } = setup();
      const created = runner.addFiles('fiesta', [image('a.jpg'), image('b.jpg')]);
      await tick();
      const signal = uploads[0]?.input.signal;
      expect(signal?.aborted).toBe(false);
      runner.remove(created[0]?.localId ?? '');
      expect(signal?.aborted).toBe(true);
      uploads[0]?.reject(axiosCanceledError());
      await tick();
      expect(items().map((item) => item.fileName)).toEqual(['b.jpg']);
      expect(uploads).toHaveLength(2);
      expect(items()[0]?.status).toBe('subiendo');
    });

    it('quitar la que espera un reintento corta la espera', async () => {
      const { runner, uploads, items } = setup();
      const [created] = runner.addFiles('fiesta', [image('a.jpg')]);
      await tick();
      uploads[0]?.reject(axiosNetworkError());
      await tick();
      runner.remove(created?.localId ?? '');
      await tick(60_000);
      expect(items()).toHaveLength(0);
      expect(uploads).toHaveLength(1);
    });

    it('"Subir otras fotos" saca solo las compartidas', async () => {
      const { runner, uploads, items } = setup();
      runner.addFiles('fiesta', [image('a.jpg'), image('b.jpg')]);
      await tick();
      uploads[0]?.resolve(foto('f1'));
      await tick();
      uploads[1]?.reject(
        axiosResponseError(415, apiErrorBody(415, 'Formato no soportado', 'Solo fotos.')),
      );
      await tick();
      runner.clearShared('fiesta');
      expect(items().map((item) => item.status)).toEqual(['error']);
    });
  });

  describe('descripción', () => {
    it('si se escribe antes de que salga el request, va en el request', async () => {
      const { runner, uploads, items, deps } = setup();
      const [created] = runner.addFiles('fiesta', [image('a.jpg')]);
      runner.setDescription(created?.localId ?? '', '  El brindis  ');
      await tick();
      expect(uploads[0]?.input.descripcion).toBe('El brindis');
      uploads[0]?.resolve(foto('f1', 'El brindis'));
      await tick();
      expect(deps.updateDescription).not.toHaveBeenCalled();
      expect(items()[0]?.savedDescripcion).toBe('El brindis');
    });

    it('sin descripción el request no la manda', async () => {
      const { runner, uploads } = setup();
      runner.addFiles('fiesta', [image('a.jpg')]);
      await tick();
      expect(uploads[0]?.input.descripcion).toBeUndefined();
    });

    it('si se escribe mientras sube, se guarda con el PATCH al terminar', async () => {
      const { runner, uploads, items, deps } = setup();
      const [created] = runner.addFiles('fiesta', [image('a.jpg')]);
      await tick();
      runner.setDescription(created?.localId ?? '', 'Después');
      uploads[0]?.resolve(foto('f1'));
      await tick();
      expect(deps.updateDescription).toHaveBeenCalledWith('fiesta', 'f1', {
        descripcion: 'Después',
      });
      expect(items()[0]?.savedDescripcion).toBe('Después');
    });

    it('si se escribe después de subir, syncDescription manda el PATCH (y vaciarla manda null)', async () => {
      const { runner, uploads, items, deps } = setup();
      const [created] = runner.addFiles('fiesta', [image('a.jpg')]);
      await tick();
      uploads[0]?.resolve(foto('f1'));
      await tick();
      runner.setDescription(created?.localId ?? '', 'Nueva');
      await runner.syncDescription(created?.localId ?? '');
      expect(deps.updateDescription).toHaveBeenLastCalledWith('fiesta', 'f1', {
        descripcion: 'Nueva',
      });

      runner.setDescription(created?.localId ?? '', '   ');
      await runner.syncDescription(created?.localId ?? '');
      expect(deps.updateDescription).toHaveBeenLastCalledWith('fiesta', 'f1', {
        descripcion: null,
      });
      expect(items()[0]?.descriptionError).toBeNull();
    });

    it('sin cambios no manda el PATCH, y antes de subir tampoco', async () => {
      const { runner, uploads, deps } = setup();
      const [created] = runner.addFiles('fiesta', [image('a.jpg')]);
      await runner.syncDescription(created?.localId ?? '');
      await tick();
      uploads[0]?.resolve(foto('f1'));
      await tick();
      await runner.syncDescription(created?.localId ?? '');
      expect(deps.updateDescription).not.toHaveBeenCalled();
    });

    it('un error del PATCH se muestra en la fila y no pierde lo escrito', async () => {
      const { runner, uploads, items } = setup({
        updateDescription: () =>
          Promise.reject(
            axiosResponseError(
              403,
              apiErrorBody(
                403,
                'No es tu foto',
                'Solo quien subió la foto puede cambiar la descripción.',
              ),
            ),
          ),
      });
      const [created] = runner.addFiles('fiesta', [image('a.jpg')]);
      await tick();
      uploads[0]?.resolve(foto('f1'));
      await tick();
      runner.setDescription(created?.localId ?? '', 'Mi texto');
      await runner.syncDescription(created?.localId ?? '');
      expect(items()[0]).toMatchObject({
        descripcion: 'Mi texto',
        descriptionError: 'Solo quien subió la foto puede cambiar la descripción.',
        descriptionSaving: false,
      });
    });
  });

  describe('avisos del navegador', () => {
    it('beforeunload avisa solo con subidas pendientes', async () => {
      const { runner, uploads } = setup();
      runner.start();
      const idle = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(idle);
      expect(idle.defaultPrevented).toBe(false);

      runner.addFiles('fiesta', [image('a.jpg')]);
      await tick();
      const busy = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(busy);
      expect(busy.defaultPrevented).toBe(true);

      uploads[0]?.resolve(foto('f1'));
      await tick();
      const done = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(done);
      expect(done.defaultPrevented).toBe(false);
      runner.dispose();
    });

    it('un error definitivo ya no cuenta como pendiente', async () => {
      const { runner, uploads } = setup();
      runner.start();
      runner.addFiles('fiesta', [image('a.jpg')]);
      await tick();
      uploads[0]?.reject(axiosResponseError(415, apiErrorBody(415, 'Formato', 'Solo fotos.')));
      await tick();
      const event = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(false);
      runner.dispose();
    });
  });
});
