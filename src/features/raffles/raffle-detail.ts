import type { Bloque, Lugar, SorteoDetalle } from '@/types/raffles/raffles.type';

/**
 * Cambios que se ven al instante en el detalle del sorteo (optimistas), antes de que conteste el
 * servidor. Son funciones puras: devuelven un detalle nuevo y no tocan el recibido.
 */

/** Los lugares van agrupados por premio, en el orden del inventario (igual que los manda el servidor). */
function byInventory(detail: SorteoDetalle, slots: Lugar[]): Lugar[] {
  const position = new Map(detail.premios.map((premio, index) => [premio.id, index]));
  return slots
    .map((slot, index) => ({ slot, index }))
    .sort(
      (a, b) =>
        (position.get(a.slot.premioId) ?? 0) - (position.get(b.slot.premioId) ?? 0) ||
        a.index - b.index,
    )
    .map(({ slot }) => slot);
}

/** Dónde está un lugar: el id del bloque o `null` si está sin asignar. `undefined`: no existe. */
export function findSlotBlock(detail: SorteoDetalle, slotId: string): string | null | undefined {
  if (detail.sinAsignar.some((slot) => slot.id === slotId)) return null;
  return detail.bloques.find((block) => block.lugares.some((slot) => slot.id === slotId))?.id;
}

/** Mueve un lugar a un bloque pendiente o a sin asignar (`null`). */
export function moveSlotInDetail(
  detail: SorteoDetalle,
  slotId: string,
  targetBlockId: string | null,
): SorteoDetalle {
  const slot =
    detail.sinAsignar.find((item) => item.id === slotId) ??
    detail.bloques.flatMap((block) => block.lugares).find((item) => item.id === slotId);
  if (!slot) return detail;
  const wasFree = detail.sinAsignar.some((item) => item.id === slotId);
  const becomesFree = targetBlockId === null;

  const bloques = detail.bloques.map((block): Bloque => {
    const without = block.lugares.filter((item) => item.id !== slotId);
    const lugares = block.id === targetBlockId ? byInventory(detail, [...without, slot]) : without;
    return { ...block, lugares };
  });
  const rest = detail.sinAsignar.filter((item) => item.id !== slotId);
  const sinAsignar = becomesFree ? byInventory(detail, [...rest, slot]) : rest;

  const delta = wasFree === becomesFree ? 0 : becomesFree ? -1 : 1; // lugares en bloques de ese premio
  return {
    ...detail,
    bloques,
    sinAsignar,
    premios: detail.premios.map((premio) =>
      premio.id === slot.premioId
        ? { ...premio, enBloques: premio.enBloques + delta, libres: premio.libres - delta }
        : premio,
    ),
    resumen: { ...detail.resumen, sinAsignar: sinAsignar.length },
  };
}

/** Pone los bloques pendientes en el orden dado, después de los sorteados, y renumera. */
export function reorderBlocksInDetail(detail: SorteoDetalle, pendingIds: string[]): SorteoDetalle {
  const drawn = detail.bloques.filter((block) => block.estado === 'sorteado');
  const byId = new Map(detail.bloques.map((block) => [block.id, block]));
  const pending = pendingIds.flatMap((id) => byId.get(id) ?? []);
  let nextMarked = false;
  const bloques = [...drawn, ...pending].map((block, index): Bloque => {
    const siguiente = !nextMarked && block.estado === 'pendiente';
    if (siguiente) nextMarked = true;
    return { ...block, numero: index + 1, siguiente };
  });
  return { ...detail, bloques };
}
