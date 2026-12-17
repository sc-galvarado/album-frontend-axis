import { http, HttpResponse } from 'msw';

import { registroBodySchema } from '@/schemas/participants/participants.schema';
import { todayIso } from '@/lib/event-date';
import type { EventoParticipante, Participante } from '@/types/participants/participants.type';

/**
 * Handlers del registro del invitado, con los ejemplos de
 * `docs/api/contratos.md#fase-4-registro-del-invitado`.
 * Guardan los registros en memoria por identidad (y en `localStorage` en el navegador, para que
 * recargar los mantenga): una identidad desconocida responde 404 y una conocida 200; una ya registrada (de entrada,
 * `0801-1997-04643` / María López), 200 con el nombre guardado y un token nuevo.
 * `GET /me` responde 200 con un token que emitió el mock y 401 sin token o con uno desconocido.
 * Como el backend, el 21.º intento de registro en un minuto da 429.
 *
 * Entrada al evento (`docs/api/contratos.md#feature-2-fase-3-entrada-al-evento`):
 * `GET /me/eventos` y `GET /me/eventos/:slug`, con `X-Device-Token`. María López (el token de
 * entrada) está en dos eventos (uno de hoy y uno anterior); `evento-sin-lista` existe pero no la
 * tiene (`403`); cualquier otro slug no existe (`404`). Luis Pérez (`EMPTY_LIST_PARTICIPANT_TOKEN`)
 * no está en ninguna lista. Las personas que se registran en las pruebas tampoco.
 */

const STORAGE_KEY = 'mocks:participantes';
const MAX_ATTEMPTS = 20;
const WINDOW_MS = 60_000;

export const existingParticipante: Participante = {
  id: '6a1f0c3e-2b4d-4e8f-9a7c-1d2e3f4a5b6c',
  name: 'María López',
  identidad: '0801-1997-04643',
};

/** Persona de la lista del Admin que todavía no se registró en ningún teléfono. */
export const anaTorresParticipante: Participante = {
  id: '8c3f2e5a-4d6f-4a0b-9c7e-3f4a5b6c7d8e',
  name: 'Ana Torres',
  identidad: '0802199900001',
};

/** Identidad que el mock no conoce (el registro responde 404). */
export const UNKNOWN_IDENTIDAD = '9999999999999';

export const registroNotFoundBody = {
  message: 'No encontramos tu identidad. Pedile al organizador que te agregue.',
  data: null,
  title: 'Identidad no encontrada',
  success: false,
  statusCode: 404,
} as const;

/** Token del contacto existente: las pruebas lo usan para entrar con un registro guardado. */
export const EXISTING_PARTICIPANT_TOKEN = 'q3V9mXr2LkT8wZp0Yb4NcHd6Js1Ue7Gf5Ai2Ro9Ql8M';

/** Persona registrada que no está en la lista de ningún evento. */
export const emptyListParticipante: Participante = {
  id: '7b2e1d4f-3c5e-4f9a-8b6d-2e3f4a5b6c7d',
  name: 'Luis Pérez',
  identidad: '0801-1990-00001',
};

/** Token de `emptyListParticipante`. */
export const EMPTY_LIST_PARTICIPANT_TOKEN = 'Zt4Kp8Wq1NvB6xRc3Hd9Ye2Fs7Ug0JmAi5Lo4Qa1TnX';

/** Slug de un evento que existe pero en cuya lista no está el contacto de prueba (`403`). */
export const NOT_LISTED_EVENT_SLUG = 'evento-sin-lista';

/** Evento de hoy en el que está María López (boleto 12). La fecha se calcula al pedirlo. */
export const TODAY_EVENT_SLUG = 'fiesta-de-fin-de-ano';
/** Evento anterior en el que está María López (boleto 7). */
export const PAST_EVENT_SLUG = 'dia-de-la-familia';

export const registroTooManyAttemptsBody = {
  message: 'Esperá un minuto y volvé a probar.',
  data: null,
  title: 'Demasiados intentos',
  success: false,
  statusCode: 429,
} as const;

export const participanteMeUnauthorizedBody = {
  message: 'Registrate para continuar.',
  data: null,
  title: 'Registro no encontrado',
  success: false,
  statusCode: 401,
} as const;

// --- Estado simulado ---------------------------------------------------------

interface MockRegistry {
  /** Contactos por identidad (con guiones). */
  participantes: Record<string, Participante>;
  /** Identidad del contacto de cada token emitido. */
  tokens: Record<string, string>;
}

