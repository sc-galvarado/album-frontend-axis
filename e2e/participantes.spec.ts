import { expect, test, type Page } from '@playwright/test';

import {
  addParticipantByApi,
  createEventByApi,
  deleteEventWithParticipants,
  type TestEvent,
} from './helpers/cleanup';

/**
 * Participantes de un evento (Admin) contra la API real (backend en localhost:3000, ver README).
 * Las credenciales del admin de desarrollo NO van en el código: se leen de E2E_ADMIN_USERNAME y
 * E2E_ADMIN_PASSWORD (las del .env del backend). Cada prueba crea su propio evento por API (con un
 * nombre aleatorio) y, al terminar, aunque falle, quita de su lista a los participantes y lo borra.
 * Las personas no tienen endpoint de borrado: las identidades aleatorias quedan en la base.
 *
 * El backend procesa una importación a la vez: la prueba de importar corre solo en escritorio
 * (los dos proyectos corren en paralelo y chocarían en el 409 "Importación en curso").
 */
const username = process.env.E2E_ADMIN_USERNAME ?? '';
const password = process.env.E2E_ADMIN_PASSWORD ?? '';

/** 13 dígitos al azar (empieza con 9 para no chocar con las identidades de ejemplo). */
function randomIdentidad(): string {
  let digits = '9';
  for (let index = 0; index < 12; index += 1) digits += Math.floor(Math.random() * 10);
  return digits;
}

function withDashes(digits: string): string {
  return `${digits.slice(0, 4)}-${digits.slice(4, 8)}-${digits.slice(8)}`;
}

/** Palabra de 8 letras al azar (los nombres de persona no llevan números en los datos de prueba). */
function randomWord(): string {
  const letters = 'abcdefghijklmnopqrstuvwxyz';
  let word = '';
  for (let index = 0; index < 8; index += 1) word += letters[Math.floor(Math.random() * 26)];
  return word.charAt(0).toUpperCase() + word.slice(1);
}

/** Evento de prueba de esta corrida: una fecha lejana para que no sea el "próximo más cercano". */
async function newEvent(isMobile: boolean): Promise<TestEvent> {
  const day = isMobile ? '17' : '18';
  return createEventByApi(`Evento prueba ${randomWord()}`, `2031-03-${day}`);
}

