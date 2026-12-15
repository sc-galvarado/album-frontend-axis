/**
 * Esquemas de sorteos e inventario (módulo Raffles), armados a partir de
 * `album-backend/docs/prompts/feature-4-fase-1-sorteos.md`; el contrato "Feature 4, fase 1: sorteos e
 * inventario" de `docs/api/contratos.md` es la fuente. Si cambia, se actualiza esta copia y los
 * mocks de src/mocks/handlers/raffles.handlers.ts.
 */
import { z } from 'zod';

export const RAFFLE_STATES = ['borrador', 'abierto', 'cerrado'] as const;
export const raffleStateSchema = z.enum(RAFFLE_STATES);

export const RAFFLE_STATE_LABELS: Record<(typeof RAFFLE_STATES)[number], string> = {
  borrador: 'Borrador',
  abierto: 'Abierto',
  cerrado: 'Cerrado',
};

export const RAFFLE_NAME_MESSAGE = 'Escribí el nombre del sorteo (3 a 120 caracteres).';
export const RAFFLE_DATE_MESSAGE = 'Elegí la fecha del sorteo.';
export const PRIZE_NAME_MESSAGE = 'Escribí el nombre del premio (2 a 120 caracteres).';
export const PRIZE_QUANTITY_MESSAGE = 'La cantidad tiene que ser un número entero entre 1 y 1000.';
export const PRIZE_MAX_QUANTITY = 1000;
export const PRIZE_ORDER_MESSAGE = 'Mandá exactamente los premios del sorteo, sin repetir ninguno.';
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

/** Body de POST /api/eventos/:eventoId/sorteos (`descripcion` y `fecha` opcionales). */
export const raffleBodySchema = z.object({
  nombre: raffleNameSchema,
  descripcion: raffleDescriptionSchema.optional(),
  fecha: dateSchema.optional(),
});

/** Body de PATCH /api/sorteos/:sorteoId (al menos un campo). */
export const rafflePatchBodySchema = raffleBodySchema
  .partial()
  .extend({ descripcion: raffleDescriptionSchema.nullable().optional() });

/** Formulario del sorteo: los mismos campos como texto (la descripción vacía es "sin valor"). */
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

/** Body de POST /api/sorteos/:sorteoId/premios y (parcial) de PATCH /api/premios/:premioId. */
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

/** Body de PUT /api/sorteos/:sorteoId/premios/orden: exactamente los premios del sorteo. */
export const prizeOrderBodySchema = z.object({ premioIds: z.array(z.uuid()) });

/** Body de PUT /api/sorteos/:sorteoId/estado */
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
  /** Lugares del premio que están en un bloque y los que no (`enBloques + libres = cantidad`). */
  enBloques: z.number().int().min(0),
  libres: z.number().int().min(0),
});

/** `data` de GET /api/eventos/:eventoId/sorteos */
export const rafflesDataSchema = z.object({ sorteos: z.array(raffleSchema) });
/** `data` de POST /api/eventos/:eventoId/sorteos, PATCH /api/sorteos/:sorteoId y PUT .../estado */
export const raffleDataSchema = z.object({ sorteo: raffleSchema });

export const BLOCK_STATES = ['pendiente', 'sorteado'] as const;
export const BLOCK_SIZE_MAX = 100;
export const BLOCK_SIZE_MESSAGE =
  'El tamaño del bloque tiene que ser un número entero entre 1 y 100.';

/** Un lugar: una unidad de un premio. */
export const slotSchema = z.object({ id: z.uuid(), premioId: z.uuid() });

/** Un ganador, en el orden de salida de la bola (fase 3: sorteo). */
export const winnerSchema = z.object({
  orden: z.number().int().min(1),
  boleto: z.number().int().min(1),
  nombre: z.string(),
  premio: z.object({ id: z.uuid(), nombre: z.string(), fotoUrl: z.string().nullable() }),
});

