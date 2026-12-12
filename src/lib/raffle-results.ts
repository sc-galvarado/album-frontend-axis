import type { GanadorEvento } from '@/types/raffles/raffles.type';

/** El enlace de descarga del CSV de resultados (un enlace normal: la cookie va sola). */
export function resultsCsvUrl(raffleId: string): string {
  return `/api/sorteos/${encodeURIComponent(raffleId)}/resultados.csv`;
}

/** `Sorteo de cierre · Bloque 2`: dónde ganó un participante. */
export function winnerDetail(ganador: GanadorEvento): string {
  return `${ganador.sorteo.nombre} · Bloque ${ganador.bloque.numero}`;
}
