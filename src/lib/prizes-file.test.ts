import { describe, expect, it } from 'vitest';

import {
  MISSING_PRIZE_COLUMNS_MESSAGE,
  previewPrizes,
  PrizesFileError,
  readPrizesFile,
  sheetRowsToPrizeRows,
  sheetsToImportBody,
  UNSUPPORTED_PRIZES_FILE_MESSAGE,
} from '@/lib/prizes-file';
import { xlsxFile } from '@/test/xlsx';

describe('sheetRowsToPrizeRows', () => {
  it('busca Cantidad y Descripción sin tildes ni mayúsculas, en cualquier orden', () => {
    expect(
      sheetRowsToPrizeRows([
        ['Notas', ' DESCRIPCIÓN ', 'cantidad'],
        ['x', 'Termo UNO', 3],
        ['y', 'Smart TV', '1'],
      ]),
    ).toEqual([
      { fila: 2, cantidad: 3, descripcion: 'Termo UNO' },
      { fila: 3, cantidad: '1', descripcion: 'Smart TV' },
    ]);
  });

  it('encuentra el encabezado en otra fila y numera con la fila de la hoja', () => {
    expect(
      sheetRowsToPrizeRows([
        [null, null],
        ['Premios del bloque 1'],
        [],
        ['Cantidad', 'Descripción'],
        [2, 'Vale'],
        [null, null],
        [1, 'Mochila'],
      ]),
    ).toEqual([
      { fila: 5, cantidad: 2, descripcion: 'Vale' },
      { fila: 7, cantidad: 1, descripcion: 'Mochila' },
    ]);
  });

  it('manda crudos los valores raros: el backend los valida', () => {
    expect(
      sheetRowsToPrizeRows([
        ['Cantidad', 'Descripción'],
        [3.5, ' Termo '],
        [null, 'Sin cantidad'],
        [2, null],
        [null, '   '],
      ]),
    ).toEqual([
      { fila: 2, cantidad: 3.5, descripcion: 'Termo' },
      { fila: 3, cantidad: null, descripcion: 'Sin cantidad' },
      { fila: 4, cantidad: 2, descripcion: null },
    ]);
  });

  it('sin los dos encabezados devuelve null; con encabezados y sin filas, una lista vacía', () => {
    expect(
      sheetRowsToPrizeRows([
        ['Cantidad', 'Nombre'],
        [1, 'x'],
      ]),
    ).toBeNull();
    expect(sheetRowsToPrizeRows([])).toBeNull();
    expect(sheetRowsToPrizeRows([['Cantidad', 'Descripción']])).toEqual([]);
  });

  it('no busca el encabezado más allá de la fila 20', () => {
    const rows: (string | number | null)[][] = Array.from({ length: 20 }, () => [null, null]);
    rows.push(['Cantidad', 'Descripción'], [1, 'Termo']);
    expect(sheetRowsToPrizeRows(rows)).toBeNull();
    rows.splice(0, 1);
    expect(sheetRowsToPrizeRows(rows)).toEqual([{ fila: 21, cantidad: 1, descripcion: 'Termo' }]);
  });
});

