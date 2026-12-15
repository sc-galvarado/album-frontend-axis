/**
 * Esquemas de la subida de fotos (módulo Photos), copiados de `album-backend/docs/api/contratos.md`,
 * sección "Feature 3, fase 1: subida de fotos" (que copia textual `src/modules/photos/validators.ts`
 * del backend). Si el contrato cambia, se actualiza esta copia (y los mocks de
 * src/mocks/handlers/photos.handlers.ts).
 */
import { z } from 'zod';

export const UPLOAD_ID_MESSAGE = 'El ID de subida no es válido.';
export const DESCRIPTION_MAX = 300;
export const DESCRIPTION_MESSAGE = 'La descripción admite hasta 300 caracteres.';

/** Campo `uploadId` del multipart de POST /api/album/:slug/fotos. */
export const uploadIdSchema = z.uuid({ message: UPLOAD_ID_MESSAGE });

/** Descripción: sin espacios en los extremos, hasta 300 caracteres; vacía se guarda como `null`. */
export const descripcionSchema = z
  .string()
  .trim()
  .max(DESCRIPTION_MAX, { message: DESCRIPTION_MESSAGE })
  .transform((value) => (value === '' ? null : value));

/** Body de PATCH /api/album/:slug/fotos/:fotoId */
export const descripcionBodySchema = z.object({
  descripcion: descripcionSchema.nullable(),
});

/** `data` de GET /api/album/config */
export const albumConfigDataSchema = z.object({
  maxMbPorFoto: z.number().int().min(1),
  formatos: z.array(z.string()),
});

/** La foto de las respuestas (un solo serializador del backend). */
export const fotoSchema = z.object({
  id: z.uuid(),
  descripcion: z.string().nullable(),
  ancho: z.number().int(),
  alto: z.number().int(),
  autor: z.object({ nombre: z.string() }),
  createdAt: z.iso.datetime(),
  urls: z.object({ imagen: z.string(), miniatura: z.string() }),
});

/** `data` de POST /api/album/:slug/fotos (201, o 200 si es un reintento) y de PATCH .../:fotoId */
export const fotoDataSchema = z.object({ foto: fotoSchema });

/*
 * Fase 2: álbum en tiempo real. Copiados de `album-backend/docs/api/contratos.md`, sección
 * "Feature 3, fase 2: álbum en tiempo real" (que copia textual `src/modules/photos/validators.ts`
 * del backend). Si el contrato cambia, se actualiza esta copia y los mocks de
 * src/mocks/handlers/album.handlers.ts.
 */
export const ALBUM_PAGE_LIMIT = 30;

/** `data` de GET /api/album/:slug/fotos */
export const albumPageDataSchema = z.object({
  fotos: z.array(fotoSchema),
  siguienteCursor: z.string().nullable(),
  total: z.number().int().min(0),
  ultimoCambio: z.number().int().min(0),
});

/** `data` de GET /api/fotos/:fotoId */
export const fotoDetalleDataSchema = z.object({
  foto: fotoSchema,
  evento: z.object({
    slug: z.string(),
    name: z.string(),
    eventDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  }),
  anteriorId: z.uuid().nullable(),
  siguienteId: z.uuid().nullable(),
  esMia: z.boolean(),
});

/** Eventos SSE de GET /api/album/:slug/eventos: `foto-nueva`, `foto-actualizada` y `foto-visible`. */
export const albumFotoEventSchema = z.object({ foto: fotoSchema, total: z.number().int().min(0) });
/** `foto-oculta` y `foto-eliminada`. */
export const albumIdEventSchema = z.object({ id: z.uuid(), total: z.number().int().min(0) });
/** `reset`: el servidor no puede reenviar lo perdido; su `id:` es el `ultimoCambio`. */
export const albumResetSchema = z.object({ ultimoCambio: z.number().int().min(0) });

/*
 * Fase 3: moderación (Admin). Armado a partir de `docs/prompts/feature-3-fase-3-moderacion.md` del
 * backend; el contrato "Feature 3, fase 3: moderación y ZIP" de `docs/api/contratos.md` es la
 * fuente (si cambia, se actualiza esta copia y los mocks de moderation.handlers.ts).
 */
export const ADMIN_PAGE_LIMIT = 50;
export const PHOTO_STATES = ['todas', 'visibles', 'ocultas'] as const;

/** La foto como la ve el Admin: la de siempre más si está oculta y el boleto de su autor. */
export const fotoAdminSchema = fotoSchema.extend({
  autor: z.object({ nombre: z.string(), boleto: z.number().int().min(1) }),
  oculta: z.boolean(),
  ocultaEn: z.iso.datetime().nullable(),
});

export const resumenFotosSchema = z.object({
  total: z.number().int().min(0),
  visibles: z.number().int().min(0),
  ocultas: z.number().int().min(0),
});

/** `data` de GET /api/eventos/:eventoId/fotos */
export const fotosAdminDataSchema = z.object({
  fotos: z.array(fotoAdminSchema),
  siguienteCursor: z.string().nullable(),
  resumen: resumenFotosSchema,
  ultimoCambio: z.number().int().min(0),
});

/** Una fila del top de quienes más fotos subieron. */
export const rankingFilaSchema = z.object({
  posicion: z.number().int().min(1),
  participante: z.object({ id: z.string(), nombre: z.string(), boleto: z.number().int().min(1) }),
  visibles: z.number().int().min(0),
  ocultas: z.number().int().min(0),
});

/** `data` de GET /api/eventos/:eventoId/fotos/ranking (el top 10 por fotos visibles). */
export const rankingDataSchema = z.object({ ranking: z.array(rankingFilaSchema) });

/** Body de PUT /api/fotos/:fotoId/visibilidad */
export const visibilidadBodySchema = z.object({ oculta: z.boolean() });

/** `data` de PUT /api/fotos/:fotoId/visibilidad */
export const visibilidadDataSchema = z.object({ foto: fotoAdminSchema });

/** Eventos SSE del Admin (GET /api/eventos/:eventoId/fotos/eventos): `FotoAdmin` y `resumen` (no `total`). */
export const adminFotoEventSchema = z.object({
  foto: fotoAdminSchema,
  resumen: resumenFotosSchema,
});

/** `foto-eliminada` del Admin. */
export const adminIdEventSchema = z.object({ id: z.uuid(), resumen: resumenFotosSchema });

/** Search params de `/admin/eventos/$id/fotos` (propios del frontend, no del contrato): el filtro. */
export const moderacionSearchSchema = z.object({
  estado: z.enum(PHOTO_STATES).optional().catch(undefined),
});

/*
 * Fase 4: presentación. Armado a partir de `docs/prompts/feature-3-fase-4-presentacion.md` del
 * backend; el contrato "Feature 3, fase 4: presentación" de `docs/api/contratos.md` es la fuente
 * (si cambia, se actualiza esta copia y los mocks de presentation.handlers.ts).
 */

/** `data` de GET /api/album/:slug/presentacion y de GET /api/eventos/:eventoId/presentacion. */
export const presentacionDataSchema = z.object({
  evento: z.object({
    slug: z.string(),
    name: z.string(),
    eventDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  }),
  /** Solo las visibles, de la más vieja a la más nueva (como mucho las 2000 más recientes). */
  fotos: z.array(fotoSchema),
  total: z.number().int().min(0),
  ultimoCambio: z.number().int().min(0),
  /** `true` si el evento tiene más fotos visibles que el tope y se devolvieron las más recientes. */
  recortada: z.boolean(),
});
