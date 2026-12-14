import {
  MAX_IMPORT_FILE_BYTES,
  MAX_IMPORT_ROWS,
} from '@/schemas/participants/event-participants.schema';
import type { ImportAviso, ImportFila } from '@/types/participants/event-participants.type';

/**
 * Lectura de la lista de participantes que sube el Admin (`.xlsx` o `.csv`), en el navegador.
 * Solo arma las filas crudas `{ fila, name, identidad }`: la validación de cada valor es del backend.
 * `read-excel-file` y `papaparse` se cargan con `import()` solo cuando se importa.
 */

export const MISSING_COLUMNS_MESSAGE =
  'El archivo tiene que tener las columnas Nombre e Identidad.';
export const UNSUPPORTED_FILE_MESSAGE = 'Elegí un archivo .xlsx o .csv.';
export const FILE_TOO_BIG_MESSAGE = 'El archivo pesa más de 10 MB.';
export const NO_ROWS_MESSAGE = 'El archivo no tiene filas con datos.';
export const TOO_MANY_ROWS_MESSAGE = 'El archivo tiene más de 50.000 filas. Dividilo en partes.';
export const UNREADABLE_FILE_MESSAGE =
  'No pudimos leer el archivo. Revisá que sea un .xlsx o un .csv válido.';

/** Error de la lectura del archivo, con el texto que se muestra en el diálogo. */
export class ParticipantsFileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ParticipantsFileError';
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

function isEmptyCell(value: SheetCell): boolean {
  return value === null || value === undefined || String(value).trim() === '';
}

/**
 * Número de Excel → su texto entero, sin decimales ni notación científica. Los ceros de adelante
 * solo se conservan si la celda venía como texto.
 */
function numberToIdentidad(value: number): string {
  if (!Number.isFinite(value)) return String(value);
  return BigInt(Math.trunc(value)).toString();
}

function cellToText(value: SheetCell): string {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return value.toISOString();
  return String(value).trim();
}

/** Cuántas filas de arriba se miran buscando el encabezado. */
export const HEADER_SEARCH_ROWS = 20;

/**
 * El encabezado es la primera fila, entre las primeras 20, que tiene las columnas Nombre e Identidad
 * (no importa lo que haya arriba: filas vacías o títulos).
 */
function findHeader(
  rows: readonly (readonly SheetCell[])[],
): { headerIndex: number; nameColumn: number; identidadColumn: number } | null {
  const limit = Math.min(rows.length, HEADER_SEARCH_ROWS);
  for (let headerIndex = 0; headerIndex < limit; headerIndex += 1) {
    const header = rows[headerIndex] ?? [];
    const nameColumn = header.findIndex((cell) => normalizeHeader(cell) === 'nombre');
    const identidadColumn = header.findIndex((cell) => normalizeHeader(cell) === 'identidad');
    if (nameColumn >= 0 && identidadColumn >= 0)
      return { headerIndex, nameColumn, identidadColumn };
  }
  return null;
}

/**
 * Filas de la planilla (el encabezado puede no ser la primera) → filas para el backend. `fila` es el número
 * de fila de la planilla (la primera = 1). Las filas totalmente vacías se ignoran.
 */
export function sheetRowsToFilas(rows: readonly (readonly SheetCell[])[]): ImportFila[] {
  const found = findHeader(rows);
  if (!found) throw new ParticipantsFileError(MISSING_COLUMNS_MESSAGE);
  const { headerIndex, nameColumn, identidadColumn } = found;

  const filas: ImportFila[] = [];
  for (let index = headerIndex + 1; index < rows.length; index += 1) {
    const row = rows[index] ?? [];
    if (row.every(isEmptyCell)) continue;

    const rawIdentidad = row[identidadColumn];
    filas.push({
      fila: index + 1,
      name: cellToText(row[nameColumn]),
      identidad:
        typeof rawIdentidad === 'number'
          ? numberToIdentidad(rawIdentidad)
          : cellToText(rawIdentidad),
    });
    if (filas.length > MAX_IMPORT_ROWS) throw new ParticipantsFileError(TOO_MANY_ROWS_MESSAGE);
  }

  if (filas.length === 0) throw new ParticipantsFileError(NO_ROWS_MESSAGE);
  return filas;
}

