/** Lee un token de color del tema (`--uno-*` de `index.css`); el canvas no entiende `var(...)`. */
export function themeColor(token: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(token).trim();
}
