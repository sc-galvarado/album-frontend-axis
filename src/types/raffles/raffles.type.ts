import type { z } from 'zod';

import type {
  addSlotsBodySchema,
  annulDataSchema,
  blockModeSchema,
  blockSchema,
  drawBlockSchema,
  drawResultDataSchema,
  drawScreenDataSchema,
  eventWinnerSchema,
  eventWinnersDataSchema,
  importPrizeErrorSchema,
  importPrizesBodySchema,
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
  splitBodySchema,
  nextRoundSchema,
  winnerSchema,
} from '@/schemas/raffles/raffles.schema';

export type AgregarLugaresBody = z.infer<typeof addSlotsBodySchema>;
export type Sorteo = z.infer<typeof raffleSchema>;
export type SorteoEstado = z.infer<typeof raffleStateSchema>;
export type SorteosData = z.infer<typeof rafflesDataSchema>;
export type SorteoDetalle = z.infer<typeof raffleDetailDataSchema>;
export type SorteoBody = z.infer<typeof raffleBodySchema>;
export type SorteoPatchBody = z.infer<typeof rafflePatchBodySchema>;
export type SorteoFormValues = z.input<typeof raffleFormSchema>;
export type SorteoFormOutput = z.output<typeof raffleFormSchema>;

export type Premio = z.infer<typeof prizeSchema>;
export type Lugar = z.infer<typeof slotSchema>;
export type Bloque = z.infer<typeof blockSchema>;
export type PremioData = z.infer<typeof prizeDataSchema>;
export type PremioBody = z.infer<typeof prizeBodySchema>;
export type PremioFormValues = z.input<typeof prizeFormSchema>;
export type PremioFormOutput = z.output<typeof prizeFormSchema>;

export type Ganador = z.infer<typeof winnerSchema>;
export type BloqueTombola = z.infer<typeof drawBlockSchema>;
export type PantallaTombola = z.infer<typeof drawScreenDataSchema>;
export type ResultadoSorteo = z.infer<typeof drawResultDataSchema>;

export type AnulacionSorteo = z.infer<typeof annulDataSchema>;
export type GanadorResultado = z.infer<typeof resultWinnerSchema>;
export type BloqueResultado = z.infer<typeof resultBlockSchema>;
export type ResultadosSorteo = z.infer<typeof resultsDataSchema>;
export type GanadorEvento = z.infer<typeof eventWinnerSchema>;
export type GanadoresEvento = z.infer<typeof eventWinnersDataSchema>;

export type ModoBloque = z.infer<typeof blockModeSchema>;
export type TiradaSiguiente = z.infer<typeof nextRoundSchema>;
export type DividirBody = z.infer<typeof splitBodySchema>;
export type ImportarPremiosBody = z.infer<typeof importPrizesBodySchema>;
export type ImportarPremiosError = z.infer<typeof importPrizeErrorSchema>;