/** Cómo se sortea un bloque (feature 5, fase 5: reemplaza a `unoAUno`). */
export const BLOCK_MODES = ['completo', 'uno-a-uno', 'cinco-a-cinco'] as const;
export const BLOCK_MODE_MESSAGE = 'Elegí cómo se sortea el bloque.';
export const blockModeSchema = z.enum(BLOCK_MODES, { message: BLOCK_MODE_MESSAGE });
export type BlockMode = z.infer<typeof blockModeSchema>;
export const BLOCK_MODE_LABELS: Record<BlockMode, string> = {
  completo: 'Completo',
  'uno-a-uno': '1 a 1',
  'cinco-a-cinco': '5 a 5',
};
/** Un bloque 5 a 5 saca siempre de a 5 premios por tirada. */
export const FIVE_BY_FIVE = 5;

export const blockSchema = z.object({
  id: z.uuid(),
  numero: z.number().int().min(1),
  estado: z.enum(BLOCK_STATES),
  sorteadoEn: z.string().nullable(),
  lugares: z.array(slotSchema),
  siguiente: z.boolean(),
  modo: blockModeSchema,
  /**
   * En el orden de salida si el bloque está sorteado; `[]` si está pendiente (el panel los muestra
   * como `premio → nombre`). Un bloque 1 a 1 a medias trae los que ya salieron.
   */
  ganadores: z.array(winnerSchema),
});

// --- Agregar premios a un bloque (feature 5, fase 4) -------------------------------------------
// Copia de la sección "Feature 5, fase 4" de `docs/api/contratos.md`.

/** Body de POST /api/bloques/:bloqueId/lugares */
export const addSlotsBodySchema = z.object({
  premios: z
    .array(
      z.object({
        premioId: z.uuid({ message: 'El id del premio no es válido.' }),
        cantidad: z.number().int().min(1).max(500),
      }),
    )
    .min(1)
    .max(100),
});

// --- Bloques 1 a 1 (feature 5, fase 1) ----------------------------------------------------
// Copia de la sección "Feature 5, fase 1: bloques 1 a 1" de `docs/api/contratos.md`.

/** El próximo lugar a sortear de un bloque 1 a 1 no terminado. */
export const nextPrizeSchema = z.object({
  lugarId: z.uuid(),
  premio: z.object({ id: z.uuid(), nombre: z.string(), fotoUrl: z.string().nullable() }),
  /** El número de la tirada (1..total). */
  numero: z.number().int().min(1),
  total: z.number().int().min(1),
});

// --- Bloques 5 a 5, dividir en cascada e importar premios (feature 5, fase 5) -----------------
// Copia de la sección "Feature 5, fase 5: bloques 5 a 5, dividir en cascada e importar premios"
// de `docs/api/contratos.md`.

/** Body de PUT /api/bloques/:bloqueId/modo (reemplaza a `.../uno-a-uno`). */
export const blockModeBodySchema = z.object({ modo: blockModeSchema });

/** La próxima tirada de un bloque 5 a 5 no terminado (no adelanta qué premios salen). */
export const nextRoundSchema = z.object({
  numero: z.number().int().min(1),
  total: z.number().int().min(1),
  /** Cuántos ganadores saca esa tirada: `min(5, lugares sin ganador)`. */
  cantidad: z.number().int().min(1).max(FIVE_BY_FIVE),
});

export const SPLIT_STEPS_MAX = 5;

export const splitStepSchema = z.object({
  tamano: z.number().int().min(1, BLOCK_SIZE_MESSAGE).max(BLOCK_SIZE_MAX, BLOCK_SIZE_MESSAGE),
  modo: blockModeSchema,
});

/** Body de POST /api/sorteos/:sorteoId/bloques/dividir (el body viejo `{ tamano }` ya no se acepta). */
export const splitBodySchema = z.object({
  escalones: z.array(splitStepSchema).min(1).max(SPLIT_STEPS_MAX),
  sobrantes: blockModeSchema,
});