describe('sheetsToImportBody', () => {
  it('manda una hoja sin encabezados con filas vacías, en el orden del libro', () => {
    const body = sheetsToImportBody('premios.xlsx', [
      { sheet: 'Portada', data: [['Premios 2026']] },
      {
        sheet: 'Bloque 1',
        data: [
          ['Cantidad', 'Descripción'],
          [2, 'Termo'],
        ],
      },
    ]);
    expect(body).toEqual({
      archivo: 'premios.xlsx',
      hojas: [
        { nombre: 'Portada', filas: [] },
        { nombre: 'Bloque 1', filas: [{ fila: 2, cantidad: 2, descripcion: 'Termo' }] },
      ],
    });
  });

  it('si ninguna hoja tiene los encabezados es un error del archivo', () => {
    expect(() =>
      sheetsToImportBody('x.xlsx', [
        { sheet: 'A', data: [['Cantidad', 'Nombre']] },
        { sheet: 'B', data: [] },
      ]),
    ).toThrow(MISSING_PRIZE_COLUMNS_MESSAGE);
    expect(MISSING_PRIZE_COLUMNS_MESSAGE).toBe(
      'El archivo tiene que tener las columnas Cantidad y Descripción.',
    );
  });

  it('respeta los topes: 2.000 filas por hoja y 20.000 en total', () => {
    const big = (rows: number) => [
      ['Cantidad', 'Descripción'],
      ...Array.from({ length: rows }, () => [1, 'Termo']),
    ];
    expect(() => sheetsToImportBody('x.xlsx', [{ sheet: 'Grande', data: big(2001) }])).toThrow(
      'La hoja "Grande" tiene más de 2.000 filas',
    );
    const eleven = Array.from({ length: 11 }, (_, index) => ({
      sheet: `H${index}`,
      data: big(2000),
    }));
    expect(() => sheetsToImportBody('x.xlsx', eleven)).toThrow('más de 20.000 filas');
  });
});

describe('previewPrizes', () => {
  it('cuenta las hojas con filas, sus unidades y las que se saltean', () => {
    const preview = previewPrizes({
      archivo: 'premios.xlsx',
      hojas: [
        {
          nombre: 'Bloque 1',
          filas: [
            { fila: 2, cantidad: 3, descripcion: 'Termo' },
            { fila: 3, cantidad: '2', descripcion: 'TV' },
          ],
        },
        { nombre: 'Portada', filas: [] },
        { nombre: 'Bloque 2', filas: [{ fila: 2, cantidad: 4, descripcion: 'Vale' }] },
      ],
    });
    expect(preview).toEqual({
      hojas: [
        { nombre: 'Bloque 1', filas: 2, unidades: 5 },
        { nombre: 'Bloque 2', filas: 1, unidades: 4 },
      ],
      salteadas: ['Portada'],
      premios: 9,
    });
  });
});

describe('readPrizesFile', () => {
  it('lee un .xlsx con varias hojas, el encabezado en otra fila y una hoja sin encabezados', async () => {
    const file = xlsxFile('premios.xlsx', [
      {
        name: 'Bloque 1',
        rows: [
          ['Cantidad', 'Descripción'],
          [3, 'Termo UNO'],
          [1, 'Smart TV'],
        ],
      },
      { name: 'Notas', rows: [['Esto no es una hoja de premios'], ['nada']] },
      {
        name: 'Bloque 2',
        rows: [
          ['Premios del segundo bloque'],
          [],
          ['descripción', 'CANTIDAD'],
          ['Vale de compras', 5],
          ['Mochila', '2'],
        ],
      },
    ]);
    expect(await readPrizesFile(file)).toEqual({
      archivo: 'premios.xlsx',
      hojas: [
        {
          nombre: 'Bloque 1',
          filas: [
            { fila: 2, cantidad: 3, descripcion: 'Termo UNO' },
            { fila: 3, cantidad: 1, descripcion: 'Smart TV' },
          ],
        },
        { nombre: 'Notas', filas: [] },
        {
          nombre: 'Bloque 2',
          filas: [
            { fila: 4, cantidad: 5, descripcion: 'Vale de compras' },
            { fila: 5, cantidad: '2', descripcion: 'Mochila' },
          ],
        },
      ],
    });
  });

  it('un libro sin ninguna hoja con encabezados falla con el mensaje del archivo', async () => {
    const file = xlsxFile('x.xlsx', [{ name: 'A', rows: [['Nombre', 'Identidad']] }]);
    await expect(readPrizesFile(file)).rejects.toThrow(MISSING_PRIZE_COLUMNS_MESSAGE);
  });

  it('no acepta .csv ni otras extensiones, ni un .xlsx dañado', async () => {
    await expect(readPrizesFile(new File(['a,b'], 'premios.csv'))).rejects.toThrow(
      UNSUPPORTED_PRIZES_FILE_MESSAGE,
    );
    await expect(readPrizesFile(new File(['x'], 'premios.xlsx'))).rejects.toBeInstanceOf(
      PrizesFileError,
    );
  });
});
