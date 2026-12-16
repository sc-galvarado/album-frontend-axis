import { FIVE_BY_FIVE } from '@/schemas/raffles/raffles.schema';
import type {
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

/**
 * El juego del bloque y cuántos premios tiene, sin decir cuáles: `Sorteo completo · 10 premios`,
 * `Sorteo 1 a 1 · 10 premios` o `Sorteo 5 a 5 · 17 premios, de a 5`. Los premios no se ven antes
 * de su ganador.
 */
export function blockSummary(block: BloqueTombola): string {
  const count = blockPrizeCount(block);
  const premios = `${count} ${count === 1 ? 'premio' : 'premios'}`;
  if (block.modo === 'cinco-a-cinco') return `Sorteo 5 a 5 · ${premios}, de a ${FIVE_BY_FIVE}`;
  if (block.modo === 'uno-a-uno') return `Sorteo 1 a 1 · ${premios}`;
  return `Sorteo completo · ${premios}`;
}

/** ¿Hay que anunciar el bloque? Pendiente y sin ganadores (uno a medias ya se anunció). */
export function needsAnnounce(block: BloqueTombola | undefined): block is BloqueTombola {
  return !!block && block.estado === 'pendiente' && block.ganadores.length === 0;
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
