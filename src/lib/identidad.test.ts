import { describe, expect, it } from 'vitest';

import {
  applyIdentidadInput,
  filterIdentidad,
  filterName,
  firstName,
  formatIdentidad,
  formatIdentidadTyping,
  normalizeIdentidad,
} from '@/lib/identidad';
import { identidadSchema } from '@/schemas/participants/participants.schema';

describe('normalizeIdentidad', () => {
  it.each([
    ['0801-1997-04643', '0801199704643'],
    ['0801199704643', '0801199704643'],
    [' 0801 1997 04643 ', '0801199704643'],
    ['01-2507-2005-00044', '012507200500044'],
    ['ab-123', 'AB123'],
    ['', ''],
  ])('%s → %s (sin guiones ni espacios, en mayúsculas)', (value, expected) => {
    expect(normalizeIdentidad(value)).toBe(expected);
  });

  it('el esquema de los bodies valida como el backend y manda la identidad normalizada', () => {
    expect(identidadSchema.parse(' 0801-1997-04643 ')).toBe('0801199704643');
    expect(identidadSchema.parse('ab-12')).toBe('AB12');
    expect(identidadSchema.safeParse('---').success).toBe(false);
    expect(identidadSchema.safeParse('0801 1997').success).toBe(false);
    expect(identidadSchema.safeParse('1'.repeat(31)).success).toBe(false);
  });
});

describe('formatIdentidad', () => {
  it.each([
    ['0801199704643', '0801-1997-04643'],
    ['0801-1997-04643', '0801-1997-04643'],
    ['080-11997-04643', '0801-1997-04643'],
  ])('13 dígitos van como 0000-0000-00000: %s → %s', (value, expected) => {
    expect(formatIdentidad(value)).toBe(expected);
  });

  it.each([
    '080119970464',
    '08011997046431',
    '01-2507-2005-00044',
    'AB123',
    '0801 1997 04643',
    '123',
    '',
  ])('lo demás se muestra tal cual: %s', (value) => {
    expect(formatIdentidad(value)).toBe(value);
  });
});

describe('formatIdentidadTyping', () => {
  it.each([
    ['', ''],
    ['9', '9'],
    ['9494', '9494'],
    ['94946', '9494-6'],
    ['94946513', '9494-6513'],
    ['949465131', '9494-6513-1'],
    ['9494651313993', '9494-6513-13993'],
  ])('solo dígitos: pone los guiones en vivo (%s → %s)', (value, expected) => {
    expect(formatIdentidadTyping(value)).toBe(expected);
  });

  it('acomoda los guiones aunque vengan en otro lado (o pegados con espacios)', () => {
    expect(formatIdentidadTyping('94-94651313993')).toBe('9494-6513-13993');
    expect(formatIdentidadTyping('9494-')).toBe('9494');
    expect(formatIdentidadTyping(' 0801 1997 04643 ')).toBe('0801-1997-04643');
    expect(formatIdentidadTyping('0801-1997-04643')).toBe('0801-1997-04643');
  });

  it('con letras queda como se escribió (solo filtrada)', () => {
    expect(formatIdentidadTyping('ab123-4')).toBe('ab123-4');
    expect(formatIdentidadTyping('AB12345678')).toBe('AB12345678');
    expect(formatIdentidadTyping('A#1_2.3ñ')).toBe('A123');
  });

  it('con más de 13 dígitos queda como se escribió', () => {
    expect(formatIdentidadTyping('01250720050044')).toBe('01250720050044');
    expect(formatIdentidadTyping('01-2507-2005-00044')).toBe('01-2507-2005-00044');
    expect(formatIdentidadTyping('9494-6513-139934')).toBe('9494-6513-139934');
  });

  it('no deja más de 30 caracteres', () => {
    expect(formatIdentidadTyping('1'.repeat(40))).toBe('1'.repeat(30));
  });
});

