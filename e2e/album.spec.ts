/// <reference lib="dom" />
// Los `page.evaluate` corren en el navegador: usan `document` y `window`.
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
 * Álbum en tiempo real (`/evento/<slug>/album` y `/f/<id>`) contra la API real (backend en
 * localhost:3000, ver README), con dos "teléfonos" (dos contextos de navegador de 390 px). Cada
 * prueba crea su evento por la API del Admin con las personas que necesita en la lista y, al
 * terminar, aunque falle, borra primero las fotos (una foto impide quitar a su autora y borrar el
 * evento), después la lista y el evento.
 *
 * Cuida los límites del backend: cada persona se registra una vez por la API (20 registros por
 * minuto por IP; las pruebas usan 4 en total) y ninguna sube más de 60 fotos por minuto (la de las
 * 50 fotos sube 50). Las credenciales del Admin salen de E2E_ADMIN_USERNAME y E2E_ADMIN_PASSWORD.
 * Corre solo en móvil: es el flujo del invitado.
 */
test.skip(({ isMobile }) => !isMobile, 'El álbum se prueba en el teléfono (390 px).');

const BASE_URL = 'http://localhost:5173';
const STORAGE_KEY = 'album-participante';

interface Phone {
  name: string;
  identidad: string;
  token: string;
  participante: { id: string; name: string; identidad: string };
}

/** Crea el contexto de un teléfono (390 px, táctil) con el registro ya guardado, como si se hubiera registrado. */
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
  await context.addInitScript(NETWORK_FAULTS_SCRIPT);
  return { context, page: await context.newPage() };
}

/**
 * Chromium no corta una conexión que ya está abierta cuando se emula "sin red" (`setOffline` solo
 * frena las conexiones nuevas), así que el teléfono tiene un inyector de fallas en el `fetch` del
 * canal en vivo: `cutAlbumStream()` corta el stream abierto como lo haría una caída de la red y
 * rechaza los intentos de reconexión hasta `restoreAlbumStream()`.
 */
const NETWORK_FAULTS_SCRIPT = `
(() => {
  const original = window.fetch.bind(window);
  const net = { offline: false, cuts: [] };
  window.__albumNet = net;
  window.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : (input.url ?? String(input));
    if (!url.includes('/eventos')) return original(input, init);
    if (net.offline) throw new TypeError('Failed to fetch');
    const response = await original(input, init);
    if (!response.body) return response;
    const reader = response.body.getReader();
    const body = new ReadableStream({
      start(controller) {
        net.cuts.push(() => {
          reader.cancel().catch(() => undefined);
          try { controller.error(new TypeError('network error')); } catch {}
        });
        (async () => {
          try {
            for (;;) {
              const { done, value } = await reader.read();
              if (done) { controller.close(); return; }
              controller.enqueue(value);
            }
          } catch (error) {
            try { controller.error(error); } catch {}
          }
        })();
      },
      cancel() { reader.cancel().catch(() => undefined); },
    });
    return new Response(body, { status: response.status, headers: response.headers });
  };
})();
`;

async function cutAlbumStream(page: Page): Promise<void> {
  await page.evaluate(() => {
    const net = (window as unknown as { __albumNet: { offline: boolean; cuts: Array<() => void> } })
      .__albumNet;
    net.offline = true;
    for (const cut of net.cuts.splice(0)) cut();
  });
}

async function restoreAlbumStream(page: Page): Promise<void> {
  await page.evaluate(() => {
    (window as unknown as { __albumNet: { offline: boolean } }).__albumNet.offline = false;
    window.dispatchEvent(new Event('online'));
  });
}

/** Agrega a la lista del evento y registra (por la API, una vez) a una persona de prueba. */
async function newPhone(evento: TestEvent, label: string): Promise<Phone> {
  const identidad = randomIdentidad();
  const name = `${label} ${randomWord()}`;
  await addParticipantByApi(evento.id, name, identidad);
  const api = await request.newContext({ baseURL: BASE_URL });
  try {
    const response = await api.post('/api/participantes/registro', { data: { name, identidad } });
    if (!response.ok()) throw new Error(`No se pudo registrar a la persona: ${response.status()}`);
    const body = (await response.json()) as {
      data: { token: string; participante: Phone['participante'] };
    };
    return { name, identidad, token: body.data.token, participante: body.data.participante };
  } finally {
    await api.dispose();
  }
}

