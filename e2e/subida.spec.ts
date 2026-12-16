import { expect, test, type Page, type Response } from '@playwright/test';

import {
  addParticipantByApi,
  createEventByApi,
  deleteEventWithParticipants,
  deletePhotosByApi,
  type TestEvent,
} from './helpers/cleanup';
import { png, randomIdentidad, randomWord } from './helpers/random-data';

/**
 * Subida de fotos en `/evento/<slug>/subir` contra la API real (backend en localhost:3000, ver
 * README), en el teléfono (390 px). Cada prueba crea su evento por la API del Admin, agrega a una
 * persona con una identidad nueva y, al terminar, aunque falle, borra primero las fotos que se
 * subieron (una foto impide quitar a su autora de la lista y borrar el evento), después la lista y
 * el evento. Las personas no tienen endpoint de borrado: las identidades aleatorias quedan en la base.
 *
 * Las credenciales del Admin salen de E2E_ADMIN_USERNAME y E2E_ADMIN_PASSWORD (no van en el código).
 * Corre solo en móvil: es el flujo del invitado y cada corrida suma registros (el backend da 429
 * con más de 20 por minuto por IP).
 */
test.skip(({ isMobile }) => !isMobile, 'La subida se prueba en el teléfono (390 px).');

// --- Pasos comunes -------------------------------------------------------------------------------

interface PhotoRecord {
  id: string;
  descripcion: string | null;
}

/** Anota las fotos que devuelven el `POST` (201/200) y el `PATCH` del álbum, para limpiarlas y revisarlas. */
function trackPhotos(page: Page): PhotoRecord[] {
  const records: PhotoRecord[] = [];
  page.on('response', (response: Response) => {
    const request = response.request();
    const isAlbumPhoto = /\/api\/album\/[^/]+\/fotos/.test(response.url());
    if (!isAlbumPhoto || !['POST', 'PATCH'].includes(request.method()) || !response.ok()) return;
    void response
      .json()
      .then((body: { data: { foto: PhotoRecord } }) => {
        records.push({ id: body.data.foto.id, descripcion: body.data.foto.descripcion });
      })
      .catch(() => undefined);
  });
  return records;
}

/** El registro pide solo la identidad (la persona ya está cargada por el Admin). */
async function register(page: Page, identidad: string): Promise<void> {
  await page.getByLabel('Número de identidad', { exact: true }).fill(identidad);
  await page.getByRole('button', { name: 'Registrarse' }).click();
}

/** Entra por el QR, se registra y abre "Subir fotos" desde el álbum. */
async function openUploadScreen(page: Page, evento: TestEvent, identidad: string): Promise<void> {
  await page.goto(`/evento/${evento.slug}`);
  await register(page, identidad);
  await expect(page).toHaveURL(new RegExp(`/evento/${evento.slug}/album$`));
  await page.getByRole('link', { name: 'Subir fotos' }).click();
  await expect(page).toHaveURL(new RegExp(`/evento/${evento.slug}/subir$`));
  await expect(page.getByRole('heading', { level: 1, name: 'Subir fotos' })).toBeVisible();
}

async function cleanUp(evento: TestEvent, records: PhotoRecord[]): Promise<void> {
  await deletePhotosByApi([...new Set(records.map((record) => record.id))]);
  await deleteEventWithParticipants(evento.id);
}

