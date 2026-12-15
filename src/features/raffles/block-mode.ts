import { pluralize } from '@/lib/format';
import { FIVE_BY_FIVE } from '@/schemas/raffles/raffles.schema';
import type { ModoBloque } from '@/types/raffles/raffles.type';

/** Cuántas tiradas tiene un bloque de `places` lugares en cada modo. */
export function roundsOf(modo: ModoBloque, places: number): number {
  if (modo === 'completo') return places > 0 ? 1 : 0;
  if (modo === 'uno-a-uno') return places;
  return Math.ceil(places / FIVE_BY_FIVE);
}

/** Lo que explica el selector de un bloque pendiente. */
export function modeHint(modo: ModoBloque, places: number): string {
  if (modo === 'completo') return 'Se sortea todo de una vez, con el bombo.';
  if (modo === 'uno-a-uno') {
    return `Cada tirada saca un premio, con el rodillo · ${pluralize(places, 'tirada', 'tiradas')}.`;
  }
  const last = places % FIVE_BY_FIVE;
  const rounds = pluralize(roundsOf(modo, places), 'tirada', 'tiradas');
  return `Cada tirada saca 5 premios, con 5 filas de rodillos · ${rounds}${last > 0 ? ` (la última de ${last})` : ''}.`;
}