async function loginAndOpen(page: Page, evento: TestEvent): Promise<void> {
  expect(
    username && password,
    'Faltan E2E_ADMIN_USERNAME y E2E_ADMIN_PASSWORD (el admin de desarrollo del .env del backend)',
  ).toBeTruthy();
  await page.goto(`/admin/participantes?evento=${evento.id}`);
  await expect(page).toHaveURL(/\/admin\/login/);
  await page.getByLabel('Usuario', { exact: true }).fill(username);
  await page.getByLabel('Contraseña', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await expect(page).toHaveURL(new RegExp(`/admin/participantes\\?evento=${evento.id}`));
  await expect(page.getByRole('heading', { level: 1, name: 'Participantes' })).toBeVisible();
  await expect(page.getByLabel('Evento', { exact: true })).toHaveValue(evento.id);
  // Los avisos (Sonner) se apilan abajo a la derecha y, en 390 px, tapan los botones de la lista
  // (sobre todo con la máquina cargada, donde tardan más en irse). Siguen visibles para las
  // aserciones, pero dejan pasar los clics.
  await page.addStyleTag({ content: '[data-sonner-toast] { pointer-events: none !important; }' });
}

async function searchFor(page: Page, text: string): Promise<void> {
  await page.getByLabel('Buscar por nombre o identidad').fill(text);
  // Un texto de solo dígitos queda entre comillas en la URL (el router la lee como JSON).
  await expect(page).toHaveURL(
    (url) => url.searchParams.get('buscar')?.replace(/^"|"$/g, '') === text,
  );
}

async function openActions(page: Page, name: string, action: string): Promise<void> {
  await page.getByRole('button', { name: `Acciones de ${name}` }).click();
  await page.getByRole('menuitem', { name: action }).click();
}

test('participantes: agregar, buscar, editar, pasar lista y quitar de la lista', async ({
  page,
  isMobile,
}) => {
  // Son ~25 pasos con búsquedas con debounce: sola tarda ~11 s, pero con los 8 workers en paralelo
  // (todo el e2e comparte el mismo Vite y el mismo backend) pasa de los 30 s por defecto.
  test.slow();
  const evento = await newEvent(isMobile);
  const identidad = randomIdentidad();
  const name = `Prueba ${randomWord()}`;
  const edited = `${name} Editado`;
  try {
    await loginAndOpen(page, evento);

    // Un evento nuevo no tiene a nadie en su lista.
    await expect(
      page.getByText('Todavía nadie en la lista. Agregá participantes o importá una lista.'),
    ).toBeVisible();

    // Alta: el modal con la máscara de la identidad; la tabla no muestra boleto.
    await page.getByRole('button', { name: 'Agregar participante' }).click();
    const modal = page.getByRole('dialog', { name: 'Agregar participante' });
    await modal.getByLabel('Nombre').fill(name);
    await modal.getByLabel('Identidad').fill(identidad);
    // Solo dígitos: el campo pone los guiones en vivo (a la API va sin ellos).
    await expect(modal.getByLabel('Identidad')).toHaveValue(withDashes(identidad));
    await modal.getByRole('button', { name: 'Agregar participante' }).click();
    await expect(page.getByText('Participante agregado').first()).toBeVisible();
    await expect(modal).toHaveCount(0);
    await expect(page.getByText(name, { exact: true })).toBeVisible();
    // La lista la muestra con guiones aunque se haya guardado sin ellos.
    await expect(page.getByText(withDashes(identidad), { exact: true })).toBeVisible();
    await expect(page.getByText('#001')).toHaveCount(0);
    await expect(page.getByLabel('Resumen de asistencia')).toContainText('0 de 1 llegaron');

    // La misma identidad otra vez: 409 "Ya está en la lista" en el campo (el message es el de la API).
    await page.getByRole('button', { name: 'Agregar participante' }).click();
    await modal.getByLabel('Nombre').fill('Otra Persona');
    await modal.getByLabel('Identidad').fill(identidad);
    await modal.getByRole('button', { name: 'Agregar participante' }).click();
    await expect(modal.getByText(`${name} ya tiene el boleto #001 en este evento.`)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(modal).toHaveCount(0);

    // Búsqueda (con debounce): por nombre y por identidad parcial.
    await searchFor(page, name);
    await expect(page.getByText(name, { exact: true })).toBeVisible();
    await searchFor(page, identidad.slice(0, 9));
    await expect(page.getByText(name, { exact: true })).toBeVisible();
    await searchFor(page, 'zzzzzz');
    await expect(page.getByText('Nadie coincide con la búsqueda.')).toBeVisible();
    await page.getByLabel('Buscar por nombre o identidad').fill('');
    await expect(page.getByText(name, { exact: true })).toBeVisible();

    // Editar.
    await openActions(page, name, 'Editar');
    const edit = page.getByRole('dialog', { name: 'Editar participante' });
    await expect(edit.getByLabel('Identidad')).toHaveValue(withDashes(identidad));
    await edit.getByLabel('Nombre').fill(edited);
    await edit.getByRole('button', { name: 'Guardar' }).click();
    await expect(page.getByText('Participante actualizado').first()).toBeVisible();
    await expect(page.getByText(edited, { exact: true })).toBeVisible();

    // Pasar lista: marcar presente (y el resumen) y deshacer.
    await page.getByRole('button', { name: `Marcar presente a ${edited}` }).click();
    await expect(page.getByText('Marcado como presente').first()).toBeVisible();
    await expect(page.getByText(/^Presente · \d{1,2}:\d{2}/)).toBeVisible();
    await expect(page.getByLabel('Resumen de asistencia')).toContainText('1 de 1 llegaron');
    await page.getByRole('button', { name: `Deshacer presente de ${edited}` }).click();
    await expect(page.getByLabel('Resumen de asistencia')).toContainText('0 de 1 llegaron');
    await expect(page.getByRole('button', { name: `Marcar presente a ${edited}` })).toBeVisible();

    // Sin sorteos: no hay switch de exclusión.
    await expect(page.getByRole('switch')).toHaveCount(0);

    // Quitar de la lista: pide confirmación.
    await openActions(page, edited, 'Quitar de la lista');
    const confirm = page.getByRole('alertdialog');
    await expect(confirm).toContainText(
      `Se quita a ${edited} de la lista de este evento. Ya no va a poder entrar.`,
    );
    await confirm.getByRole('button', { name: 'Quitar de la lista' }).click();
    await expect(page.getByText('Participante quitado de la lista').first()).toBeVisible();
    await expect(page.getByText(edited, { exact: true })).toHaveCount(0);
    await expect(page.getByLabel('Resumen de asistencia')).toContainText(
      'Todavía nadie en la lista.',
    );
  } finally {
    await deleteEventWithParticipants(evento.id);
  }
});

test('participantes: importar un CSV con una fila inválida y una repetida', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'El backend procesa una importación a la vez: solo en escritorio.');

  const evento = await newEvent(isMobile);
  const first = { name: `Importado ${randomWord()}`, identidad: randomIdentidad() };
  const second = { name: `Importado ${randomWord()}`, identidad: randomIdentidad() };
  const csv = [
    'Nombre,Identidad',
    `${first.name},${first.identidad}`,
    // La identidad es texto libre (letras, dígitos y guiones): `#` es lo que el backend rechaza.
    `Sin Identidad Valida,12#34`,
    `${second.name},${withDashes(second.identidad)}`,
    `${first.name} Repetido,${first.identidad}`,
  ].join('\n');
  try {
    await loginAndOpen(page, evento);

    await page.getByRole('button', { name: 'Importar' }).click();
    const dialog = page.getByRole('dialog', { name: `Importar a ${evento.name}` });
    await expect(dialog.getByRole('button', { name: /Descargar plantilla/ })).toBeVisible();
    await dialog.getByLabel(/Archivo/).setInputFiles({
      name: 'lista.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(csv, 'utf-8'),
    });
    await dialog.getByRole('button', { name: 'Importar' }).click();

    // El resultado: 2 agregados y 2 avisos (fila 3 inválida, fila 5 repetida de la 2).
    await expect(dialog.getByText('Se agregaron 2 participantes a la lista.')).toBeVisible({
      timeout: 30_000,
    });
    await expect(dialog.getByText('Identidad inválida')).toBeVisible();
    await expect(dialog.getByText('Repetida en la fila 2')).toBeVisible();
    await expect(dialog.getByRole('button', { name: /Descargar avisos \(CSV\)/ })).toBeVisible();
    await dialog.getByRole('button', { name: 'Listo' }).click();
    await expect(dialog).toHaveCount(0);

    // Los dos entraron a la lista.
    const rows = page.getByRole('row');
    await expect(rows.filter({ hasText: first.name })).toHaveCount(1);
    await expect(rows.filter({ hasText: second.name })).toHaveCount(1);
    await expect(page.getByLabel('Resumen de asistencia')).toContainText('0 de 2 llegaron');

    // Pasar lista al segundo.
    await page.getByRole('button', { name: `Marcar presente a ${second.name}` }).click();
    await expect(page.getByLabel('Resumen de asistencia')).toContainText('1 de 2 llegaron');
  } finally {
    await deleteEventWithParticipants(evento.id);
  }
});

test('participantes: en el celular, "Marcar presente" con el pulgar', async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, 'Es el caso del celular en la puerta.');

  const evento = await newEvent(isMobile);
  const name = `Puerta ${randomWord()}`;
  try {
    await addParticipantByApi(evento.id, name, randomIdentidad());
    await loginAndOpen(page, evento);

    // Tarjetas (no tabla): el nombre y el botón de asistencia a lo ancho, de 44 px o más.
    await expect(page.getByRole('table')).toHaveCount(0);
    const card = page.getByRole('listitem').filter({ hasText: name });
    await expect(card.getByText(name, { exact: true })).toBeVisible();
    const button = card.getByRole('button', { name: `Marcar presente a ${name}` });
    const box = await button.boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    expect(box?.width ?? 0).toBeGreaterThan(250);

    await button.tap();
    await expect(card.getByText(/^Presente · \d{1,2}:\d{2}/)).toBeVisible();
    await expect(page.getByLabel('Resumen de asistencia')).toContainText('1 de 1 llegaron');
    const undo = card.getByRole('button', { name: `Deshacer presente de ${name}` });
    expect((await undo.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
  } finally {
    await deleteEventWithParticipants(evento.id);
  }
});
