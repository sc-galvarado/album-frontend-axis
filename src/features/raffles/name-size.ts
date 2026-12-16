/**
 * Elige la clase de tamaño de letra de un nombre según su largo: los nombres largos bajan de
 * tamaño para que entren en 2 o 3 líneas sin tapar el premio. `steps` va de menor a mayor largo;
 * si el nombre es más largo que todos, se usa `fallback`.
 */
export function sizeByLength(
  name: string,
  steps: ReadonlyArray<readonly [maxLength: number, className: string]>,
  fallback: string,
): string {
  const length = name.trim().length;
  for (const [maxLength, className] of steps) {
    if (length <= maxLength) return className;
  }
  return fallback;
}