function initialRegistry(): MockRegistry {
  return {
    participantes: {
      [existingParticipante.identidad]: existingParticipante,
      [emptyListParticipante.identidad]: emptyListParticipante,
      [anaTorresParticipante.identidad]: anaTorresParticipante,
    },
    tokens: {
      [EXISTING_PARTICIPANT_TOKEN]: existingParticipante.identidad,
      [EMPTY_LIST_PARTICIPANT_TOKEN]: emptyListParticipante.identidad,
    },
  };
}

let registry: MockRegistry = initialRegistry();
let attempts: { count: number; windowStart: number } = { count: 0, windowStart: 0 };

function loadRegistry(): MockRegistry {
  try {
    const stored = globalThis.localStorage?.getItem(STORAGE_KEY);
    if (stored) return JSON.parse(stored) as MockRegistry;
  } catch {
    // Sin localStorage o con basura: queda el de memoria.
  }
  return registry;
}

function saveRegistry(next: MockRegistry): void {
  registry = next;
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Sin localStorage: queda solo en memoria.
  }
}

/** Los eventos finalizados del mock (por slug): cuándo se finalizaron. */
const finalizedEvents = new Map<string, string>();

/** Marca (o reabre con `null`) un evento como finalizado para el participante. */
export function setEventFinalizedMock(slug: string, finalizadoEn: string | null): void {
  if (finalizadoEn) finalizedEvents.set(slug, finalizadoEn);
  else finalizedEvents.delete(slug);
}

/** ¿El evento está finalizado? (el mock de fotos responde `409` al subir o editar). */
export function isEventFinalizedMock(slug: string): boolean {
  return finalizedEvents.has(slug);
}

/** Vuelve al estado inicial: solo el contacto existente y sin intentos. */
export function resetParticipantsMock(): void {
  finalizedEvents.clear();
  registry = initialRegistry();
  attempts = { count: 0, windowStart: 0 };
  try {
    globalThis.localStorage?.removeItem(STORAGE_KEY);
  } catch {
    // Sin localStorage.
  }
}

/** Cuenta el intento y dice si se pasó del límite (ventana fija de 60 s, como el backend). */
function countAttempt(now: number): { limited: boolean; retryAfter: number } {
  if (now - attempts.windowStart >= WINDOW_MS) attempts = { count: 0, windowStart: now };
  attempts.count += 1;
  const retryAfter = Math.ceil((attempts.windowStart + WINDOW_MS - now) / 1000);
  return { limited: attempts.count > MAX_ATTEMPTS, retryAfter };
}

/** Token opaco como el del backend: 32 bytes en base64url (43 caracteres). */
function newToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
}

// --- Handlers ------------------------------------------------------------------

export const headers = { 'x-request-id': '4f3c2a1e-9b7d-4c1a-8e2f-0a1b2c3d4e5f' };

export const registroHandler = http.post('/api/participantes/registro', async ({ request }) => {
  const { limited, retryAfter } = countAttempt(Date.now());
  if (limited) {
    return HttpResponse.json(registroTooManyAttemptsBody, {
      status: 429,
      headers: { ...headers, 'Retry-After': String(retryAfter) },
    });
  }

  const body: unknown = await request.json().catch(() => undefined);
  const parsed = registroBodySchema.safeParse(body);
  if (!parsed.success) {
    return HttpResponse.json(
      {
        message: 'Revisa los campos marcados.',
        data: parsed.error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
        title: 'Datos inválidos',
        success: false,
        statusCode: 400,
      },
      { status: 400, headers },
    );
  }

  const current = loadRegistry();
  const key = (value: string) => value.replace(/[-\s]/g, '');
  const existing = Object.values(current.participantes).find(
    (item) => key(item.identidad) === key(parsed.data.identidad),
  );
  // Solo entra quien está en el sistema: el nombre sale de la lista, no del formulario.
  if (!existing) return HttpResponse.json(registroNotFoundBody, { status: 404, headers });
  const participante: Participante = existing;
  const token = newToken();
  saveRegistry({
    participantes: { ...current.participantes, [participante.identidad]: participante },
    tokens: { ...current.tokens, [token]: participante.identidad },
  });

  return HttpResponse.json(
    {
      statusCode: 200,
      title: 'Registro listo',
      message: 'Te registraste correctamente.',
      success: true,
      data: { participante, token },
    },
    { status: 200, headers },
  );
});

