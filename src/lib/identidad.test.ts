import { describe, expect, it } from 'vitest';

import { filterIdentidad, filterName, firstName } from '@/lib/identidad';

describe('filterIdentidad', () => {
  it.each([
    ['', ''],
    ['0801199704643', '0801199704643'],
    ['0801-1997-04643', '0801-1997-04643'],
    ['01-2507-2005-00044', '01-2507-2005-00044'],
    ['ab-123', 'ab-123'],
  ])('lo permitido queda como se escribió: %s', (value, expected) => {
    expect(filterIdentidad(value)).toBe(expected);
  });

  it('no agrega ni mueve guiones', () => {
    expect(filterIdentidad('08011997')).toBe('08011997');
    expect(filterIdentidad('080-11997-04643')).toBe('080-11997-04643');
  });

  it('quita lo que no es letra, dígito o guion (espacios, símbolos, tildes)', () => {
    expect(filterIdentidad(' 0801 1997 04643 ')).toBe('0801199704643');
    expect(filterIdentidad('A#1_2.3ñ')).toBe('A123');
  });

  it('no deja más de 30 caracteres', () => {
    expect(filterIdentidad('1'.repeat(40))).toBe('1'.repeat(30));
  });
});

describe('firstName', () => {
  it.each([
    ['María López', 'María'],
    ['  Ana  ', 'Ana'],
    ['', ''],
  ])('%s → %s', (name, expected) => {
    expect(firstName(name)).toBe(expected);
  });
});

describe('filterName', () => {
  it.each([
    ['Ana Torres', 'Ana Torres'],
    ['José Ñúñez Güell', 'José Ñúñez Güell'],
    ['Ana2 Torres!', 'Ana Torres'],
    ['María_López@3', 'MaríaLópez'],
    ['123-456', ''],
  ])('%s → %s', (value, expected) => {
    expect(filterName(value)).toBe(expected);
  });
});
