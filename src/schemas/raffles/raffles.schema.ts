/**
 * Esquemas de rifas e inventario (módulo Raffles), armados a partir de
 * `album-backend/docs/prompts/feature-4-fase-1-rifas.md`; el contrato "Feature 4, fase 1: rifas e
 * inventario" de `docs/api/contratos.md` es la fuente. Si cambia, se actualiza esta copia y los
 * mocks de src/mocks/handlers/raffles.handlers.ts.
 */
import { z } from 'zod';

export const RAFFLE_STATES = ['borrador', 'abierta', 'cerrada'] as const;
export const raffleStateSchema = z.enum(RAFFLE_STATES);

export const RAFFLE_STATE_LABELS: Record<(typeof RAFFLE_STATES)[number], string> = {
  borrador: 'Borrador',
  abierta: 'Abierta',
  cerrada: 'Cerrada',
};

export const RAFFLE_NAME_MESSAGE = 'Escribí el nombre de la rifa (3 a 120 caracteres).';
export const RAFFLE_DATE_MESSAGE = 'Elegí la fecha de la rifa.';
export const PRIZE_NAME_MESSAGE = 'Escribí el nombre del premio (2 a 120 caracteres).';
export const PRIZE_QUANTITY_MESSAGE = 'La cantidad tiene que ser un número entero entre 1 y 1000.';
export const PRIZE_MAX_QUANTITY = 1000;
export const PRIZE_ORDER_MESSAGE = 'Mandá exactamente los premios de la rifa, sin repetir ninguno.';
export const PRIZE_PHOTO_FORMATS = ['image/jpeg', 'image/png', 'image/webp'] as const;

const dateSchema = z
  .string({ message: RAFFLE_DATE_MESSAGE })
  .regex(/^\d{4}-\d{2}-\d{2}$/, { message: RAFFLE_DATE_MESSAGE });

export const raffleNameSchema = z
  .string({ message: RAFFLE_NAME_MESSAGE })
  .trim()
  .min(3, { message: RAFFLE_NAME_MESSAGE })
  .max(120, { message: RAFFLE_NAME_MESSAGE });

export const raffleDescriptionSchema = z
  .string()
  .trim()
  .max(500, { message: 'La descripción admite hasta 500 caracteres.' });

/** Body de POST /api/eventos/:eventoId/rifas (`descripcion` y `fecha` opcionales). */
export const raffleBodySchema = z.object({
  nombre: raffleNameSchema,
  descripcion: raffleDescriptionSchema.optional(),
  fecha: dateSchema.optional(),
});

/** Body de PATCH /api/rifas/:rifaId (al menos un campo). */
export const rafflePatchBodySchema = raffleBodySchema
  .partial()
  .extend({ descripcion: raffleDescriptionSchema.nullable().optional() });

/** Formulario de la rifa: los mismos campos como texto (la descripción vacía es "sin valor"). */
export const raffleFormSchema = z.object({
  nombre: raffleNameSchema,
  descripcion: raffleDescriptionSchema,
  fecha: dateSchema,
});

export const prizeNameSchema = z
  .string({ message: PRIZE_NAME_MESSAGE })
  .trim()
  .min(2, { message: PRIZE_NAME_MESSAGE })
  .max(120, { message: PRIZE_NAME_MESSAGE });

export const prizeQuantitySchema = z
  .number({ message: PRIZE_QUANTITY_MESSAGE })
  .int({ message: PRIZE_QUANTITY_MESSAGE })
  .min(1, { message: PRIZE_QUANTITY_MESSAGE })
  .max(PRIZE_MAX_QUANTITY, { message: PRIZE_QUANTITY_MESSAGE });

/** Body de POST /api/rifas/:rifaId/premios y (parcial) de PATCH /api/premios/:premioId. */
export const prizeBodySchema = z.object({ nombre: prizeNameSchema, cantidad: prizeQuantitySchema });

/** Formulario de premio: la cantidad se escribe (y queda) como texto; al mandar se pasa a entero. */
export const prizeFormSchema = z.object({
  nombre: prizeNameSchema,
  cantidad: z
    .string()
    .trim()
    .regex(/^\d+$/, { message: PRIZE_QUANTITY_MESSAGE })
    .refine((value) => Number(value) >= 1 && Number(value) <= PRIZE_MAX_QUANTITY, {
      message: PRIZE_QUANTITY_MESSAGE,
    }),
});

/** Body de PUT /api/rifas/:rifaId/premios/orden: exactamente los premios de la rifa. */
export const prizeOrderBodySchema = z.object({ premioIds: z.array(z.uuid()) });

/** Body de PUT /api/rifas/:rifaId/estado */
export const raffleStateBodySchema = z.object({ estado: raffleStateSchema });

export const raffleSchema = z.object({
  id: z.uuid(),
  nombre: z.string(),
  descripcion: z.string().nullable(),
  fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  estado: raffleStateSchema,
  premios: z.number().int().min(0),
  lugares: z.number().int().min(0),
});

export const prizeSchema = z.object({
  id: z.uuid(),
  nombre: z.string(),
  cantidad: z.number().int().min(1),
  orden: z.number().int().min(1),
  fotoUrl: z.string().nullable(),
});

/** `data` de GET /api/eventos/:eventoId/rifas */
export const rafflesDataSchema = z.object({ rifas: z.array(raffleSchema) });
/** `data` de POST /api/eventos/:eventoId/rifas, PATCH /api/rifas/:rifaId y PUT .../estado */
export const raffleDataSchema = z.object({ rifa: raffleSchema });

/** `data` de GET /api/rifas/:rifaId */
export const raffleDetailDataSchema = z.object({
  rifa: raffleSchema,
  evento: z.object({
    id: z.uuid(),
    nombre: z.string(),
    fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    slug: z.string(),
  }),
  premios: z.array(prizeSchema),
  resumen: z.object({
    premios: z.number().int().min(0),
    lugares: z.number().int().min(0),
    elegibles: z.number().int().min(0),
  }),
});

/** `data` de POST /api/rifas/:rifaId/premios, PATCH /api/premios/:premioId y PUT/DELETE .../foto */
export const prizeDataSchema = z.object({ premio: prizeSchema });

/** Search params de `/admin/rifas` (propios del frontend): el evento elegido. */
export const rifasSearchSchema = z.object({
  evento: z.uuid().optional().catch(undefined),
});
