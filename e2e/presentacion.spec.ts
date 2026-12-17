import { randomUUID } from 'node:crypto';

import {
  expect,
  request,
  test,
  type APIRequestContext,
  type Browser,
  type BrowserContext,
  type Page,
} from '@playwright/test';

import {
  addParticipantByApi,
  createEventByApi,
  deleteEventWithParticipants,
  deletePhotosByApi,
  type TestEvent,
} from './helpers/cleanup';
import { png, randomIdentidad, randomWord } from './helpers/random-data';

/**
 * La presentación contra la API real: el Admin la abre desde el menú ⋮ de Eventos (pestaña nueva),
 * pausa, pasa con las flechas, ve una foto nueva que sube un teléfono y una foto oculta que
 * desaparece sin recargar; el participante la abre desde el álbum. Crea su evento y su persona por
 * la API, sube las fotos por la API y limpia todo en un `finally`. Un solo login del Admin por la
 * interfaz. Credenciales: E2E_ADMIN_USERNAME y E2E_ADMIN_PASSWORD.
 */
test.skip(
  ({ isMobile }) => isMobile,
  'La presentación se prueba en escritorio; el teléfono se crea adentro.',
);

const BASE_URL = 'http://localhost:5173';
const STORAGE_KEY = 'album-participante';
const username = process.env.E2E_ADMIN_USERNAME ?? '';
const password = process.env.E2E_ADMIN_PASSWORD ?? '';

interface Phone {
  token: string;
  participante: { id: string; name: string; identidad: string };
}

async function newPhone(evento: TestEvent): Promise<Phone> {
  const identidad = randomIdentidad();
  const name = `Ana ${randomWord()}`;
  await addParticipantByApi(evento.id, name, identidad);
  const api = await request.newContext({ baseURL: BASE_URL });
  try {
    const response = await api.post('/api/participantes/registro', { data: { name, identidad } });
    if (!response.ok()) throw new Error(`No se pudo registrar a la persona: ${response.status()}`);
    return ((await response.json()) as { data: Phone }).data;
  } finally {
    await api.dispose();
  }
}

async function openPhone(
  browser: Browser,
  phone: Phone,
): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({
    baseURL: BASE_URL,
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    locale: 'es-AR',
  });
  await context.addInitScript(
    ([key, value]) => window.localStorage.setItem(key as string, value as string),
    [
      STORAGE_KEY,
      JSON.stringify({
        state: { token: phone.token, participante: phone.participante },
        version: 0,
      }),
    ],
  );
  return { context, page: await context.newPage() };
}

async function uploadByApi(
  api: APIRequestContext,
  phone: Phone,
  slug: string,
  index: number,
): Promise<string> {
  const response = await api.post(`/api/album/${slug}/fotos`, {
    headers: { 'X-Device-Token': phone.token },
    multipart: {
      uploadId: randomUUID(),
      foto: png(`foto-${index}.png`, [(index * 60) % 256, 90, 160], [96 + index * 8, 64]),
      descripcion: `Foto ${index} ${randomWord()}`,
    },
  });
  if (!response.ok()) throw new Error(`La subida ${index} falló: ${response.status()}`);
  return ((await response.json()) as { data: { foto: { id: string } } }).data.foto.id;
}

async function hideByApi(photoId: string): Promise<void> {
  const admin = await request.newContext({ baseURL: BASE_URL });
  try {
    const login = await admin.post('/api/auth/login', { data: { username, password } });
    if (!login.ok()) throw new Error(`El login del Admin falló: ${login.status()}`);
    const response = await admin.put(`/api/fotos/${photoId}/visibilidad`, {
      data: { oculta: true },
    });
    if (!response.ok()) throw new Error(`No se pudo ocultar la foto: ${response.status()}`);
  } finally {
    await admin.dispose();
  }
}

const slide = (page: Page) => page.getByTestId('slide');
const live = (page: Page) => page.getByTestId('presentation-live');