export const participanteMeHandler = http.get('/api/participantes/me', ({ request }) => {
  const token = request.headers.get('x-device-token') ?? '';
  const current = loadRegistry();
  const identidad = token ? current.tokens[token] : undefined;
  const participante = identidad ? current.participantes[identidad] : undefined;
  if (!participante) {
    return HttpResponse.json(participanteMeUnauthorizedBody, { status: 401, headers });
  }
  return HttpResponse.json(
    {
      statusCode: 200,
      title: 'Registro activo',
      message: 'Este teléfono está registrado.',
      success: true,
      data: { participante },
    },
    { status: 200, headers },
  );
});

/** Override para pruebas: el registro responde el 429 de "Demasiados intentos". */
export const registroTooManyAttemptsHandler = http.post('/api/participantes/registro', () =>
  HttpResponse.json(registroTooManyAttemptsBody, {
    status: 429,
    headers: { ...headers, 'Retry-After': '37' },
  }),
);

// --- Entrada al evento -----------------------------------------------------------

export const notListedBody = {
  message: 'Tu identidad no está en la lista de este evento. Hablá con el organizador.',
  data: null,
  title: 'No estás en la lista',
  success: false,
  statusCode: 403,
} as const;

export const eventNotAvailableBody = {
  message: 'Este evento ya no está disponible.',
  data: null,
  title: 'Evento no disponible',
  success: false,
  statusCode: 404,
} as const;

/** Los eventos en cuya lista está la identidad, del más reciente al más viejo. */
export function listedEvents(identidad: string): EventoParticipante[] {
  if (identidad !== existingParticipante.identidad) return [];
  return [
    {
      slug: TODAY_EVENT_SLUG,
      name: 'Fiesta de fin de año',
      description: 'Cena y sorteos con todo el equipo.',
      eventDate: todayIso(),
      boleto: 12,
      finalizadoEn: finalizedEvents.get(TODAY_EVENT_SLUG) ?? null,
    },
    {
      slug: PAST_EVENT_SLUG,
      name: 'Día de la familia',
      description: null,
      eventDate: '2026-06-14',
      boleto: 7,
      finalizadoEn: finalizedEvents.get(PAST_EVENT_SLUG) ?? null,
    },
  ];
}

/** La persona del `X-Device-Token`, o `undefined` si no hay token o no lo emitió el mock. */
export function participanteOfRequest(request: Request): Participante | undefined {
  const token = request.headers.get('x-device-token') ?? '';
  const current = loadRegistry();
  const identidad = token ? current.tokens[token] : undefined;
  return identidad ? current.participantes[identidad] : undefined;
}

export const myEventsHandler = http.get('/api/participantes/me/eventos', ({ request }) => {
  const participante = participanteOfRequest(request);
  if (!participante) {
    return HttpResponse.json(participanteMeUnauthorizedBody, { status: 401, headers });
  }
  return HttpResponse.json(
    {
      statusCode: 200,
      title: 'Tus eventos',
      message: 'Eventos en los que estás en la lista.',
      success: true,
      data: { eventos: listedEvents(participante.identidad) },
    },
    { status: 200, headers },
  );
});

export const myEventHandler = http.get(
  '/api/participantes/me/eventos/:slug',
  ({ request, params }) => {
    const participante = participanteOfRequest(request);
    if (!participante) {
      return HttpResponse.json(participanteMeUnauthorizedBody, { status: 401, headers });
    }
    const slug = String(params.slug);
    const evento = listedEvents(participante.identidad).find((item) => item.slug === slug);
    if (evento) {
      return HttpResponse.json(
        {
          statusCode: 200,
          title: 'Evento',
          message: 'Estás en la lista de este evento.',
          success: true,
          data: { evento },
        },
        { status: 200, headers },
      );
    }
    // Existe pero la persona no está en la lista: los eventos que conoce el mock.
    const knownSlugs: string[] = [TODAY_EVENT_SLUG, PAST_EVENT_SLUG, NOT_LISTED_EVENT_SLUG];
    if (knownSlugs.includes(slug)) {
      return HttpResponse.json(notListedBody, { status: 403, headers });
    }
    return HttpResponse.json(eventNotAvailableBody, { status: 404, headers });
  },
);

export const participantsHandlers = [
  registroHandler,
  participanteMeHandler,
  myEventsHandler,
  myEventHandler,
];
