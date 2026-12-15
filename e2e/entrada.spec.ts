import { expect, test, type Page } from '@playwright/test';

import {
  addParticipantByApi,
  createEventByApi,
  deleteEventWithParticipants,
  getAttendanceByApi,
  type TestEvent,
} from './helpers/cleanup';

/**
 * Entrada al evento por QR (`/evento/<slug>`) contra la API real (backend en localhost:3000, ver
 * README), en el teléfono (390 px). Cada prueba crea su evento por la API del Admin (con un nombre
 * aleatorio), agrega a una persona con una identidad nueva y, al terminar, aunque falle, quita a los
 * participantes de la lista y borra el evento. Las personas no tienen endpoint de borrado: las
 * identidades aleatorias quedan en la base de desarrollo.
 *
 * Las credenciales del Admin salen de E2E_ADMIN_USERNAME y E2E_ADMIN_PASSWORD (no van en el código).
 * Corre solo en móvil: es el flujo del invitado y cada corrida suma registros (el backend da 429 con
 * más de 20 por minuto por IP).
 */
test.skip(({ isMobile }) => !isMobile, 'El flujo del invitado se prueba en el teléfono (390 px).');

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

function withDashes(digits: string): string {
  return `${digits.slice(0, 4)}-${digits.slice(4, 8)}-${digits.slice(8)}`;
}

/** El registro pide solo la identidad (la persona ya está cargada por el Admin). */
async function register(page: Page, identidad: string): Promise<void> {
  await page.getByLabel('Número de identidad', { exact: true }).fill(identidad);
  await page.getByRole('button', { name: 'Registrarse' }).click();
}

test('QR: sin registro, el formulario; al registrarse entra al álbum con su boleto, lo abre y lo ve en el listado', async ({
  page,
}) => {
  const identidad = randomIdentidad();
  const name = `Ana ${randomWord()}`;
  const evento: TestEvent = await createEventByApi(`Evento entrada ${randomWord()}`, '2031-04-12');
  try {
    await addParticipantByApi(evento.id, name, identidad);

    // El QR: sin registro en el teléfono, va al formulario y vuelve al evento.
    await page.goto(`/evento/${evento.slug}`);
    await expect(page).toHaveURL(new RegExp(`/\\?redirect=%2Fevento%2F${evento.slug}$`));
    await expect(page.getByRole('heading', { level: 1, name: 'Registro' })).toBeVisible();
    await register(page, identidad);

    // Entra al álbum del evento (la redirección reemplaza la entrada del historial) con el chip.
    await expect(page).toHaveURL(new RegExp(`/evento/${evento.slug}/album$`));
    await expect(page.getByRole('link', { name: 'Boleto #001' })).toBeVisible();
    // El nombre está en la cabecera y en el título del álbum: se mira el de la cabecera.
    await expect(page.getByRole('banner').getByText(evento.name)).toBeVisible();
    await expect(page.getByText('Todavía no hay fotos. ¡Subí la primera!')).toBeVisible();

    // El chip lleva al boleto en grande.
    await page.getByRole('link', { name: 'Boleto #001' }).click();
    await expect(page).toHaveURL(new RegExp(`/evento/${evento.slug}/boleto$`));
    await expect(page.getByRole('heading', { level: 1, name: 'Tu boleto' })).toBeVisible();
    await expect(page.getByRole('main').getByText('#001', { exact: true })).toBeVisible();
    await expect(page.getByText(name)).toBeVisible();
    await expect(page.getByText('Es tu número en los sorteos del evento.')).toBeVisible();

    // Volver a `/`: el evento aparece en el listado con su boleto.
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1, name: 'Álbumes' })).toBeVisible();
    const row = page.getByRole('link', { name: new RegExp(evento.name) });
    await expect(row).toBeVisible();
    await expect(row).toContainText('#001');

    // Recargar el evento con el teléfono registrado entra directo (sin formulario).
    await row.click();
    await expect(page).toHaveURL(new RegExp(`/evento/${evento.slug}/album$`));
    await expect(page.getByRole('link', { name: 'Boleto #001' })).toBeVisible();

    // Entrar no marca presente: sigue como invitada.
    expect(await getAttendanceByApi(evento.id, withDashes(identidad))).toBe('invitado');
  } finally {
    await deleteEventWithParticipants(evento.id);
  }
});

test('QR: quien no está en la lista ve el aviso y "Cambiar de persona" lleva al registro', async ({
  page,
}) => {
  const listedIdentidad = randomIdentidad();
  const listedName = `Beto ${randomWord()}`;
  const strangerIdentidad = randomIdentidad();
  const strangerName = `Carla ${randomWord()}`;
  const evento: TestEvent = await createEventByApi(`Evento entrada ${randomWord()}`, '2031-04-13');
  // Quien "no está en la lista" existe en el sistema (otro evento) pero no en este.
  const otro: TestEvent = await createEventByApi(`Evento otro ${randomWord()}`, '2031-04-14');
  try {
    await addParticipantByApi(evento.id, listedName, listedIdentidad);
    await addParticipantByApi(otro.id, strangerName, strangerIdentidad);

    await page.goto(`/evento/${evento.slug}`);
    await register(page, strangerIdentidad);

    await expect(
      page.getByRole('heading', { level: 1, name: 'No estás en la lista' }),
    ).toBeVisible();
    await expect(page.getByText(`Te registraste como ${strangerName}.`)).toBeVisible();
    await expect(page.getByRole('link', { name: /^Boleto/ })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Ver mis álbumes' })).toBeVisible();

    // Entrar (ni intentarlo) la suma a la lista ni marca presente a nadie.
    expect(await getAttendanceByApi(evento.id, withDashes(strangerIdentidad))).toBeNull();
    expect(await getAttendanceByApi(evento.id, withDashes(listedIdentidad))).toBe('invitado');

    // "Cambiar de persona" lleva al registro y, con otra identidad (la de la lista), vuelve al evento.
    await page.getByRole('button', { name: '¿No sos vos? Cambiar de persona' }).click();
    await expect(page).toHaveURL(new RegExp(`/\\?redirect=%2Fevento%2F${evento.slug}$`));
    await expect(page.getByRole('heading', { level: 1, name: 'Registro' })).toBeVisible();
    await register(page, listedIdentidad);
    await expect(page).toHaveURL(new RegExp(`/evento/${evento.slug}/album$`));
    await expect(page.getByRole('link', { name: 'Boleto #001' })).toBeVisible();
    expect(await getAttendanceByApi(evento.id, withDashes(listedIdentidad))).toBe('invitado');
  } finally {
    await deleteEventWithParticipants(evento.id);
    await deleteEventWithParticipants(otro.id);
  }
});
