import { FIVE_BY_FIVE } from '@/schemas/raffles/raffles.schema';
import type {
  AnulacionSorteo,
  BloqueTombola,
  PantallaTombola,
  ResultadoSorteo,
  TiradaSiguiente,
} from '@/types/raffles/raffles.type';

/** El bloque que queda elegido al abrir: el siguiente pendiente (o el primero si no hay). */
export function initialSelection(data: PantallaTombola): string | null {
  return (
    data.bloques.find((block) => block.siguiente)?.id ??
    data.bloques.find((block) => block.estado === 'pendiente')?.id ??
    data.bloques[0]?.id ??
    null
  );
}

/** Cuántos premios (lugares) tiene el bloque. */
export function blockPrizeCount(block: BloqueTombola): number {
  return block.estado === 'sorteado'
    ? block.ganadores.length
    : block.premios.reduce((sum, premio) => sum + premio.cantidad, 0);
}

/** `Termo ×2 · Smart TV`: los premios del bloque agrupados, en el orden del inventario. */
export function summarizePrizes(block: BloqueTombola): string {
  const source =
    block.estado === 'sorteado' && block.ganadores.length > 0
      ? groupWinnerPrizes(block)
      : block.premios.map((premio) => ({ nombre: premio.nombre, cantidad: premio.cantidad }));
  return source
    .map((premio) => (premio.cantidad > 1 ? `${premio.nombre} ×${premio.cantidad}` : premio.nombre))
    .join(' · ');
}

function groupWinnerPrizes(block: BloqueTombola): Array<{ nombre: string; cantidad: number }> {
  const counts = new Map<string, { nombre: string; cantidad: number }>();
  for (const premio of block.premios)
    counts.set(premio.premioId, { nombre: premio.nombre, cantidad: 0 });
  for (const winner of block.ganadores) {
    const entry = counts.get(winner.premio.id) ?? { nombre: winner.premio.nombre, cantidad: 0 };
    entry.cantidad += 1;
    counts.set(winner.premio.id, entry);
  }
  return [...counts.values()].filter((entry) => entry.cantidad > 0);
}

/**
 * Pone el resultado de un sorteo en la pantalla cargada (el bloque pasa a sorteado, con sus
 * ganadores) y recalcula las cifras, sin esperar a volver a pedirla.
 */
export function applyDrawResult(data: PantallaTombola, result: ResultadoSorteo): PantallaTombola {
  const count = result.ganadores.length;
  let firstPendingSeen = false;
  const bloques = data.bloques.map((block): BloqueTombola => {
    const updated: BloqueTombola =
      block.id === result.bloque.id
        ? {
            ...block,
            estado: 'sorteado',
            sorteadoEn: result.bloque.sorteadoEn,
            ganadores: result.ganadores,
          }
        : block;
    const siguiente = updated.estado === 'pendiente' && !firstPendingSeen;
    if (updated.estado === 'pendiente') firstPendingSeen = true;
    return { ...updated, siguiente };
  });
  return {
    ...data,
    bloques,
    elegibles: result.elegibles,
    ganadoresTotal: data.ganadoresTotal + count,
    premiosPorSortear: Math.max(0, data.premiosPorSortear - count),
  };
}

/** Un bloque 1 a 1 o 5 a 5 con ganadores y lugares sin ganador. */
export function isInProgress(block: BloqueTombola): boolean {
  return block.modo !== 'completo' && block.estado === 'pendiente' && block.ganadores.length > 0;
}

/**
 * La tirada que sigue de un bloque 5 a 5 sin terminar: la del backend (`siguienteTirada`) o, si no
 * vino, la que sale de sus lugares y ganadores. `null` en los demás modos o si ya terminó.
 */
export function roundOf(block: BloqueTombola): TiradaSiguiente | null {
  if (block.modo !== 'cinco-a-cinco' || block.estado === 'sorteado') return null;
  if (block.siguienteTirada) return block.siguienteTirada;
  const places = blockPrizeCount(block);
  const left = places - block.ganadores.length;
  if (left <= 0) return null;
  return {
    numero: Math.floor(block.ganadores.length / FIVE_BY_FIVE) + 1,
    total: Math.ceil(places / FIVE_BY_FIVE),
    cantidad: Math.min(FIVE_BY_FIVE, left),
  };
}

/**
 * Pone una tirada 1 a 1 o 5 a 5 en la pantalla cargada: suma los ganadores al bloque (que pasa a
 * sorteado con la última) y recalcula las cifras. El próximo premio de un 1 a 1 se desconoce hasta
 * volver a pedir la pantalla; la próxima tirada de un 5 a 5 sale de los `restantes`.
 */
export function applyRoundResult(data: PantallaTombola, result: ResultadoSorteo): PantallaTombola {
  const count = result.ganadores.length;
  let firstPendingSeen = false;
  const bloques = data.bloques.map((block): BloqueTombola => {
    const updated: BloqueTombola =
      block.id === result.bloque.id
        ? {
            ...block,
            estado: result.terminado ? 'sorteado' : 'pendiente',
            sorteadoEn: result.terminado ? result.bloque.sorteadoEn : null,
            siguientePremio: null,
            siguienteTirada: nextRoundAfter(block, result),
            ganadores: [...block.ganadores, ...result.ganadores],
          }
        : block;
    const siguiente = updated.estado === 'pendiente' && !firstPendingSeen;
    if (updated.estado === 'pendiente') firstPendingSeen = true;
    return { ...updated, siguiente };
  });
  return {
    ...data,
    bloques,
    elegibles: result.elegibles,
    ganadoresTotal: data.ganadoresTotal + count,
    premiosPorSortear: Math.max(0, data.premiosPorSortear - count),
  };
}

function nextRoundAfter(block: BloqueTombola, result: ResultadoSorteo): TiradaSiguiente | null {
  if (block.modo !== 'cinco-a-cinco' || result.terminado || !block.siguienteTirada) return null;
  const restantes = result.restantes ?? 0;
  if (restantes <= 0) return null;
  return {
    numero: block.siguienteTirada.numero + 1,
    total: block.siguienteTirada.total,
    cantidad: Math.min(FIVE_BY_FIVE, restantes),
  };
}

/** El siguiente bloque pendiente (el que se va a sortear), o `null` si no queda ninguno. */
export function nextPendingId(data: PantallaTombola): string | null {
  return data.bloques.find((block) => block.estado === 'pendiente')?.id ?? null;
}

/**
 * Pone la anulación de un sorteo en la pantalla cargada (el bloque vuelve a pendiente, sin
 * ganadores) y recalcula las cifras, sin esperar a volver a pedirla.
 */
export function applyAnnul(data: PantallaTombola, result: AnulacionSorteo): PantallaTombola {
  const annulled = data.bloques.find((block) => block.id === result.bloque.id);
  const count = annulled?.ganadores.length ?? 0;
  let firstPendingSeen = false;
  const bloques = data.bloques.map((block): BloqueTombola => {
    const updated: BloqueTombola =
      block.id === result.bloque.id
        ? {
            ...block,
            estado: 'pendiente',
            sorteadoEn: null,
            siguientePremio: null,
            siguienteTirada: null,
            ganadores: [],
          }
        : block;
    const siguiente = updated.estado === 'pendiente' && !firstPendingSeen;
    if (updated.estado === 'pendiente') firstPendingSeen = true;
    return { ...updated, siguiente };
  });
  return {
    ...data,
    bloques,
    elegibles: result.elegibles,
    ganadoresTotal: Math.max(0, data.ganadoresTotal - count),
    premiosPorSortear: data.premiosPorSortear + count,
  };
}
