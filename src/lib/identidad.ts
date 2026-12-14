/** Largo máximo de una identidad (con guiones). */
export const IDENTIDAD_MAX_LENGTH = 30;

/**
 * Filtro de la identidad mientras se escribe: deja solo letras, dígitos y guiones (hasta 30), también
 * de lo pegado. No agrega ni mueve guiones: se guarda como se escribió (`ab 12` → `ab12`).
 */
export function filterIdentidad(value: string): string {
  return value.replace(/[^A-Za-z0-9-]/g, '').slice(0, IDENTIDAD_MAX_LENGTH);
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
