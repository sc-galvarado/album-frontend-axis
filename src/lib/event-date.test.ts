import { describe, expect, it } from 'vitest';

import {
  dateBlockParts,
  isPastDate,
  pickDefaultEvent,
  splitEvents,
  todayIso,
} from '@/lib/event-date';
import type { Evento } from '@/types/events/events.type';

function ev(id: string, eventDate: string): Evento {
  return {
    id,
    name: id,
    description: null,
    eventDate,
    slug: id,
    url: `http://x/evento/${id}`,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    finalizadoEn: null,
  };
}

describe('todayIso', () => {
  it('usa la fecha local', () => {
    expect(todayIso(new Date(2026, 11, 9, 23, 59))).toBe('2026-12-09');
    expect(todayIso(new Date(2027, 0, 5, 0, 1))).toBe('2027-01-05');
  });
});

describe('isPastDate', () => {
  it('hoy no es pasado; ayer sí; un texto incompleto no', () => {
    expect(isPastDate('2026-12-09', '2026-12-09')).toBe(false);
    expect(isPastDate('2026-12-08', '2026-12-09')).toBe(true);
    expect(isPastDate('2026-12', '2026-12-09')).toBe(false);
    expect(isPastDate('', '2026-12-09')).toBe(false);
  });
});

describe('splitEvents', () => {
  const today = '2026-12-09';

  it('hoy cuenta como próximo; próximos ascendente, anteriores descendente', () => {
    const { proximos, anteriores } = splitEvents(
      [
        ev('a', '2026-12-20'),
        ev('b', '2026-12-09'),
        ev('c', '2026-10-04'),
        ev('d', '2026-12-08'),
        ev('e', '2027-01-15'),
      ],
      today,
    );
    expect(proximos.map((e) => e.id)).toEqual(['b', 'a', 'e']);
    expect(anteriores.map((e) => e.id)).toEqual(['d', 'c']);
  });

  it('una sección sin eventos queda vacía', () => {
    expect(splitEvents([ev('a', '2026-12-20')], today).anteriores).toEqual([]);
    expect(splitEvents([ev('a', '2026-01-01')], today).proximos).toEqual([]);
  });
});

describe('dateBlockParts', () => {
  it('muestra el año solo si no es el actual', () => {
    expect(dateBlockParts('2026-12-04', '2026-12-09')).toEqual({
      day: '4',
      month: 'DIC',
      year: null,
    });
    expect(dateBlockParts('2027-03-15', '2026-12-09')).toEqual({
      day: '15',
      month: 'MAR',
      year: '2027',
    });
    expect(dateBlockParts('2025-01-31', '2026-12-09').year).toBe('2025');
  });
});

describe('pickDefaultEvent', () => {
  const today = '2026-12-09';

  it('elige el próximo más cercano (hoy cuenta)', () => {
    const eventos = [ev('lejos', '2027-03-01'), ev('hoy', '2026-12-09'), ev('viejo', '2026-01-01')];
    expect(pickDefaultEvent(eventos, today)?.id).toBe('hoy');
    expect(
      pickDefaultEvent([ev('lejos', '2027-03-01'), ev('cerca', '2026-12-20')], today)?.id,
    ).toBe('cerca');
  });

  it('sin próximos, elige el anterior más reciente', () => {
    const eventos = [ev('a', '2026-01-01'), ev('b', '2026-11-30'), ev('c', '2026-06-01')];
    expect(pickDefaultEvent(eventos, today)?.id).toBe('b');
  });

  it('sin eventos no elige ninguno', () => {
    expect(pickDefaultEvent([], today)).toBeUndefined();
  });
});