/** Sube una foto como esa persona por la API (así se llenan los álbumes rápido). Devuelve el id de la foto. */
async function uploadByApi(
  api: APIRequestContext,
  phone: Phone,
  slug: string,
  index: number,
  descripcion?: string,
): Promise<string> {
  const size: [number, number] = [96 + ((index * 17) % 40), 64 + ((index * 29) % 60)];
  const response = await api.post(`/api/album/${slug}/fotos`, {
    headers: { 'X-Device-Token': phone.token },
    multipart: {
      uploadId: randomUUID(),
      foto: png(`foto-${index}.png`, [(index * 40) % 256, (index * 70) % 256, 120], size),
      ...(descripcion ? { descripcion } : {}),
    },
  });
  if (!response.ok()) throw new Error(`La subida ${index} falló: ${response.status()}`);
  return ((await response.json()) as { data: { foto: { id: string } } }).data.foto.id;
}

async function phoneApi(): Promise<APIRequestContext> {
  return request.newContext({ baseURL: BASE_URL });
}

/** La foto grande que se está mostrando en el detalle (la de la URL ya cargada, no la anterior mientras carga la nueva). */
const expectShowing = (page: Page, id: string) =>
  expect(page.locator('[data-testid="photo-stage"] img')).toHaveAttribute(
    'src',
    new RegExp(`/api/fotos/${id}/imagen$`),
  );

const tile = (page: Page, id: string) => page.locator(`[data-foto-id="${id}"]`);
const live = (page: Page) => page.getByTestId('live-indicator');

/** Espera a que el álbum esté listo y "En vivo" (el stream abierto). */
async function waitLive(page: Page): Promise<void> {
  await expect(live(page)).toHaveAttribute('data-status', 'en-vivo');
}

/** Sube una foto desde la pantalla "Subir fotos" del teléfono y devuelve el id que le dio el servidor. */
async function uploadByUi(page: Page, slug: string, name: string): Promise<string> {
  await page.goto(`/evento/${slug}/subir`);
  await expect(page.getByRole('heading', { level: 1, name: 'Subir fotos' })).toBeVisible();
  const response = page.waitForResponse(
    (candidate) =>
      candidate.request().method() === 'POST' &&
      /\/api\/album\/[^/]+\/fotos$/.test(candidate.url()),
  );
  await page.getByLabel('Elegir de la galería').setInputFiles(png(name, [20, 120, 200], [120, 80]));
  await page.getByRole('button', { name: 'Subir 1 foto' }).click();
  const created = (await (await response).json()) as { data: { foto: { id: string } } };
  await expect(page.getByText('Compartida', { exact: true })).toBeVisible();
  return created.data.foto.id;
}

async function cleanUp(evento: TestEvent, photoIds: string[]): Promise<void> {
  await deletePhotosByApi([...new Set(photoIds)]);
  await deleteEventWithParticipants(evento.id);
}