describe('applyIdentidadInput', () => {
  it('al escribir, el cursor queda después del dígito escrito (también si se agrega un guion)', () => {
    expect(applyIdentidadInput('9494', '94946', 5)).toEqual({ value: '9494-6', caret: 6 });
    expect(applyIdentidadInput('', '9', 1)).toEqual({ value: '9', caret: 1 });
  });

  it('al escribir en el medio, el cursor no salta al final', () => {
    // "94|94-6513" + "1" → "941|9-4651-3"
    expect(applyIdentidadInput('9494-6513', '94194-6513', 3)).toEqual({
      value: '9419-4651-3',
      caret: 3,
    });
  });

  it('Retroceso sobre un guion borra el dígito de atrás', () => {
    // "9494-|6" → "949|6"
    expect(applyIdentidadInput('9494-6', '94946', 4)).toEqual({ value: '9496', caret: 3 });
    expect(applyIdentidadInput('9494-6513-1', '9494-65131', 9)).toEqual({
      value: '9494-6511',
      caret: 8,
    });
  });

  it('Suprimir sobre un guion borra el dígito de adelante', () => {
    // "9494|-65" → "9494|-5"
    expect(applyIdentidadInput('9494-65', '949465', 4, 'forward')).toEqual({
      value: '9494-5',
      caret: 4,
    });
  });

  it('borrar un dígito vuelve a acomodar los guiones', () => {
    // "9494-6|5" → "9494|-5" (el cursor queda pegado al último dígito)
    expect(applyIdentidadInput('9494-65', '9494-5', 5)).toEqual({ value: '9494-5', caret: 4 });
    // "9494-|6" con Retroceso sobre el último dígito antes del guion: "949|-6" → "9496"
    expect(applyIdentidadInput('9494-6', '949-6', 3)).toEqual({ value: '9496', caret: 3 });
  });

  it('pegar 13 dígitos (con o sin guiones o espacios) deja la identidad con guiones', () => {
    expect(applyIdentidadInput('', '9494651313993', 13)).toEqual({
      value: '9494-6513-13993',
      caret: 15,
    });
    expect(applyIdentidadInput('', '9494 6513 13993', 15)).toEqual({
      value: '9494-6513-13993',
      caret: 15,
    });
  });

  it('con letras queda como se escribió, y un guion escrito se respeta', () => {
    expect(applyIdentidadInput('AB', 'AB-', 3)).toEqual({ value: 'AB-', caret: 3 });
    expect(applyIdentidadInput('AB-1', 'AB1', 2)).toEqual({ value: 'AB1', caret: 2 });
    expect(applyIdentidadInput('', 'a b#1', 5)).toEqual({ value: 'ab1', caret: 3 });
  });

  it('al pasar de 13 dígitos o escribir una letra, se van los guiones que puso el formato', () => {
    expect(applyIdentidadInput('9494-6513-13993', '9494-6513-139934', 16)).toEqual({
      value: '94946513139934',
      caret: 14,
    });
    // Una letra en el medio: "94|94-6513" + "A" → "94A|946513"
    expect(applyIdentidadInput('9494-6513', '94A94-6513', 3)).toEqual({
      value: '94A946513',
      caret: 3,
    });
  });

  it('pegar más de 13 dígitos o algo con letras lo deja como se pegó', () => {
    expect(applyIdentidadInput('', '01-2507-2005-00044', 18)).toEqual({
      value: '01-2507-2005-00044',
      caret: 18,
    });
    expect(applyIdentidadInput('9494', '9494AB-12', 9)).toEqual({ value: '9494AB-12', caret: 9 });
  });

  it('volver a 13 dígitos o menos vuelve a poner los guiones', () => {
    expect(applyIdentidadInput('94946513139934', '9494651313993', 13)).toEqual({
      value: '9494-6513-13993',
      caret: 15,
    });
    expect(applyIdentidadInput('A9494', '9494', 0)).toEqual({ value: '9494', caret: 0 });
  });
});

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

  it('no agrega ni mueve guiones (eso es de formatIdentidadTyping)', () => {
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
