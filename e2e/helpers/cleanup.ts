import { request, type APIRequestContext } from '@playwright/test';

/**
 * Preparación y limpieza por API de lo que crean las pruebas e2e (la limpieza se llama desde
 * `finally`, aunque la prueba falle). Solo toca lo que la prueba creó (el evento por su id): los
 * datos que ya están en la base de desarrollo no se tocan. Si faltan las credenciales o algo falla,
 * la limpieza no lanza: limpiar nunca tapa el resultado de la prueba.
 *
 * Las personas (`contacts`) ya no tienen endpoint propio: lo que se puede borrar es la lista de un
 * evento y el evento. Las personas que dejan las pruebas (identidades aleatorias) quedan en la base.
 */
const BASE_URL = 'http://localhost:5173';

interface ApiEnvelope<T> {
  data: T;
}

async function adminContext(): Promise<APIRequestContext | null> {
  const username = process.env.E2E_ADMIN_USERNAME;
  const password = process.env.E2E_ADMIN_PASSWORD;
  if (!username || !password) return null;
  const context = await request.newContext({ baseURL: BASE_URL });
  const response = await context.post('/api/auth/login', { data: { username, password } });
  if (!response.ok()) {
    await context.dispose();
    return null;
  }
  return context;
}

async function withAdmin(action: (api: APIRequestContext) => Promise<void>): Promise<void> {
  let api: APIRequestContext | null = null;
  try {
    api = await adminContext();
    if (api) await action(api);
  } catch {
    // La limpieza es de mejor esfuerzo.
  } finally {
    await api?.dispose();
  }
}

export interface TestEvent {
  id: string;
  name: string;
  /** El enlace del evento (`/evento/<slug>`), que genera el backend a partir del nombre. */
  slug: string;
}

/** Crea un evento por API (con la fecha `YYYY-MM-DD`). Lanza si no puede: la prueba no tiene sentido sin él. */
export async function createEventByApi(name: string, eventDate: string): Promise<TestEvent> {
  const api = await adminContext();
  if (!api) throw new Error('Faltan E2E_ADMIN_USERNAME y E2E_ADMIN_PASSWORD (o el login falló).');
  try {
    const response = await api.post('/api/eventos', { data: { name, eventDate } });
    if (!response.ok()) throw new Error(`No se pudo crear el evento: ${response.status()}`);
    const body = (await response.json()) as ApiEnvelope<{ evento: { id: string; slug: string } }>;
    return { id: body.data.evento.id, name, slug: body.data.evento.slug };
  } finally {
    await api.dispose();
  }
}

/** Agrega un participante a la lista de un evento por API (para preparar una prueba). */
export async function addParticipantByApi(
  eventoId: string,
  name: string,
  identidad: string,
): Promise<void> {
  const api = await adminContext();
  if (!api) throw new Error('Faltan E2E_ADMIN_USERNAME y E2E_ADMIN_PASSWORD (o el login falló).');
  try {
    const response = await api.post(`/api/eventos/${eventoId}/participantes`, {
      data: { name, identidad },
    });
    if (!response.ok()) throw new Error(`No se pudo agregar al participante: ${response.status()}`);
  } finally {
    await api.dispose();
  }
}

/**
 * La identidad como la compara el backend (`identidadKey`): sin guiones ni espacios y en mayúsculas.
 * La API guarda la identidad como llegó (el frontend la manda sin guiones; las viejas los tienen).
 */
function identidadKey(identidad: string): string {
  return identidad.replace(/[-\s]/g, '').toUpperCase();
}

/**
 * La asistencia (`invitado` o `presente`) de una persona en la lista de un evento, por la API del
 * Admin; `null` si no está en la lista. Sirve para comprobar que entrar al evento no marca presente.
 * La identidad puede venir con guiones o sin ellos.
 */
export async function getAttendanceByApi(
  eventoId: string,
  identidad: string,
): Promise<string | null> {
  const api = await adminContext();
  if (!api) throw new Error('Faltan E2E_ADMIN_USERNAME y E2E_ADMIN_PASSWORD (o el login falló).');
  try {
    const response = await api.get(`/api/eventos/${eventoId}/participantes`, {
      params: { buscar: identidadKey(identidad) },
    });
    if (!response.ok()) throw new Error(`No se pudo leer la lista: ${response.status()}`);
    const body = (await response.json()) as ApiEnvelope<{
      participantes: { asistencia: string; persona: { identidad: string } }[];
    }>;
    const found = body.data.participantes.find(
      (item) => identidadKey(item.persona.identidad) === identidadKey(identidad),
    );
    return found?.asistencia ?? null;
  } finally {
    await api.dispose();
  }
}

/** Quita de la lista a todos los participantes de un evento (por si la prueba falló a medias). */
async function clearParticipants(api: APIRequestContext, eventoId: string): Promise<void> {
  for (;;) {
    const response = await api.get(`/api/eventos/${eventoId}/participantes`, {
      params: { porPagina: 100 },
    });
    if (!response.ok()) return;
    const body = (await response.json()) as ApiEnvelope<{ participantes: { id: string }[] }>;
    if (body.data.participantes.length === 0) return;
    for (const participante of body.data.participantes) {
      await api.delete(`/api/eventos/${eventoId}/participantes/${participante.id}`);
    }
  }
}

/**
 * Borra fotos por la API del Admin (`DELETE /api/fotos/:id`). Hay que hacerlo antes de limpiar la
 * lista y el evento: una foto impide quitar a su autora de la lista y borrar el evento. Una foto que
 * ya no está (404) no es error.
 */
export async function deletePhotosByApi(fotoIds: string[]): Promise<void> {
  await withAdmin(async (api) => {
    for (const fotoId of fotoIds) await api.delete(`/api/fotos/${fotoId}`);
  });
}

/** Limpia la lista del evento de prueba (participantes) y borra el evento. */
export async function deleteEventWithParticipants(eventoId: string): Promise<void> {
  await withAdmin(async (api) => {
    await clearParticipants(api, eventoId);
    await api.delete(`/api/eventos/${eventoId}`);
  });
}

/** Borra los eventos con esos nombres exactos (los de las pruebas de eventos, sin participantes). */
export async function deleteEventsByName(names: string[]): Promise<void> {
  await withAdmin(async (api) => {
    const response = await api.get('/api/eventos');
    if (!response.ok()) return;
    const body = (await response.json()) as ApiEnvelope<{
      eventos: { id: string; name: string }[];
    }>;
    for (const evento of body.data.eventos.filter((item) => names.includes(item.name))) {
      await api.delete(`/api/eventos/${evento.id}`);
    }
  });
}