test('subir dos fotos, una con descripción: Compartida, toast y miniatura JPEG', async ({
  page,
}, testInfo) => {
  const identidad = randomIdentidad();
  const name = `Ana ${randomWord()}`;
  const evento = await createEventByApi(`Evento subida ${randomWord()}`, '2031-05-10');
  const records = trackPhotos(page);
  try {
    await addParticipantByApi(evento.id, name, identidad);
    await openUploadScreen(page, evento, identidad);
    await expect(page.getByTestId('upload-count')).toHaveText(/^0 fotos/);

    const firstUpload = page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        /\/api\/album\/[^/]+\/fotos$/.test(response.url()),
    );
    await page
      .getByLabel('Elegir de la galería')
      .setInputFiles([png('rojo.png', [200, 40, 40]), png('azul.png', [30, 60, 200])]);
    await expect(page.getByTestId('upload-count')).toHaveText(/^2 fotos/);
    await page.getByLabel(/Descripción \(opcional\) de rojo\.png/).fill('El brindis');
    // Elegir no sube: recién al tocar "Subir 2 fotos" salen.
    await page.getByRole('button', { name: 'Subir 2 fotos' }).click();

    // Las dos terminan, con el aviso y sin bloquear la pantalla.
    await expect(page.getByText('Compartida', { exact: true })).toHaveCount(2);
    await expect(page.getByText('2 fotos compartidas')).toBeVisible();
    // Captura para revisar el diseño a ojo (no se compara): queda en `test-results/`.
    await page.screenshot({ path: testInfo.outputPath('subir-movil.png') });

    // La primera subida devolvió la foto: su miniatura es un JPEG.
    const upload = await firstUpload;
    expect([200, 201]).toContain(upload.status());
    const body = (await upload.json()) as {
      data: { foto: { id: string; urls: { miniatura: string } } };
    };
    const miniatura = await page.request.get(body.data.foto.urls.miniatura);
    expect(miniatura.status()).toBe(200);
    expect(miniatura.headers()['content-type']).toContain('image/jpeg');

    // La descripción llegó al servidor (en el POST o, si se escribió después, en el PATCH).
    await expect
      .poll(() => records.some((record) => record.descripcion === 'El brindis'))
      .toBe(true);

    // "Subir otras fotos" limpia el lote; "Listo, volver al álbum" vuelve.
    await page.getByRole('button', { name: 'Subir otras fotos' }).click();
    await expect(page.getByTestId('upload-count')).toHaveText(/^0 fotos/);
    await page.getByRole('link', { name: 'Listo, volver al álbum' }).click();
    await expect(page).toHaveURL(new RegExp(`/evento/${evento.slug}/album$`));
  } finally {
    await cleanUp(evento, records);
  }
});

test('sin señal a mitad de la subida: reintenta sola con el mismo ID y no duplica la foto', async ({
  page,
  context,
}) => {
  const identidad = randomIdentidad();
  const name = `Beto ${randomWord()}`;
  const evento = await createEventByApi(`Evento subida ${randomWord()}`, '2031-05-11');
  const records = trackPhotos(page);
  const attempts: Array<{ uploadId: string; status: number | null; fotoId: string | null }> = [];
  try {
    await addParticipantByApi(evento.id, name, identidad);
    await openUploadScreen(page, evento, identidad);

    // El primer intento llega al servidor (la foto se guarda) pero la red se corta antes de que
    // la respuesta vuelva: el teléfono no sabe si se subió. El segundo pasa normal.
    let first = true;
    await page.route(/\/api\/album\/[^/]+\/fotos$/, async (route) => {
      const uploadId = /name="uploadId"\r\n\r\n([0-9a-f-]{36})/.exec(
        route.request().postData() ?? '',
      )?.[1];
      if (first) {
        first = false;
        const real = await route.fetch();
        const saved = (await real.json()) as { data: { foto: { id: string } } };
        attempts.push({
          uploadId: uploadId ?? '',
          status: real.status(),
          fotoId: saved.data.foto.id,
        });
        records.push({ id: saved.data.foto.id, descripcion: null });
        await context.setOffline(true);
        await route.abort('connectionreset');
        return;
      }
      const real = await route.fetch();
      const saved = (await real.json()) as { data: { foto: { id: string } } };
      attempts.push({
        uploadId: uploadId ?? '',
        status: real.status(),
        fotoId: saved.data.foto.id,
      });
      await route.fulfill({ response: real });
    });

    await page.getByLabel('Elegir de la galería').setInputFiles(png('verde.png', [30, 160, 60]));
    await page.getByRole('button', { name: 'Subir 1 foto' }).click();
    await expect(page.getByText('Sin señal · se reintentará sola')).toBeVisible();

    // Vuelve la señal: el evento `online` reintenta de inmediato.
    await context.setOffline(false);
    await expect(page.getByText('Compartida', { exact: true })).toBeVisible();

    expect(attempts).toHaveLength(2);
    expect(attempts[0]?.uploadId).toMatch(/^[0-9a-f-]{36}$/);
    expect(attempts[1]?.uploadId).toBe(attempts[0]?.uploadId);
    expect(attempts[0]?.status).toBe(201);
    // El reintento con el mismo `uploadId` da `200` y la MISMA foto: no se duplicó.
    expect(attempts[1]?.status).toBe(200);
    expect(attempts[1]?.fotoId).toBe(attempts[0]?.fotoId);
  } finally {
    await context.setOffline(false);
    await cleanUp(evento, records);
  }
});