// Importar premios: el navegador lee el Excel y manda las filas crudas (la validación es del backend).
// Una hoja sin encabezados se manda con `filas: []` y el backend la saltea con un aviso.
export const IMPORT_PRIZES_MAX_SHEETS = 200;
export const IMPORT_PRIZES_MAX_ROWS_PER_SHEET = 2_000;
/** Tope de lugares (suma de todas las cantidades) por importación (`IMPORT_MAX_SLOTS` del contrato). */
export const IMPORT_PRIZES_MAX_SLOTS = 10_000;
export const IMPORT_PRIZES_MAX_ROWS = 20_000;

export const importPrizeRowSchema = z.object({
  fila: z.number().int().min(1),
  cantidad: z.union([z.string(), z.number(), z.null()]).optional(),
  descripcion: z.union([z.string(), z.number(), z.null()]).optional(),
});

export const importPrizeSheetSchema = z.object({
  nombre: z.string().min(1).max(255),
  filas: z.array(importPrizeRowSchema).max(IMPORT_PRIZES_MAX_ROWS_PER_SHEET),
});

/** Body de POST /api/sorteos/:sorteoId/premios/importar */
export const importPrizesBodySchema = z.object({
  archivo: z.string().min(1).max(255),
  hojas: z.array(importPrizeSheetSchema).min(1).max(IMPORT_PRIZES_MAX_SHEETS),
});

/** Un error del `400` "Revisá el archivo": `data.errores` (hasta 100, por hoja y fila). */
export const importPrizeErrorSchema = z.object({
  hoja: z.string(),
  fila: z.number().int(),
  campo: z.string(),
  mensaje: z.string(),
});
export const importPrizeErrorsDataSchema = z.object({
  errores: z.array(importPrizeErrorSchema),
  /** El total real de errores (`errores` trae hasta 100). */
  totalErrores: z.number().int().min(0).optional(),
});

/** `data` de GET /api/sorteos/:sorteoId y de cada operación de bloques y lugares. */
export const raffleDetailDataSchema = z.object({
  sorteo: raffleSchema,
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
    bloques: z.number().int().min(0),
    sorteados: z.number().int().min(0),
    sinAsignar: z.number().int().min(0),
  }),
  bloques: z.array(blockSchema),
  sinAsignar: z.array(slotSchema),
});

/** `data` de POST /api/sorteos/:sorteoId/premios, PATCH /api/premios/:premioId y PUT/DELETE .../foto */
export const prizeDataSchema = z.object({ premio: prizeSchema });

/** Search params de `/admin/sorteos` (propios del frontend): el evento elegido. */
export const sorteosSearchSchema = z.object({
  evento: z.uuid().optional().catch(undefined),
});

// --- Sorteo (fase 3) -----------------------------------------------------------------------
// Copia de la sección "Feature 4, fase 3: sorteo" de `docs/api/contratos.md`.

/** Un bloque de la tómbola: los premios van agrupados, en el orden del inventario. */
export const drawBlockSchema = z.object({
  id: z.uuid(),
  numero: z.number().int().min(1),
  estado: z.enum(BLOCK_STATES),
  sorteadoEn: z.string().nullable(),
  siguiente: z.boolean(),
  modo: blockModeSchema,
  /** Solo un bloque 1 a 1 no terminado; `null` en los demás. */
  siguientePremio: nextPrizeSchema.nullable(),
  /** Solo un bloque 5 a 5 no terminado; `null` en los demás. */
  siguienteTirada: nextRoundSchema.nullable(),
  premios: z.array(
    z.object({
      premioId: z.uuid(),
      nombre: z.string(),
      fotoUrl: z.string().nullable(),
      cantidad: z.number().int().min(1),
    }),
  ),
  /** En el orden de salida si está sorteado; `[]` si está pendiente; los que ya salieron en un 1 a 1 a medias. */
  ganadores: z.array(winnerSchema),
});

