import { describe, expect, it } from 'vitest';

import {
  buildTemplateCsv,
  buildWarningsCsv,
  MISSING_COLUMNS_MESSAGE,
  normalizeHeader,
  parseCsvRows,
  readParticipantsFile,
  sheetRowsToFilas,
  TOO_MANY_ROWS_MESSAGE,
  UNSUPPORTED_FILE_MESSAGE,
} from '@/lib/participants-file';

describe('sheetRowsToFilas', () => {
  it('busca Nombre e Identidad en cualquier orden, con otras columnas que se ignoran', () => {
    const filas = sheetRowsToFilas([
      ['Correo', 'Identidad', 'Área', 'Nombre'],
      ['a@uno.com', '0801-1990-01234', 'TI', 'Ana Torres'],
    ]);
    expect(filas).toEqual([{ fila: 2, name: 'Ana Torres', identidad: '0801-1990-01234' }]);
  });

  it('no distingue mayúsculas, tildes ni espacios en los encabezados', () => {
    expect(normalizeHeader('  NÓMBRE ')).toBe('nombre');
    expect(normalizeHeader('Iden tidad')).toBe('identidad');
    const filas = sheetRowsToFilas([
      [' NOMBRE ', 'IDENTIDÁD'],
      ['Ana Torres', '0801-1990-01234'],
    ]);
    expect(filas).toHaveLength(1);
  });

  it('falla si falta una de las dos columnas', () => {
    expect(() =>
      sheetRowsToFilas([
        ['Nombre', 'DNI'],
        ['Ana', '1'],
      ]),
    ).toThrow(MISSING_COLUMNS_MESSAGE);
    expect(() => sheetRowsToFilas([])).toThrow(MISSING_COLUMNS_MESSAGE);
  });

  it('ignora las filas totalmente vacías y numera con la fila de la planilla (encabezado = 1)', () => {
    const filas = sheetRowsToFilas([
      ['Nombre', 'Identidad'],
      ['Ana Torres', '0801-1990-01234'],
      [null, null],
      ['', '  '],
      ['Beto Mejía', ''],
      [],
    ]);
    expect(filas).toEqual([
      { fila: 2, name: 'Ana Torres', identidad: '0801-1990-01234' },
      { fila: 5, name: 'Beto Mejía', identidad: '' },
    ]);
  });

  it('encuentra el encabezado aunque haya filas vacías arriba, y fila es la de la planilla', () => {
    const filas = sheetRowsToFilas([
      [null, null],
      [],
      ['', ''],
      [null],
      [],
      [null, null],
      ['Nombre', 'pais', 'cdt_descripcion', 'puesto', 'Identidad'],
      ['Ana Torres', 'HN', 'TI', 'Analista', '0801-1990-01234'],
      [null, null, null, null, null],
      ['Beto Mejía', 'HN', 'RH', 'Jefe', 'AB-12'],
    ]);
    expect(filas).toEqual([
      { fila: 8, name: 'Ana Torres', identidad: '0801-1990-01234' },
      { fila: 10, name: 'Beto Mejía', identidad: 'AB-12' },
    ]);
  });

  it('un título en la fila 1 y los encabezados en la 3', () => {
    const filas = sheetRowsToFilas([
      ['Lista del evento'],
      [],
      ['Identidad', 'Extra', 'Nombre'],
      ['0801-1990-01234', 'x', 'Ana Torres'],
    ]);
    expect(filas).toEqual([{ fila: 4, name: 'Ana Torres', identidad: '0801-1990-01234' }]);
  });

  it('si no hay encabezado en las primeras 20 filas da el error de columnas', () => {
    const rows: string[][] = Array.from({ length: 20 }, () => ['x']);
    rows.push(['Nombre', 'Identidad'], ['Ana', '1']);
    expect(() => sheetRowsToFilas(rows)).toThrow(MISSING_COLUMNS_MESSAGE);
    const ok: string[][] = Array.from({ length: 19 }, () => ['x']);
    ok.push(['Nombre', 'Identidad'], ['Ana', '1']);
    expect(sheetRowsToFilas(ok)).toEqual([{ fila: 21, name: 'Ana', identidad: '1' }]);
  });

  it('una identidad numérica se toma como su texto entero, sin completar ceros', () => {
    const filas = sheetRowsToFilas([
      ['Nombre', 'Identidad'],
      ['Ana', 801199001234],
      ['Beto', 1801199001234],
      ['Cris', 8.01199001234e11],
    ]);
    expect(filas.map((fila) => fila.identidad)).toEqual([
      '801199001234',
      '1801199001234',
      '801199001234',
    ]);
  });

  it('un número no sale con decimales ni en notación científica', () => {
    const [fila] = sheetRowsToFilas([
      ['Nombre', 'Identidad'],
      ['Ana', 1801199001234.0],
    ]);
    expect(fila?.identidad).toBe('1801199001234');
  });

  it('más de 50.000 filas: error antes de mandar', () => {
    const rows = [['Nombre', 'Identidad'], ...Array.from({ length: 50_001 }, () => ['Ana', '1'])];
    expect(() => sheetRowsToFilas(rows)).toThrow(TOO_MANY_ROWS_MESSAGE);
    expect(sheetRowsToFilas(rows.slice(0, 50_001))).toHaveLength(50_000);
  });
});

