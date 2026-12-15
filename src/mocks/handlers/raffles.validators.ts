import type { SorteoEstado } from '@/types/raffles/raffles.type';

/** Tipos y validaciones mínimas de los mocks de sorteos (las del backend, simplificadas). */
export interface MockRaffle {
  id: string;
  eventoId: string;
  nombre: string;
  descripcion: string | null;
  fecha: string;
  estado: SorteoEstado;
}

export interface MockPrize {
  id: string;
  raffleId: string;
  nombre: string;
  cantidad: number;
  orden: number;
}

type Issue = { path: string; message: string };
type Result<T> = { value: T; error?: undefined } | { value?: undefined; error: Issue };

const NAME_PRIZE = 'Escribí el nombre del premio (2 a 120 caracteres).';
const QUANTITY = 'La cantidad tiene que ser un número entero entre 1 y 1000.';

function asRecord(body: unknown): Record<string, unknown> {
  return typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {};
}

function checkPrizeName(value: unknown): Issue | null {
  const name = typeof value === 'string' ? value.trim() : '';
  return name.length < 2 || name.length > 120 ? { path: 'nombre', message: NAME_PRIZE } : null;
}

function checkQuantity(value: unknown): Issue | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 1000
    ? null
    : { path: 'cantidad', message: QUANTITY };
}

export function crearPremio(body: unknown): Result<{ nombre: string; cantidad: number }> {
  const data = asRecord(body);
  const error = checkPrizeName(data.nombre) ?? checkQuantity(data.cantidad);
  if (error) return { error };
  return { value: { nombre: String(data.nombre).trim(), cantidad: Number(data.cantidad) } };
}

export function editarPremio(body: unknown, prize: MockPrize): Result<MockPrize> {
  const data = asRecord(body);
  if (data.nombre !== undefined) {
    const error = checkPrizeName(data.nombre);
    if (error) return { error };
  }
  if (data.cantidad !== undefined) {
    const error = checkQuantity(data.cantidad);
    if (error) return { error };
  }
  if (typeof data.nombre === 'string') prize.nombre = data.nombre.trim();
  if (typeof data.cantidad === 'number') prize.cantidad = data.cantidad;
  return { value: prize };
}

export function editarSorteo(body: unknown, raffle: MockRaffle): Result<MockRaffle> {
  const data = asRecord(body);
  if (data.nombre !== undefined) {
    const name = typeof data.nombre === 'string' ? data.nombre.trim() : '';
    if (name.length < 3 || name.length > 120) {
      return {
        error: { path: 'nombre', message: 'Escribí el nombre del sorteo (3 a 120 caracteres).' },
      };
    }
    raffle.nombre = name;
  }
  if (data.descripcion !== undefined) {
    raffle.descripcion =
      typeof data.descripcion === 'string' && data.descripcion.trim() !== ''
        ? data.descripcion.trim()
        : null;
  }
  if (typeof data.fecha === 'string') raffle.fecha = data.fecha;
  return { value: raffle };
}

export interface MockBlock {
  id: string;
  raffleId: string;
  position: number;
  estado: 'pendiente' | 'sorteado';
  /** Feature 5, fase 5: cómo se sortea el bloque (sin `modo`, es `completo`). */
  modo?: 'completo' | 'uno-a-uno' | 'cinco-a-cinco';
}

export interface MockSlot {
  id: string;
  raffleId: string;
  prizeId: string;
  /** `null`: sin asignar. */
  blockId: string | null;
}
