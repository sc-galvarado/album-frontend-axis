import { formatNumber } from '@/lib/format';
import {
  cellToText,
  FILE_TOO_BIG_MESSAGE,
  findHeaderColumns,
  isEmptyCell,
  SheetFileError,
  UNREADABLE_FILE_MESSAGE,
  type SheetCell,
} from '@/lib/sheet-file';
import { MAX_IMPORT_FILE_BYTES } from '@/schemas/participants/event-participants.schema';
import {
  IMPORT_PRIZES_MAX_ROWS,
  IMPORT_PRIZES_MAX_SLOTS,
  IMPORT_PRIZES_MAX_ROWS_PER_SHEET,
  IMPORT_PRIZES_MAX_SHEETS,
} from '@/schemas/raffles/raffles.schema';
import type { ImportarPremiosBody } from '@/types/raffles/raffles.type';

/**
 * Lectura del Excel de premios que sube el Admin (`.xlsx`, una hoja por bloque), en el navegador.
 * Solo arma las filas crudas `{ fila, cantidad, descripcion }` de cada hoja: la validación de cada
 * valor es del backend. `read-excel-file` se carga con `import()` solo cuando se importa.
 */

export const MISSING_PRIZE_COLUMNS_MESSAGE =
  'El archivo tiene que tener las columnas Cantidad y Descripción.';
export const UNSUPPORTED_PRIZES_FILE_MESSAGE = 'Elegí un archivo .xlsx.';
export const TOO_MANY_SHEETS_MESSAGE = `El archivo tiene más de ${IMPORT_PRIZES_MAX_SHEETS} hojas.`;
export const TOO_MANY_PRIZE_ROWS_MESSAGE =
  'El archivo tiene más de 20.000 filas. Dividilo en partes.';

export function tooManySheetRowsMessage(sheet: string): string {
  return `La hoja "${sheet}" tiene más de 2.000 filas. Dividila en partes.`;
}

/** Error de la lectura del archivo, con el texto que se muestra en el diálogo. */
export class PrizesFileError extends SheetFileError {
  constructor(message: string) {
    super(message);
    this.name = 'PrizesFileError';
  }
}

type PrizeRow = ImportarPremiosBody['hojas'][number]['filas'][number];

/** Una hoja del libro tal como la entrega `read-excel-file`. */
export interface RawSheet {
  sheet: string;
  data: readonly (readonly SheetCell[])[];
}

/** Una celda cruda para el backend: los números quedan números; el resto, texto sin espacios. */
function rawCell(value: SheetCell): string | number | null {
  if (isEmptyCell(value)) return null;
  if (typeof value === 'number') return value;
  return cellToText(value);
}

/**
 * Filas de una hoja → filas para el backend. El encabezado (`Cantidad` y `Descripción`, sin tildes
 * ni mayúsculas) puede estar en cualquiera de las primeras 20 filas. `fila` es el número de fila de
 * la hoja (la primera = 1). Las filas con las dos celdas vacías se ignoran. Una hoja sin los
 * encabezados devuelve `null`.
 */
export function sheetRowsToPrizeRows(rows: readonly (readonly SheetCell[])[]): PrizeRow[] | null {
  const found = findHeaderColumns(rows, ['cantidad', 'descripcion'] as const);
  if (!found) return null;
  const { headerIndex, columns } = found;

  const filas: PrizeRow[] = [];
  for (let index = headerIndex + 1; index < rows.length; index += 1) {
    const row = rows[index] ?? [];
    const cantidad = rawCell(row[columns.cantidad]);
    const descripcion = rawCell(row[columns.descripcion]);
    if (cantidad === null && descripcion === null) continue;
    filas.push({ fila: index + 1, cantidad, descripcion });
  }
  return filas;
}

/**
 * Todas las hojas del libro → el body de la importación. Una hoja sin los encabezados (o sin filas)
 * se manda con `filas: []`, así el backend la saltea con un aviso. Si ninguna hoja tiene los
 * encabezados, es un error del archivo.
 */
export function sheetsToImportBody(
  archivo: string,
  sheets: readonly RawSheet[],
): ImportarPremiosBody {
  if (sheets.length > IMPORT_PRIZES_MAX_SHEETS) throw new PrizesFileError(TOO_MANY_SHEETS_MESSAGE);

  let withHeaders = 0;
  let total = 0;
  const hojas = sheets.map((sheet) => {
    const filas = sheetRowsToPrizeRows(sheet.data);
    if (filas) withHeaders += 1;
    if ((filas?.length ?? 0) > IMPORT_PRIZES_MAX_ROWS_PER_SHEET) {
      throw new PrizesFileError(tooManySheetRowsMessage(sheet.sheet));
    }
    total += filas?.length ?? 0;
    return { nombre: sheet.sheet, filas: filas ?? [] };
  });
  if (withHeaders === 0) throw new PrizesFileError(MISSING_PRIZE_COLUMNS_MESSAGE);
  if (total > IMPORT_PRIZES_MAX_ROWS) throw new PrizesFileError(TOO_MANY_PRIZE_ROWS_MESSAGE);
  return { archivo, hojas };
}

/** Lee el `.xlsx` y devuelve el body de la importación. Lanza `PrizesFileError` con el texto para el diálogo. */
export async function readPrizesFile(file: File): Promise<ImportarPremiosBody> {
  if (!file.name.toLowerCase().endsWith('.xlsx')) {
    throw new PrizesFileError(UNSUPPORTED_PRIZES_FILE_MESSAGE);
  }
  if (file.size > MAX_IMPORT_FILE_BYTES) throw new PrizesFileError(FILE_TOO_BIG_MESSAGE);

  let sheets: RawSheet[];
  try {
    const { default: readXlsxFile } = await import('read-excel-file/browser');
    sheets = await readXlsxFile(file);
  } catch {
    throw new PrizesFileError(UNREADABLE_FILE_MESSAGE);
  }
  return sheetsToImportBody(file.name, sheets);
}

/** Cantidad de un valor crudo: un entero positivo, o `0` si no lo es (el backend marca el error). */
function unitsOf(value: string | number | null | undefined): number {
  if (value === null || value === undefined || String(value).trim() === '') return 0;
  const number = typeof value === 'number' ? value : Number(String(value).trim());
  return Number.isInteger(number) && number > 0 ? number : 0;
}

export interface PrizesPreview {
  /** Las hojas con filas: cada una será un bloque. */
  hojas: Array<{ nombre: string; filas: number; unidades: number }>;
  /** Las hojas que no traen filas: el backend las saltea con un aviso. */
  salteadas: string[];
  /** Total de unidades de las hojas con filas. */
  premios: number;
}

/** Mensaje del tope de lugares (el mismo texto que el 400 del backend). */
export function tooManySlotsMessage(total: number): string {
  return `El archivo suma ${formatNumber(total)} premios y el máximo es ${formatNumber(IMPORT_PRIZES_MAX_SLOTS)}.`;
}

/** "N hojas → N bloques, M premios": lo que se va a importar, antes de mandarlo. */
export function previewPrizes(body: ImportarPremiosBody): PrizesPreview {
  const hojas = body.hojas
    .filter((hoja) => hoja.filas.length > 0)
    .map((hoja) => ({
      nombre: hoja.nombre,
      filas: hoja.filas.length,
      unidades: hoja.filas.reduce((sum, fila) => sum + unitsOf(fila.cantidad), 0),
    }));
  return {
    hojas,
    salteadas: body.hojas.filter((hoja) => hoja.filas.length === 0).map((hoja) => hoja.nombre),
    premios: hojas.reduce((sum, hoja) => sum + hoja.unidades, 0),
  };
}