describe('CSV', () => {
  it('detecta la coma y el punto y coma (Excel en español)', async () => {
    expect(await parseCsvRows('Nombre,Identidad\nAna,0801')).toEqual([
      ['Nombre', 'Identidad'],
      ['Ana', '0801'],
    ]);
    expect(await parseCsvRows('Nombre;Identidad\nAna;0801')).toEqual([
      ['Nombre', 'Identidad'],
      ['Ana', '0801'],
    ]);
  });

  it('readParticipantsFile lee un .csv con BOM y punto y coma', async () => {
    const file = new File(
      ['\uFEFFNombre;Identidad\r\nAna Torres;0801-1990-01234\r\n\r\n'],
      'lista.csv',
      {
        type: 'text/csv',
      },
    );
    expect(await readParticipantsFile(file)).toEqual([
      { fila: 2, name: 'Ana Torres', identidad: '0801-1990-01234' },
    ]);
  });

  it('readParticipantsFile lee un CSV en Windows-1252 (el "CSV" de Excel en español)', async () => {
    const bytes = Uint8Array.from([
      ...'Nombre;Identidad\nJos'.split('').map((char) => char.charCodeAt(0)),
      0xe9, // é en Windows-1252
      ...' Ramírez;0801'.split('').map((char) => (char === 'í' ? 0xed : char.charCodeAt(0))),
    ]);
    const [fila] = await readParticipantsFile(new File([bytes], 'lista.csv'));
    expect(fila?.name).toBe('José Ramírez');
  });

  it('rechaza otros tipos y los archivos de más de 10 MB', async () => {
    await expect(readParticipantsFile(new File(['x'], 'lista.pdf'))).rejects.toThrow(
      UNSUPPORTED_FILE_MESSAGE,
    );
    const big = new File(['x'], 'lista.csv');
    Object.defineProperty(big, 'size', { value: 10 * 1024 * 1024 + 1 });
    await expect(readParticipantsFile(big)).rejects.toThrow('10 MB');
  });

  it('un CSV con filas vacías y un título arriba, separado con ;, encuentra el encabezado', async () => {
    const rows = await parseCsvRows('\n\nLista\nNombre;Identidad;Puesto\nAna;0801;TI\n');
    expect(sheetRowsToFilas(rows)).toEqual([{ fila: 5, name: 'Ana', identidad: '0801' }]);
  });

  it('un CSV sin las columnas da el error del diálogo', async () => {
    await expect(readParticipantsFile(new File(['A,B\n1,2'], 'x.csv'))).rejects.toThrow(
      MISSING_COLUMNS_MESSAGE,
    );
  });
});

describe('CSV generados', () => {
  it('la plantilla trae BOM UTF-8, los encabezados Nombre,Identidad y una fila de ejemplo', () => {
    const template = buildTemplateCsv();
    expect(template.startsWith('\uFEFF')).toBe(true);
    const lines = template.slice(1).trim().split('\r\n');
    expect(lines[0]).toBe('Nombre,Identidad');
    expect(lines).toHaveLength(2);
    expect(lines[1]).toMatch(/^.+,\S+$/);
  });

  it('los avisos van con Fila, Identidad y Motivo, entre comillas si hace falta', () => {
    const csv = buildWarningsCsv([
      { fila: 7, identidad: '0801', motivo: 'Identidad inválida' },
      { fila: 9, identidad: '=1+1', motivo: 'dice "hola", y chau' },
    ]);
    expect(csv.startsWith('\uFEFFFila,Identidad,Motivo\r\n')).toBe(true);
    expect(csv).toContain('9,\'=1+1,"dice ""hola"", y chau"');
  });
});