/** `data` de GET /api/sorteos/:sorteoId/tombola */
export const drawScreenDataSchema = z.object({
  sorteo: z.object({
    id: z.uuid(),
    nombre: z.string(),
    fecha: z.string(),
    estado: raffleStateSchema,
  }),
  evento: z.object({ id: z.uuid(), nombre: z.string() }),
  elegibles: z.number().int().min(0),
  /** El boleto más alto del evento: define cuántos rodillos de dígitos se dibujan. */
  boletoMaximo: z.number().int().min(0),
  premiosPorSortear: z.number().int().min(0),
  ganadoresTotal: z.number().int().min(0),
  bloques: z.array(drawBlockSchema),
});

/** `data` de POST /api/bloques/:bloqueId/sortear (el resultado ya está guardado). */
export const drawResultDataSchema = z.object({
  bloque: z.object({
    id: z.uuid(),
    numero: z.number().int().min(1),
    sorteadoEn: z.string(),
  }),
  ganadores: z.array(winnerSchema),
  /** Los que quedan después del sorteo. */
  elegibles: z.number().int().min(0),
  /** Solo en un bloque 1 a 1 o 5 a 5: `true` con la tirada del último lugar. */
  terminado: z.boolean().optional(),
  /** Solo en un bloque 1 a 1 o 5 a 5: los lugares que quedan por sortear. */
  restantes: z.number().int().min(0).optional(),
});

// --- Resultados y volver a sortear (fase 4) ---------------------------------------------------
// Copia de la sección "Feature 4, fase 4: resultados y volver a sortear" de `docs/api/contratos.md`.

/** `data` de POST /api/bloques/:bloqueId/anular */
export const annulDataSchema = z.object({
  bloque: z.object({ id: z.uuid(), numero: z.number().int().min(1) }),
  /** Los que hay ahora: los ganadores anulados vuelven a ser elegibles. */
  elegibles: z.number().int().min(0),
});

/** Un ganador en los resultados: suma la identidad, que sirve para entregar el premio. */
export const resultWinnerSchema = winnerSchema.extend({ identidad: z.string() });

export const resultBlockSchema = z.object({
  id: z.uuid(),
  numero: z.number().int().min(1),
  /** `null` en un bloque 1 a 1 a medias. */
  sorteadoEn: z.string().nullable(),
  /** `false` en un bloque 1 a 1 a medias. */
  completo: z.boolean(),
  /** Los lugares del bloque (`En curso · 2 de 5`). */
  total: z.number().int().min(1),
  ganadores: z.array(resultWinnerSchema),
});

/** `data` de GET /api/sorteos/:sorteoId/resultados */
export const resultsDataSchema = z.object({
  sorteo: z.object({
    id: z.uuid(),
    nombre: z.string(),
    fecha: z.string(),
    estado: raffleStateSchema,
  }),
  evento: z.object({ id: z.uuid(), nombre: z.string() }),
  totales: z.object({
    premios: z.number().int().min(0),
    sorteados: z.number().int().min(0),
    sinSortear: z.number().int().min(0),
    ganadores: z.number().int().min(0),
  }),
  /** Solo los bloques sorteados, en orden. */
  bloques: z.array(resultBlockSchema),
  /** Los lugares que no están en un bloque sorteado, agrupados por premio. */
  sinSortear: z.array(
    z.object({ premioId: z.uuid(), nombre: z.string(), cantidad: z.number().int().min(1) }),
  ),
});

/** Un ganador de un evento (de cualquiera de sus sorteos): lo usa Participantes. */
export const eventWinnerSchema = z.object({
  eventParticipantId: z.uuid(),
  boleto: z.number().int().min(1),
  nombre: z.string(),
  premio: z.object({ id: z.uuid(), nombre: z.string() }),
  sorteo: z.object({ id: z.uuid(), nombre: z.string() }),
  bloque: z.object({ id: z.uuid(), numero: z.number().int().min(1) }),
  sorteadoEn: z.string(),
});

/** `data` de GET /api/eventos/:eventoId/ganadores */
export const eventWinnersDataSchema = z.object({
  ganadores: z.array(eventWinnerSchema),
  total: z.number().int().min(0),
});
