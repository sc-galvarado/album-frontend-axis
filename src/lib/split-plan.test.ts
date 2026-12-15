import { describe, expect, it } from 'vitest';

import { describePlan, parseStepSize, planCascade } from '@/features/raffles/split-plan';

describe('planCascade (los mismos ejemplos que el backend)', () => {
  it('57 con [10 completo, 5 5 a 5] y sobrantes 1 a 1 → 10, 10, 10, 10, 10, 5 y 2', () => {
    const plan = planCascade(
      57,
      [
        { tamano: 10, modo: 'completo' },
        { tamano: 5, modo: 'cinco-a-cinco' },
      ],
      'uno-a-uno',
    );
    expect(plan.grupos).toEqual([
      { tamano: 10, modo: 'completo', cantidad: 5 },
      { tamano: 5, modo: 'cinco-a-cinco', cantidad: 1 },
      { tamano: 2, modo: 'uno-a-uno', cantidad: 1 },
    ]);
    expect(plan.bloques).toBe(7);
    expect(plan.sobrante).toBe(2);
    expect(describePlan(plan)).toBe(
      'Salen 7 bloques: 5 de 10 (Completo), 1 de 5 (5 a 5), 1 de 2 (1 a 1).',
    );
  });

  it('7 con [10 completo] y sobrantes completo → un bloque de 7', () => {
    const plan = planCascade(7, [{ tamano: 10, modo: 'completo' }], 'completo');
    expect(plan.escalones).toEqual([{ tamano: 10, modo: 'completo', cantidad: 0 }]);
    expect(plan.grupos).toEqual([{ tamano: 7, modo: 'completo', cantidad: 1 }]);
    expect(describePlan(plan)).toBe('Salen 1 bloque: 1 de 7 (Completo).');
  });

  it('6 con [3 1 a 1] y sobrantes completo → 3 y 3, sin bloque de sobrantes', () => {
    const plan = planCascade(6, [{ tamano: 3, modo: 'uno-a-uno' }], 'completo');
    expect(plan.grupos).toEqual([{ tamano: 3, modo: 'uno-a-uno', cantidad: 2 }]);
    expect(plan.sobrante).toBe(0);
    expect(describePlan(plan)).toBe('Salen 2 bloques: 2 de 3 (1 a 1).');
  });

  it('sin lugares no sale ningún bloque', () => {
    const plan = planCascade(0, [{ tamano: 10, modo: 'completo' }], 'completo');
    expect(plan.bloques).toBe(0);
    expect(describePlan(plan)).toBe('No hay premios para repartir.');
  });
});

describe('parseStepSize', () => {
  it('acepta enteros de 1 a 100 y rechaza el resto', () => {
    expect(parseStepSize(' 10 ')).toBe(10);
    expect(parseStepSize('100')).toBe(100);
    for (const bad of ['', '0', '101', '3.5', '-2', 'abc', '1e2']) {
      expect(parseStepSize(bad)).toBeNull();
    }
  });
});