test('el Admin proyecta desde el menú, pasa con las flechas, ve las nuevas y las ocultas se van; el participante la abre desde el álbum', async ({
  browser,
  page,
}) => {
  test.slow();
  expect(username && password, 'Faltan E2E_ADMIN_USERNAME y E2E_ADMIN_PASSWORD').toBeTruthy();
  const evento = await createEventByApi(`Evento presentacion ${randomWord()}`, '2031-08-01');
  const photoIds: string[] = [];
  const contexts: BrowserContext[] = [];
  const api = await request.newContext({ baseURL: BASE_URL });
  try {
    const phone = await newPhone(evento);
    for (let index = 0; index < 2; index += 1)
      photoIds.push(await uploadByApi(api, phone, evento.slug, index));
    const [first, second] = photoIds as [string, string];

    // El Admin entra (un solo login) a Eventos y abre la presentación desde el menú ⋮.
    await page.goto('/admin/eventos');
    await expect(page).toHaveURL(/\/admin\/login/);
    await page.getByLabel('Usuario', { exact: true }).fill(username);
    await page.getByLabel('Contraseña', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Iniciar sesión' }).click();
    await page.getByRole('button', { name: `Más acciones de ${evento.name}` }).click();
    const popupPromise = page.context().waitForEvent('page');
    await page.getByRole('menuitem', { name: 'Presentación' }).click();
    const popup = await popupPromise;
    contexts.push(popup.context());

    // Pantalla completa: sin sidebar. Ve la primera foto (la más vieja) y "En vivo".
    await expect(popup).toHaveURL(new RegExp(`/admin/presentacion/${evento.id}`));
    await expect(slide(popup)).toHaveAttribute('data-foto-id', first);
    await expect(live(popup)).toHaveAttribute('data-status', 'en-vivo');
    await expect(popup.getByTestId('presentation')).toHaveAttribute('data-count', '2');
    await expect
      .poll(() => slide(popup).evaluate((img) => (img as HTMLImageElement).naturalWidth))
      .toBeGreaterThan(0);

    // Pausa y pasa con →: ve la segunda.
    await popup.keyboard.press('Space');
    await expect(popup.getByText('En pausa')).toBeVisible();
    await popup.keyboard.press('ArrowRight');
    await expect(slide(popup)).toHaveAttribute('data-foto-id', second);

    // Un teléfono sube una foto nueva: con → la presentación la muestra a continuación.
    const fresh = await uploadByApi(api, phone, evento.slug, 2);
    photoIds.push(fresh);
    await expect(popup.getByTestId('presentation')).toHaveAttribute('data-count', '3');
    await popup.keyboard.press('ArrowRight');
    await expect(slide(popup)).toHaveAttribute('data-foto-id', fresh);

    // El Admin la oculta por API: se estaba mostrando, desaparece sin recargar.
    await hideByApi(fresh);
    await expect(popup.getByTestId('presentation')).toHaveAttribute('data-count', '2');
    await expect(slide(popup)).not.toHaveAttribute('data-foto-id', fresh);

    // El participante la abre desde el álbum y ve las fotos.
    const mobile = await openPhone(browser, phone);
    contexts.push(mobile.context);
    await mobile.page.goto(`/evento/${evento.slug}/album`);
    await mobile.page.getByRole('link', { name: /Presentación/ }).click();
    await expect(mobile.page).toHaveURL(new RegExp(`/evento/${evento.slug}/presentacion`));
    await expect(slide(mobile.page)).toHaveAttribute('data-foto-id', first);
    await expect(mobile.page.getByTestId('presentation')).toHaveAttribute('data-count', '2');
    await expect(live(mobile.page)).toHaveAttribute('data-status', 'en-vivo');
    // Sin la cabecera del evento.
    await expect(mobile.page.getByRole('banner')).toHaveCount(0);
  } finally {
    for (const context of contexts) await context.close().catch(() => undefined);
    await api.dispose();
    await deletePhotosByApi([...new Set(photoIds)]);
    await deleteEventWithParticipants(evento.id);
  }
});
