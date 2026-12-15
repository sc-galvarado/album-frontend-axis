import { BLOCK_MODE_LABELS, BLOCK_SIZE_MAX } from '@/schemas/raffles/raffles.schema';
import type { ModoBloque } from '@/types/raffles/raffles.type';

/** Un escalón del formulario: el tamaño se escribe como texto y puede estar mal. */
export interface StepDraft {
  tamano: string;
  modo: ModoBloque;
}

/** Los bloques que salen de un escalón (o de los sobrantes). */
export interface PlanGroup {
  /** Tamaño de cada bloque del grupo. */
  tamano: number;
  modo: ModoBloque;
  /** Cuántos bloques salen. */
  cantidad: number;
}

export interface SplitPlan {
  /** Un grupo por escalón válido, en orden (con `cantidad: 0` si no alcanza para uno). */
  escalones: PlanGroup[];
  /** Los lugares que quedan para el último bloque; `0` si no sobra nada. */
  sobrante: number;
  /** Todos los bloques que salen, en orden: los escalones y, al final, el de los sobrantes. */
  grupos: PlanGroup[];
  bloques: number;
}

/** Tamaño entero de 1 a 100 (como texto escrito por el Admin), o `null` si no vale. */
export function parseStepSize(value: string): number | null {
  const text = value.trim();
  if (!/^\d+$/.test(text)) return null;
  const size = Number(text);
  return size >= 1 && size <= BLOCK_SIZE_MAX ? size : null;
}

/**
 * El mismo algoritmo que el backend: cada escalón, en orden, arma bloques de `tamano` mientras
 * queden al menos `tamano` lugares; lo que queda forma un último bloque con el modo de los
 * sobrantes. La fuente de verdad es la respuesta del backend: esto solo es la vista previa.
 */
export function planCascade(
  places: number,
  steps: ReadonlyArray<{ tamano: number | null; modo: ModoBloque }>,
  sobrantes: ModoBloque,
): SplitPlan {
  let left = Math.max(0, places);
  const escalones: PlanGroup[] = [];
  for (const step of steps) {
    if (step.tamano === null) {
      escalones.push({ tamano: 0, modo: step.modo, cantidad: 0 });
      continue;
    }
    const cantidad = Math.floor(left / step.tamano);
    left -= cantidad * step.tamano;
    escalones.push({ tamano: step.tamano, modo: step.modo, cantidad });
  }
  const grupos = escalones.filter((group) => group.cantidad > 0);
  if (left > 0) grupos.push({ tamano: left, modo: sobrantes, cantidad: 1 });
  return {
    escalones,
    sobrante: left,
    grupos,
    bloques: grupos.reduce((sum, group) => sum + group.cantidad, 0),
  };
}

/** `Salen 7 bloques: 5 de 10 (Completo), 1 de 5 (5 a 5), 1 de 2 (1 a 1).` */
export function describePlan(plan: SplitPlan): string {
  if (plan.bloques === 0) return 'No hay premios para repartir.';
  const parts = plan.grupos.map(
    (group) => `${group.cantidad} de ${group.tamano} (${BLOCK_MODE_LABELS[group.modo]})`,
  );
  return `Salen ${plan.bloques} ${plan.bloques === 1 ? 'bloque' : 'bloques'}: ${parts.join(', ')}.`;
}
