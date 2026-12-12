import type { z } from 'zod';

import type {
  annulDataSchema,
  blockSchema,
  drawBlockSchema,
  drawResultDataSchema,
  drawScreenDataSchema,
  eventWinnerSchema,
  eventWinnersDataSchema,
  prizeBodySchema,
  prizeDataSchema,
  prizeFormSchema,
  prizeSchema,
  raffleBodySchema,
  raffleDetailDataSchema,
  raffleFormSchema,
  rafflePatchBodySchema,
  raffleSchema,
  raffleStateSchema,
  rafflesDataSchema,
  resultBlockSchema,
  resultsDataSchema,
  resultWinnerSchema,
  slotSchema,
  winnerSchema,
} from '@/schemas/raffles/raffles.schema';

export type Rifa = z.infer<typeof raffleSchema>;
export type RifaEstado = z.infer<typeof raffleStateSchema>;
export type RifasData = z.infer<typeof rafflesDataSchema>;
export type RifaDetalle = z.infer<typeof raffleDetailDataSchema>;
export type RifaBody = z.infer<typeof raffleBodySchema>;
export type RifaPatchBody = z.infer<typeof rafflePatchBodySchema>;
export type RifaFormValues = z.input<typeof raffleFormSchema>;
export type RifaFormOutput = z.output<typeof raffleFormSchema>;

export type Premio = z.infer<typeof prizeSchema>;
export type Lugar = z.infer<typeof slotSchema>;
export type Bloque = z.infer<typeof blockSchema>;
export type PremioData = z.infer<typeof prizeDataSchema>;
export type PremioBody = z.infer<typeof prizeBodySchema>;
export type PremioFormValues = z.input<typeof prizeFormSchema>;
export type PremioFormOutput = z.output<typeof prizeFormSchema>;

export type Ganador = z.infer<typeof winnerSchema>;
export type BloqueSorteo = z.infer<typeof drawBlockSchema>;
export type PantallaSorteo = z.infer<typeof drawScreenDataSchema>;
export type ResultadoSorteo = z.infer<typeof drawResultDataSchema>;

export type AnulacionSorteo = z.infer<typeof annulDataSchema>;
export type GanadorResultado = z.infer<typeof resultWinnerSchema>;
export type BloqueResultado = z.infer<typeof resultBlockSchema>;
export type ResultadosRifa = z.infer<typeof resultsDataSchema>;
export type GanadorEvento = z.infer<typeof eventWinnerSchema>;
export type GanadoresEvento = z.infer<typeof eventWinnersDataSchema>;