/** Decodifica el CSV: UTF-8 y, si no lo es (el "CSV" de Excel en español es Windows-1252), ese. */
function decodeCsv(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    text = new TextDecoder('windows-1252').decode(bytes);
  }
  return text.replace(/^\uFEFF/, '');
}

/**
 * Separador del CSV, leído de la primera línea con texto (la de encabezados): el que más aparece
 * entre `,`, `;` y tab. Excel en español exporta con `;`.
 */
export function detectDelimiter(text: string): string {
  const lines = text
    .split(/\r?\n/)
    .filter((line) => line.trim() !== '')
    .slice(0, HEADER_SEARCH_ROWS);
  // La línea de encabezados (puede haber títulos arriba); si no se ve, la primera con texto.
  const firstLine =
    lines.find((line) => /nombre/i.test(line) && /identidad/i.test(line)) ?? lines[0] ?? '';
  const candidates = [',', ';', '\t'];
  let best = ',';
  let bestCount = 0;
  for (const candidate of candidates) {
    const count = firstLine.split(candidate).length - 1;
    if (count > bestCount) {
      best = candidate;
      bestCount = count;
    }
  }
  return best;
}

/** Filas de un CSV (con el separador detectado). Las líneas vacías se conservan para numerar bien. */
export async function parseCsvRows(text: string): Promise<SheetCell[][]> {
  const { default: Papa } = await import('papaparse');
  const result = Papa.parse<string[]>(text, {
    delimiter: detectDelimiter(text),
    skipEmptyLines: false,
  });
  return result.data;
}

function fileKind(file: File): 'xlsx' | 'csv' | null {
  const name = file.name.toLowerCase();
  if (name.endsWith('.xlsx')) return 'xlsx';
  if (name.endsWith('.csv')) return 'csv';
  return null;
}

/** Lee el archivo y devuelve sus filas. Lanza `ParticipantsFileError` con el texto para el diálogo. */
export async function readParticipantsFile(file: File): Promise<ImportFila[]> {
  const kind = fileKind(file);
  if (!kind) throw new ParticipantsFileError(UNSUPPORTED_FILE_MESSAGE);
  if (file.size > MAX_IMPORT_FILE_BYTES) throw new ParticipantsFileError(FILE_TOO_BIG_MESSAGE);

  let rows: SheetCell[][];
  try {
    if (kind === 'csv') {
      rows = await parseCsvRows(decodeCsv(await file.arrayBuffer()));
    } else {
      const { readSheet } = await import('read-excel-file/browser');
      rows = await readSheet(file);
    }
  } catch {
    throw new ParticipantsFileError(UNREADABLE_FILE_MESSAGE);
  }
  return sheetRowsToFilas(rows);
}

// ---------------------------------------------------------------------------
// CSV que genera el navegador: la plantilla y los avisos
// ---------------------------------------------------------------------------

const BOM = '\uFEFF';

/** Celda de CSV entre comillas si hace falta; con `'` adelante si Excel la leería como fórmula. */
function csvCell(value: string | number): string {
  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",;\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function toCsv(rows: readonly (readonly (string | number)[])[]): string {
  return BOM + rows.map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

/** Plantilla: BOM UTF-8 (Excel respeta las tildes), encabezados `Nombre,Identidad` y una fila de ejemplo. */
export function buildTemplateCsv(): string {
  return toCsv([
    ['Nombre', 'Identidad'],
    ['María López', '0801-1997-04643'],
  ]);
}

/** Avisos de la importación (Fila, Identidad, Motivo) para descargar. */
export function buildWarningsCsv(warnings: readonly ImportAviso[]): string {
  return toCsv([
    ['Fila', 'Identidad', 'Motivo'],
    ...warnings.map((warning) => [warning.fila, warning.identidad, warning.motivo]),
  ]);
}

/** Descarga un texto como archivo (un `<a download>` con un blob). */
export function downloadTextFile(filename: string, content: string): void {
  const url = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
