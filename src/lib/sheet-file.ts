/**
 * Lo común de la lectura de planillas en el navegador (la lista de participantes): las celdas, los
 * encabezados sin tildes ni mayúsculas, la búsqueda del encabezado en las primeras filas y los
 * mensajes de archivo.
 */

export const FILE_TOO_BIG_MESSAGE = 'El archivo pesa más de 10 MB.';
export const UNREADABLE_FILE_MESSAGE =
  'No pudimos leer el archivo. Revisá que sea un .xlsx o un .csv válido.';

/** Cuántas filas de arriba se miran buscando el encabezado. */
export const HEADER_SEARCH_ROWS = 20;

/** Error de la lectura del archivo, con el texto que se muestra en el diálogo. */
export class SheetFileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SheetFileError';
  }
}

/** Celda de una planilla: lo que entregan `read-excel-file` y `papaparse`. */
export type SheetCell = string | number | boolean | Date | null | undefined;

/** Encabezado sin mayúsculas, tildes ni espacios (`" Identidad "` → `identidad`). */
export function normalizeHeader(value: SheetCell): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, '')
    .toLowerCase();
}

export function isEmptyCell(value: SheetCell): boolean {
  return value === null || value === undefined || String(value).trim() === '';
}

export function cellToText(value: SheetCell): string {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return value.toISOString();
  return String(value).trim();
}

/**
 * El encabezado es la primera fila, entre las primeras 20, que tiene todas las columnas pedidas
 * (ya normalizadas: `['nombre', 'identidad']`). No importa lo que haya arriba: filas vacías o
 * títulos. Devuelve en qué fila está y la columna de cada una.
 */
export function findHeaderColumns<Name extends string>(
  rows: readonly (readonly SheetCell[])[],
  names: readonly Name[],
): { headerIndex: number; columns: Record<Name, number> } | null {
  const limit = Math.min(rows.length, HEADER_SEARCH_ROWS);
  for (let headerIndex = 0; headerIndex < limit; headerIndex += 1) {
    const header = rows[headerIndex] ?? [];
    const found = names.map((name) => header.findIndex((cell) => normalizeHeader(cell) === name));
    if (found.every((column) => column >= 0)) {
      const columns = {} as Record<Name, number>;
      names.forEach((name, index) => {
        columns[name] = found[index] as number;
      });
      return { headerIndex, columns };
    }
  }
  return null;
}
