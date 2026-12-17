import type { ChangeEvent } from 'react';

/** Largo máximo de una identidad (con guiones). */
export const IDENTIDAD_MAX_LENGTH = 30;

/** Largo de la identidad hondureña: `0000-0000-00000` son 13 dígitos. */
const DNI_DIGITS = 13;

/**
 * Filtro de la identidad mientras se escribe: deja solo letras, dígitos y guiones (hasta 30), también
 * de lo pegado (`ab 12` → `ab12`). No agrega ni mueve guiones: eso lo hace `formatIdentidadTyping`.
 */
export function filterIdentidad(value: string): string {
  return value.replace(/[^A-Za-z0-9-]/g, '').slice(0, IDENTIDAD_MAX_LENGTH);
}

/**
 * La identidad como se manda a la API: sin guiones ni espacios y en mayúsculas
 * (`0801-1997-04643` → `0801199704643`). Es la misma clave con la que compara el backend
 * (`identidadKey`). La aplican los esquemas de los bodies: ninguna pantalla la llama a mano.
 */
export function normalizeIdentidad(value: string): string {
  return value.replace(/[-\s]/g, '').toUpperCase();
}

/** Los dígitos con los guiones de la identidad hondureña: `94946` → `9494-6`. */
function dashDigits(digits: string): string {
  return [digits.slice(0, 4), digits.slice(4, 8), digits.slice(8)].filter(Boolean).join('-');
}

/**
 * La identidad para mostrar: si sin guiones son exactamente 13 dígitos, va como `0000-0000-00000`
 * (`0801199704643` → `0801-1997-04643`); si no (letras, otro largo, espacios), tal cual vino.
 */
export function formatIdentidad(value: string): string {
  const digits = value.replaceAll('-', '');
  return /^\d{13}$/.test(digits) ? dashDigits(digits) : value;
}

/** Los dígitos de lo escrito si se formatea solo (solo dígitos y guiones, hasta 13 dígitos). */
function typingDigits(filtered: string): string | null {
  const digits = filtered.replaceAll('-', '');
  return /^\d*$/.test(digits) && digits.length <= DNI_DIGITS ? digits : null;
}

/**
 * El campo de identidad mientras se escribe: filtra (`filterIdentidad`) y, si lo escrito son solo
 * dígitos (y guiones) y no pasan de 13, pone los guiones después del 4.º y del 8.º dígito
 * (`94946` → `9494-6`). Con letras o con más de 13 dígitos queda como se escribió.
 */
export function formatIdentidadTyping(value: string): string {
  const filtered = filterIdentidad(value);
  const digits = typingDigits(filtered);
  return digits === null ? filtered : dashDigits(digits);
}

/**
 * Saca de `next` los guiones que venían de `previous` (lo que estaba antes y después de lo
 * escrito o pegado), sin tocar lo nuevo, y corre el cursor lo que corresponda.
 */
function dropFormatDashes(
  previous: string,
  next: string,
  caret: number,
): { raw: string; position: number } {
  let prefix = 0;
  while (prefix < previous.length && prefix < next.length && previous[prefix] === next[prefix]) {
    prefix += 1;
  }
  let suffix = 0;
  while (
    suffix < previous.length - prefix &&
    suffix < next.length - prefix &&
    previous[previous.length - 1 - suffix] === next[next.length - 1 - suffix]
  ) {
    suffix += 1;
  }
  const end = next.length - suffix;
  const raw =
    next.slice(0, prefix).replaceAll('-', '') +
    next.slice(prefix, end) +
    next.slice(end).replaceAll('-', '');
  const removedBefore = (from: number, to: number) =>
    next.slice(from, Math.max(from, Math.min(to, caret))).split('-').length - 1;
  const position = caret - removedBefore(0, prefix) - removedBefore(end, next.length);
  return { raw, position };
}

/**
 * Un cambio del campo de identidad: el valor nuevo con formato y dónde queda el cursor.
 *
 * - Con el formato automático, el cursor queda después de la misma cantidad de dígitos que tenía
 *   antes, aunque se agreguen o se saquen guiones adelante. Si no, después de lo que dejó el filtro.
 * - Borrar un guion que puso el formato no borraría nada (el guion vuelve), así que se borra
 *   también el dígito de al lado: el de atrás con Retroceso y el de adelante con Suprimir.
 *
 * @param previous el valor que tenía el campo.
 * @param next el valor del campo después de la tecla (o de lo pegado).
 * @param caret la posición del cursor en `next`.
 * @param direction de qué lado se borró (`inputType` del evento): por defecto, hacia atrás.
 */
export function applyIdentidadInput(
  previous: string,
  next: string,
  caret: number,
  direction: 'backward' | 'forward' = 'backward',
): { value: string; caret: number } {
  let raw = next;
  let position = Math.min(Math.max(caret, 0), next.length);

  const removedOneDash =
    raw.length === previous.length - 1 &&
    previous.charAt(position) === '-' &&
    previous.slice(0, position) + previous.slice(position + 1) === raw;
  if (removedOneDash && formatIdentidadTyping(raw) === previous) {
    if (direction === 'forward') {
      raw = raw.slice(0, position) + raw.slice(position + 1);
    } else if (position > 0) {
      raw = raw.slice(0, position - 1) + raw.slice(position);
      position -= 1;
    }
  }

  if (typingDigits(filterIdentidad(raw)) === null) {
    // Deja de formatearse (letras o más de 13 dígitos): los guiones que había puesto el formato se
    // van, porque la persona no los escribió. Lo que se acaba de escribir o pegar queda tal cual.
    if (previous !== '' && typingDigits(previous) !== null) {
      ({ raw, position } = dropFormatDashes(previous, raw, position));
    }
    const value = filterIdentidad(raw);
    return { value, caret: Math.min(filterIdentidad(raw.slice(0, position)).length, value.length) };
  }

  const value = formatIdentidadTyping(raw);
  const digitsBefore = raw.slice(0, position).replace(/\D/g, '').length;
  let index = 0;
  let seen = 0;
  while (index < value.length && seen < digitsBefore) {
    if (value.charAt(index) !== '-') seen += 1;
    index += 1;
  }
  return { value, caret: index };
}

/**
 * `onChange` de los campos de identidad (registro y alta/edición de participante): aplica
 * `applyIdentidadInput` y deja el cursor donde corresponde. Escribe el valor en el input antes de
 * avisarle al formulario, así React no lo vuelve a escribir y el cursor no salta al final.
 */
export function handleIdentidadChange(
  event: ChangeEvent<HTMLInputElement>,
  previous: string,
  onChange: (value: string) => void,
): void {
  const input = event.target;
  const { inputType } = event.nativeEvent as Partial<InputEvent>;
  const { value, caret } = applyIdentidadInput(
    previous,
    input.value,
    input.selectionStart ?? input.value.length,
    inputType === 'deleteContentForward' ? 'forward' : 'backward',
  );
  if (input.value !== value) {
    input.value = value;
    if (document.activeElement === input) input.setSelectionRange(caret, caret);
  }
  onChange(value);
}

/**
 * Filtro del nombre mientras se escribe: solo letras (con tildes, `ñ` y `ü`) y espacios. Saca
 * números y símbolos, también de lo pegado (`Ana2 Torres!` → `Ana Torres`).
 */
export function filterName(value: string): string {
  return value.replace(/[^A-Za-zÁÉÍÓÚÜÑáéíóúüñ\s]/g, '');
}

/** Primer nombre, para el saludo ("Ana Torres" → "Ana"). */
export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? '';
}
