import { expect, test, type Page, type TestInfo } from '@playwright/test';

import {
  addParticipantByApi,
  createEventByApi,
  deleteEventWithParticipants,
} from './helpers/cleanup';

/**
 * Registro del invitado en `/` contra la API real (backend en localhost:3000, ver README).
 * Cada prueba usa una identidad aleatoria válida (una persona nueva por corrida). Las personas ya no
 * tienen un endpoint para borrarlas: las de prueba (aleatorias) quedan en la base de desarrollo.
 *
 * Cada corrida (dos proyectos) hace varios registros: el backend da 429 con más de 20 por minuto
 * por IP, así que no la repitas más de cuatro veces por minuto.
 */

/** 13 dígitos al azar (empieza con 9 para no chocar con las identidades de ejemplo). */
function randomIdentidad(): string {
  let digits = '9';
  for (let index = 0; index < 12; index += 1) digits += Math.floor(Math.random() * 10);
  return digits;
}

/** Palabra de 8 letras al azar (los nombres de persona no llevan números). */
function randomWord(): string {
  const letters = 'abcdefghijklmnopqrstuvwxyz';
  let word = '';
  for (let index = 0; index < 8; index += 1) word += letters[Math.floor(Math.random() * 26)];
  return word.charAt(0).toUpperCase() + word.slice(1);
}

/** El registro pide solo la identidad: la persona tiene que estar cargada por el Admin (nombre incluido). */
async function register(page: Page, identidad: string): Promise<void> {
  await page.getByLabel('Número de identidad', { exact: true }).fill(identidad);
  await page.getByRole('button', { name: 'Registrarse' }).click();
}

/** Captura para revisar el diseño a ojo (no se compara): queda en `test-results/`. */
async function captureDesign(page: Page, testInfo: TestInfo, name: string): Promise<void> {
  await page.screenshot({ path: testInfo.outputPath(`${name}-${testInfo.project.name}.png`) });
}

test('diseño de la pantalla de registro (captura en móvil y escritorio)', async ({
  page,
}, testInfo) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Registro' })).toBeVisible();
  await expect(page.getByRole('img', { name: 'Axis Urbana Honduras' })).toBeVisible();
  await expect(page.getByLabel('Número de identidad', { exact: true })).toBeEditable();
  await expect(page.getByLabel('Nombre completo', { exact: true })).toHaveCount(0);

  // Al terminar la animación de entrada (la más larga, ~1.6 s), la captura.
  await page.waitForTimeout(2000);

  // La pantalla entra justa: sin scroll vertical (los e2e no tienen los tipos del DOM).
  const overflow = Number(
    await page.evaluate(
      'document.documentElement.scrollHeight - document.documentElement.clientHeight',
    ),
  );
  expect(overflow).toBeLessThanOrEqual(0);
  await captureDesign(page, testInfo, 'registro');
});

test('registro en /: formulario, error, entrar, listado y recargar', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Registro' })).toBeVisible();
  await expect(
    page.getByText('Las fotos que compartas serán visibles para los asistentes de los eventos.'),
  ).toBeVisible();

  // Identidad inválida: el error junto al campo.
  await register(page, '---');
  await expect(page.getByText('Escribí una identidad válida.')).toBeVisible();

  // Una identidad que no existe en el sistema: el aviso del backend debajo del campo.
  await page.getByLabel('Número de identidad', { exact: true }).fill(randomIdentidad());
  await page.getByRole('button', { name: 'Registrarse' }).click();
  await expect(
    page.getByText('No encontramos tu identidad. Pedile al organizador que te agregue.'),
  ).toBeVisible();

  // Con una identidad cargada por el Admin entra con el nombre de la lista.
  const identidad = randomIdentidad();
  const first = `Ana${randomWord()}`;
  const evento = await createEventByApi(`Evento registro ${randomWord()}`, '2031-04-14');
  try {
    await addParticipantByApi(evento.id, `${first} Prueba`, identidad);
    await page.getByLabel('Número de identidad', { exact: true }).fill(identidad);
    await page.getByRole('button', { name: 'Registrarse' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Álbumes' })).toBeVisible();
    await expect(page.getByText(`Hola, ${first}`)).toBeVisible();
    await expect(page).toHaveURL(/\/$/);

    // Recargar mantiene el registro (localStorage + GET /api/participantes/me).
    await page.reload();
    await expect(page.getByRole('heading', { level: 1, name: 'Álbumes' })).toBeVisible();
    await expect(page.getByText(`Hola, ${first}`)).toBeVisible();
  } finally {
    await deleteEventWithParticipants(evento.id);
  }
});

test('una página del evento sin registro lleva a / y, al registrarse, vuelve', async ({ page }) => {
  // Un evento que no existe: al volver, la página del evento responde "ya no está disponible".
  const slug = `no-existe-${Math.random().toString(36).slice(2, 10)}`;
  await page.goto(`/evento/${slug}/album`);
  await expect(page).toHaveURL(new RegExp(`/\\?redirect=%2Fevento%2F${slug}%2Falbum$`));
  await expect(page.getByRole('heading', { level: 1, name: 'Registro' })).toBeVisible();

  const identidad = randomIdentidad();
  const evento = await createEventByApi(`Evento registro ${randomWord()}`, '2031-04-15');
  try {
    await addParticipantByApi(evento.id, `Beto ${randomWord()}`, identidad);
    await register(page, identidad);
    await expect(page).toHaveURL(new RegExp(`/evento/${slug}/album$`));
    await expect(
      page.getByRole('heading', { level: 1, name: 'Este evento ya no está disponible' }),
    ).toBeVisible();
  } finally {
    await deleteEventWithParticipants(evento.id);
  }
});
