/**
 * Formatea un uptime en segundos de forma legible y compacta:
 * 42 → "42 s", 303 → "5 min 3 s", 7500 → "2 h 5 min", 273600 → "3 d 4 h".
 */
export function formatUptime(totalSeconds: number): string {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const days = Math.floor(seconds / 86_400);
  const hours = Math.floor((seconds % 86_400) / 3_600);
  const minutes = Math.floor((seconds % 3_600) / 60);
  const secs = seconds % 60;

  if (days > 0) return hours > 0 ? `${days} d ${hours} h` : `${days} d`;
  if (hours > 0) return minutes > 0 ? `${hours} h ${minutes} min` : `${hours} h`;
  if (minutes > 0) return secs > 0 ? `${minutes} min ${secs} s` : `${minutes} min`;
  return `${secs} s`;
}

const numberFormat = new Intl.NumberFormat('es-AR');

/** Número con separador de miles (`12500` → `12.500`). */
export function formatNumber(value: number): string {
  return numberFormat.format(value);
}

const dateTimeFormat = new Intl.DateTimeFormat('es-AR', {
  dateStyle: 'medium',
  timeStyle: 'short',
});

/** Fecha y hora de una fecha ISO (`2026-12-08T15:30:00.000Z` → `8 dic 2026, 09:30`); vacío si no es una fecha. */
export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : dateTimeFormat.format(date);
}

const shortDateTimeFormat = new Intl.DateTimeFormat('es-AR', {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

/** Fecha y hora cortas de una fecha ISO (`17 dic, 22:40`); vacío si no es una fecha. */
export function formatShortDateTime(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : shortDateTimeFormat.format(date).replace(/\./g, '');
}

const dateFormat = new Intl.DateTimeFormat('es-AR', { dateStyle: 'long', timeZone: 'UTC' });

/** Fecha sin hora (`2026-12-20` → `20 de diciembre de 2026`); vacío si no es una fecha. Sin corrimiento de zona. */
export function formatDate(isoDate: string): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? '' : dateFormat.format(date);
}

const timeFormat = new Intl.DateTimeFormat('es-AR', {
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});

/** Hora de una fecha ISO (`2026-12-09T19:42:00-06:00` → `7:42 p. m.`); vacío si no es una fecha. */
export function formatTime(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : timeFormat.format(date);
}

const shortDateFormat = new Intl.DateTimeFormat('es-AR', { dateStyle: 'medium', timeZone: 'UTC' });

/** Fecha corta sin hora (`2026-12-20` → `20 dic 2026`); vacío si no es una fecha. */
export function formatShortDate(isoDate: string): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? '' : shortDateFormat.format(date);
}

/** `1 premio` / `3 premios` (con separador de miles). */
export function pluralize(count: number, one: string, many: string): string {
  return `${formatNumber(count)} ${count === 1 ? one : many}`;
}
