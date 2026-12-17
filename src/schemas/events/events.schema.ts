/**
 * Esquemas de los eventos del Admin (módulo Core), según `album-backend/docs/api/contratos.md`,
 * sección "Feature 2, fase 1: eventos" (y la spec `feature-2-fase-1-eventos.md`). Si el contrato
 * cambia, se actualiza esta copia (y los mocks de src/mocks/handlers/events.handlers.ts).
 */
import { z } from 'zod';

export const EVENT_NAME_MESSAGE = 'Escribí el nombre del evento (3 a 120 caracteres).';
export const EVENT_DATE_MESSAGE = 'Elegí la fecha del evento.';
export const EVENT_SLUG_MESSAGE = 'Usá solo minúsculas, números y guiones (3 a 60).';
export const RESERVED_SLUGS = ['admin', 'api', 'nuevo'] as const;

export const eventNameSchema = z
  .string({ message: EVENT_NAME_MESSAGE })
  .trim()
  .min(3, { message: EVENT_NAME_MESSAGE })
  .max(120, { message: EVENT_NAME_MESSAGE });

/** Descripción opcional (máx. 500); vacía se guarda como `null`. */
export const eventDescriptionSchema = z.string().trim().max(500, {
  message: 'La descripción admite hasta 500 caracteres.',
});

export const eventDateSchema = z
  .string({ message: EVENT_DATE_MESSAGE })
  .regex(/^\d{4}-\d{2}-\d{2}$/, { message: EVENT_DATE_MESSAGE })
  .refine(
    (value) => {
      const date = new Date(`${value}T00:00:00Z`);
      return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
    },
    { message: EVENT_DATE_MESSAGE },
  );

/** Minúsculas, dígitos y guiones; sin guion al principio, al final ni dos seguidos; 3 a 60; no reservado. */
export const eventSlugSchema = z
  .string({ message: EVENT_SLUG_MESSAGE })
  .min(3, { message: EVENT_SLUG_MESSAGE })
  .max(60, { message: EVENT_SLUG_MESSAGE })
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, { message: EVENT_SLUG_MESSAGE })
  .refine((value) => !(RESERVED_SLUGS as readonly string[]).includes(value), {
    message: EVENT_SLUG_MESSAGE,
  });

/** Body de POST /api/eventos (`slug` opcional: se genera del nombre). */
export const eventoBodySchema = z.object({
  name: eventNameSchema,
  description: eventDescriptionSchema.optional(),
  eventDate: eventDateSchema,
  slug: eventSlugSchema.optional(),
});

/** Body de PATCH /api/eventos/:id (al menos un campo). */
export const eventoPatchBodySchema = eventoBodySchema
  .partial()
  .refine((value) => Object.keys(value).length > 0, { message: 'Enviá al menos un campo.' });

/**
 * Formulario de crear y editar: los mismos campos como texto (el slug y la descripción vacíos
 * significan "sin valor"). Sale ya con la forma del body.
 */
export const eventFormSchema = z.object({
  name: eventNameSchema,
  eventDate: eventDateSchema,
  description: eventDescriptionSchema,
  slug: z.union([z.literal(''), eventSlugSchema]),
});

export const eventoSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  description: z.string().nullable(),
  eventDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  slug: z.string(),
  url: z.string(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  /** Cuándo se finalizó el evento (ya no se suben fotos); `null` si está abierto. */
  finalizadoEn: z.iso.datetime().nullable().default(null),
});

/** `data` de GET /api/eventos */
export const eventosDataSchema = z.object({ eventos: z.array(eventoSchema) });

/** `data` de POST, GET /:id y PATCH /:id */
export const eventoDataSchema = z.object({ evento: eventoSchema });