test('dos teléfonos: la foto de B aparece en A sin recargar, la píldora, la reconexión y el borrado del Admin', async ({
  browser,
}) => {
  test.slow();
  const evento = await createEventByApi(`Evento album ${randomWord()}`, '2031-06-01');
  const photoIds: string[] = [];
  const contexts: BrowserContext[] = [];
  const api = await phoneApi();
  try {
    const phoneA = await newPhone(evento, 'Ana');
    const phoneB = await newPhone(evento, 'Beto');
    // Una pila de fotos para que el álbum se pueda bajar (varias filas).
    for (let index = 0; index < 18; index += 1) {
      photoIds.push(await uploadByApi(api, phoneB, evento.slug, index));
    }

    const a = await openPhone(browser, phoneA);
    const b = await openPhone(browser, phoneB);
    contexts.push(a.context, b.context);
    await a.page.goto(`/evento/${evento.slug}/album`);
    await expect(a.page.getByTestId('album-total')).toHaveText('18 fotos');
    await waitLive(a.page);
    await expect(live(a.page)).toHaveText('En vivo');

    // 1. A está arriba de todo: B sube una foto y A la ve entrar sin recargar, en menos de 2 s.
    const first = await uploadByUi(b.page, evento.slug, 'primera.png');
    photoIds.push(first);
    await expect(tile(a.page, first)).toBeVisible({ timeout: 2000 });
    await expect(a.page.getByTestId('album-total')).toHaveText('19 fotos');
    // Es la primera de la grilla (la más reciente).
    await expect(a.page.locator('[data-position="0"]')).toHaveAttribute('data-foto-id', first);

    // 2. A baja: la grilla no se mueve y aparece la píldora; al tocarla sube y muestra la foto.
    await a.page.evaluate(() => window.scrollTo(0, 700));
    await expect.poll(() => a.page.evaluate(() => window.scrollY)).toBeGreaterThan(300);
    const anchor = photoIds[3] ?? '';
    const before = await tile(a.page, anchor).boundingBox();
    const scrollBefore = await a.page.evaluate(() => window.scrollY);

    const second = await uploadByUi(b.page, evento.slug, 'segunda.png');
    photoIds.push(second);
    const pill = a.page.getByRole('button', { name: '1 foto nueva' });
    await expect(pill).toBeVisible({ timeout: 2000 });
    await expect(tile(a.page, second)).toHaveCount(0);
    const after = await tile(a.page, anchor).boundingBox();
    expect(after?.y).toBeCloseTo(before?.y ?? -1, 0);
    expect(await a.page.evaluate(() => window.scrollY)).toBe(scrollBefore);

    await pill.click();
    await expect(tile(a.page, second)).toBeVisible();
    await expect(pill).toHaveCount(0);
    await expect.poll(() => a.page.evaluate(() => window.scrollY)).toBeLessThan(120);

    // 3. A pierde la red; B sube otra foto; A vuelve: aparece una sola vez.
    await a.context.setOffline(true);
    await cutAlbumStream(a.page);
    await expect(live(a.page)).toHaveAttribute('data-status', 'reconectando');
    await expect(live(a.page)).toHaveText('Reconectando…');
    const third = await uploadByUi(b.page, evento.slug, 'tercera.png');
    photoIds.push(third);
    await expect(tile(a.page, third)).toHaveCount(0);
    await a.context.setOffline(false);
    await restoreAlbumStream(a.page);
    await expect(tile(a.page, third)).toHaveCount(1, { timeout: 10_000 });
    await waitLive(a.page);
    await expect(a.page.getByTestId('album-total')).toHaveText('21 fotos');
    await expect(a.page.locator('[data-foto-id]')).toHaveCount(21);

    // 4. El Admin borra una foto: desaparece en A.
    await deletePhotosByApi([second]);
    await expect(tile(a.page, second)).toHaveCount(0, { timeout: 2000 });
    await expect(a.page.getByTestId('album-total')).toHaveText('20 fotos');
    await expect(a.page.locator('[data-foto-id]')).toHaveCount(20);
  } finally {
    await api.dispose();
    for (const context of contexts) {
      await context.setOffline(false).catch(() => undefined);
      await context.close().catch(() => undefined);
    }
    await cleanUp(evento, photoIds);
  }
});

test('50 fotos: el álbum se recorre hasta el final con 50 fotos únicas, en orden y sin que las puestas se muevan', async ({
  browser,
}) => {
  test.slow();
  const evento = await createEventByApi(`Evento album ${randomWord()}`, '2031-06-02');
  const photoIds: string[] = [];
  const api = await phoneApi();
  let context: BrowserContext | null = null;
  try {
    const phone = await newPhone(evento, 'Carla');
    // Sube 50 imágenes chicas, una tras otra (menos de 60 por minuto por teléfono).
    for (let index = 0; index < 50; index += 1) {
      photoIds.push(await uploadByApi(api, phone, evento.slug, index));
    }

    const opened = await openPhone(browser, phone);
    context = opened.context;
    const page = opened.page;
    await page.goto(`/evento/${evento.slug}/album`);
    await expect(page.getByTestId('album-total')).toHaveText('50 fotos');
    await expect(page.locator('[data-foto-id]')).toHaveCount(30);

    const positions = () =>
      page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>('[data-foto-id]')].map((node) => {
          const box = node.getBoundingClientRect();
          return { id: node.dataset.fotoId ?? '', left: box.left, top: box.top + window.scrollY };
        }),
      );
    const firstPage = await positions();

    // Baja hasta el final: carga la segunda página y termina con "No hay más fotos."
    await expect(async () => {
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await expect(page.getByText('No hay más fotos.')).toBeVisible({ timeout: 1000 });
    }).toPass({ timeout: 30_000 });

    const ids = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('[data-foto-id]')]
        .sort((x, y) => Number(x.dataset.position) - Number(y.dataset.position))
        .map((node) => node.dataset.fotoId ?? ''),
    );
    expect(ids).toHaveLength(50);
    expect(new Set(ids).size).toBe(50);
    // De la más nueva a la más vieja: al revés del orden en que se subieron.
    expect(ids).toEqual([...photoIds].reverse());

    // Las 30 primeras no se movieron al cargar la segunda página.
    const all = await positions();
    for (const original of firstPage) {
      const now = all.find((item) => item.id === original.id);
      expect(now?.left).toBeCloseTo(original.left, 0);
      expect(now?.top).toBeCloseTo(original.top, 0);
    }
  } finally {
    await api.dispose();
    await context?.close().catch(() => undefined);
    await cleanUp(evento, photoIds);
  }
});

