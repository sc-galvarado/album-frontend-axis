/**
 * Esquemas del registro del invitado (módulo Core), copiados de `album-backend/docs/api/contratos.md`,
 * sección "Fase 4: registro del invitado", que a su vez los copia textual de
 * `src/modules/core/validators.ts` del backend. Si el contrato cambia, se actualiza esta copia
 * (y los mocks de src/mocks/handlers/participants.handlers.ts).
 */
import { z } from 'zod';

import { normalizeIdentidad } from '@/lib/identidad';

export const IDENTIDAD_MESSAGE = 'Escribí una identidad válida.';
export const NAME_MESSAGE = 'Escribí tu nombre.';

/**
 * Identidad: texto libre (feature 5, fase 2, "Feature 5, fase 2: identidad libre" del contrato).
 * Letras, dígitos y guiones, de 1 a 30 caracteres, con alguna letra o dígito (la regla del backend).
 * A la API va sin guiones ni espacios y en mayúsculas (`normalizeIdentidad`): `0801-1997-04643` se
 * manda como `0801199704643`. En pantalla se muestra con guiones (`formatIdentidad`).
 */
export const identidadSchema = z
  .string({ message: IDENTIDAD_MESSAGE })
  .trim()
  .refine(
    (value) => value.length <= 30 && /^[A-Za-z0-9-]+$/.test(value) && /[A-Za-z0-9]/.test(value),
    { message: IDENTIDAD_MESSAGE },
  )
  .transform(normalizeIdentidad);

/** Nombre de un contacto: sin espacios en los extremos, entre 2 y 100 caracteres. */
export const contactNameSchema = z
  .string({ message: NAME_MESSAGE })
  .trim()
  .min(2, { message: NAME_MESSAGE })
  .max(100, { message: NAME_MESSAGE });

/**
 * Body de POST /api/participantes/registro (feature 5, fase 4): solo la identidad. El nombre sale
 * de la lista que cargó el Admin.
 */
export const registroBodySchema = z.object(
  { identidad: identidadSchema },
  { message: 'Enviá tu identidad.' },
);

/**
 * El participante registrado (un contacto). `identidad` como la guardó el backend: con guiones o sin
 * ellos (las nuevas van sin guiones); para mostrarla, `formatIdentidad`.
 */
export const participanteSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  identidad: z.string(),
});

/** `data` de POST /api/participantes/registro */
export const registroDataSchema = z.object({
  participante: participanteSchema,
  /** Token del dispositivo. Se devuelve solo acá: el frontend lo guarda y lo manda en `X-Device-Token`. */
  token: z.string().min(1),
});

/** `data` de GET /api/participantes/me */
export const participanteMeDataSchema = z.object({
  participante: participanteSchema,
});

// ---------------------------------------------------------------------------
// Entrada al evento (feature 2, fase 3)
// ---------------------------------------------------------------------------
// Copiados de `album-backend/docs/api/contratos.md`, sección "Feature 2, fase 3: entrada al evento"
// (que copia textual `src/modules/core/validators.ts` del backend).

/** El evento como lo ve el participante: sin datos del Admin y sin asistencia ni exclusión. */
export const eventoParticipanteSchema = z.object({
  slug: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  eventDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  /** `ticket_number` de la persona en este evento. */
  boleto: z.number().int().min(1),
  /** Cuándo se finalizó el evento (ya no se suben fotos); `null` si está abierto. */
  finalizadoEn: z.iso.datetime().nullable().default(null),
});

/** `data` de GET /api/participantes/me/eventos (del más reciente al más viejo). */
export const eventosParticipanteDataSchema = z.object({
  eventos: z.array(eventoParticipanteSchema),
});

/** `data` de GET /api/participantes/me/eventos/:slug */
export const eventoParticipanteDataSchema = z.object({
  evento: eventoParticipanteSchema,
});

// ---------------------------------------------------------------------------
// Propios del frontend (no son del contrato)
// ---------------------------------------------------------------------------

/**
 * Search params de `/`: `redirect` es la página del evento a la que volver después de registrarse.
 * Es opcional y, si viene con otro tipo, se ignora. Que sea una ruta del evento lo decide
 * `resolveParticipantRedirect` (src/lib/participant-redirect.ts).
 */
export const registroSearchSchema = z.object({
  redirect: z.string().optional().catch(undefined),
});

/** Formulario de registro: un solo campo, la identidad. */
export const registroFormSchema = registroBodySchema;