test('detalle: pasar a la siguiente con →, autor, descarga y volver a la grilla en el mismo lugar', async ({
  browser,
}) => {
  test.slow();
  const evento = await createEventByApi(`Evento album ${randomWord()}`, '2031-06-03');
  const photoIds: string[] = [];
  const api = await phoneApi();
  let context: BrowserContext | null = null;
  try {
    const phone = await newPhone(evento, 'Dani');
    for (let index = 0; index < 16; index += 1) {
      photoIds.push(
        await uploadByApi(api, phone, evento.slug, index, index === 12 ? 'El brindis' : undefined),
      );
    }
    // De la más nueva a la más vieja.
    const ordered = [...photoIds].reverse();

    const opened = await openPhone(browser, phone);
    context = opened.context;
    const page = opened.page;
    await page.goto(`/evento/${evento.slug}/album`);
    await expect(page.locator('[data-foto-id]')).toHaveCount(16);
    await waitLive(page);

    // Baja un poco y abre una foto que se vea.
    await page.evaluate(() => window.scrollTo(0, 400));
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(300);
    const scrollBefore = await page.evaluate(() => window.scrollY);
    const target = await page.evaluate(() => {
      const visible = [...document.querySelectorAll<HTMLElement>('[data-foto-id]')].find((node) => {
        const box = node.getBoundingClientRect();
        return box.top > 150 && box.bottom < window.innerHeight - 100;
      });
      return visible?.dataset.fotoId ?? '';
    });
    expect(target).not.toBe('');
    const index = ordered.indexOf(target);
    await tile(page, target).click();
    await expect(page).toHaveURL(new RegExp(`/f/${target}$`));
    await expect(page.getByText(`Subida por ${phone.name}`)).toBeVisible();
    await expect(page.getByRole('link', { name: 'Descargar' })).toBeVisible();
    await expectShowing(page, target);

    // → pasa a la siguiente (la más vieja); ← vuelve. La URL cambia con replace.
    const next = ordered[index + 1];
    if (next) {
      await page.keyboard.press('ArrowRight');
      await expect(page).toHaveURL(new RegExp(`/f/${next}$`));
      await expectShowing(page, next);
      await page.keyboard.press('ArrowLeft');
      await expect(page).toHaveURL(new RegExp(`/f/${target}$`));
      await expectShowing(page, target);
    }

    // La imagen grande se ve (se cargó de verdad) y no hay QR de la foto.
    await expect
      .poll(() =>
        page
          .locator('[data-testid="photo-stage"] img')
          .evaluate((node) => (node as HTMLImageElement).naturalWidth),
      )
      .toBeGreaterThan(0);
    await expect(page.getByRole('button', { name: 'QR' })).toHaveCount(0);

    // Descargar: el navegador recibe el archivo con el nombre de la foto.
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('link', { name: 'Descargar' }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe(`${evento.slug}-${target.slice(0, 8)}.jpg`);

    // Volver: atrás lleva a la grilla en el mismo lugar.
    await page.getByRole('button', { name: '← Álbum' }).click();
    await expect(page).toHaveURL(new RegExp(`/evento/${evento.slug}/album$`));
    await expect(tile(page, target)).toBeVisible();
    await expect
      .poll(() => page.evaluate(() => window.scrollY), { timeout: 5000 })
      .toBeGreaterThan(scrollBefore - 60);
    expect(await page.evaluate(() => window.scrollY)).toBeLessThan(scrollBefore + 60);
  } finally {
    await api.dispose();
    await context?.close().catch(() => undefined);
    await cleanUp(evento, photoIds);
  }
});
