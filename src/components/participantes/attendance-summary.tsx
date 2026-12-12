import { Skeleton } from '@/components/ui/skeleton';
import { formatNumber } from '@/lib/format';
import type { Resumen } from '@/types/participants/event-participants.type';

const SMALL = [
  { key: 'invitados', label: 'Invitados' },
  { key: 'presentes', label: 'Presentes' },
  { key: 'excluidos', label: 'Excluidos' },
] as const;

/**
 * Resumen compacto de la asistencia del evento completo (no depende de la búsqueda ni del filtro):
 * "<presentes> de <total> llegaron", una barra de avance y los números chicos.
 */
export function AttendanceSummary({
  resumen,
  ganadores,
}: {
  resumen: Resumen | undefined;
  /** Ganadores del evento (de todos sus sorteos); `undefined` mientras carga. */
  ganadores?: number;
}) {
  if (!resumen) {
    return (
      <Skeleton className="h-24 w-full rounded-lg" role="status" aria-label="Cargando resumen" />
    );
  }

  if (resumen.total === 0) {
    return (
      <section
        aria-label="Resumen de asistencia"
        className="rounded-lg border bg-card px-5 py-4 text-muted-foreground"
      >
        Todavía nadie en la lista.
      </section>
    );
  }

  return (
    <section
      aria-label="Resumen de asistencia"
      className="flex flex-col gap-4 rounded-lg border bg-card p-5 md:flex-row md:items-center md:gap-8"
    >
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <p className="text-2xl leading-none font-black text-brand md:text-3xl">
          {formatNumber(resumen.presentes)} de {formatNumber(resumen.total)} llegaron
        </p>
        <div
          role="progressbar"
          aria-label="Asistencia"
          aria-valuemin={0}
          aria-valuemax={resumen.total}
          aria-valuenow={resumen.presentes}
          className="h-2.5 w-full overflow-hidden rounded-full bg-muted"
        >
          <div
            className="h-full rounded-full bg-success transition-[width]"
            style={{ width: `${Math.min(100, (resumen.presentes / resumen.total) * 100)}%` }}
          />
        </div>
      </div>
      <dl className="flex gap-6">
        {SMALL.map(({ key, label }) => (
          <div key={key}>
            <dd className="text-lg leading-none font-black tabular-nums">
              {formatNumber(resumen[key])}
            </dd>
            <dt className="mt-1 text-sm text-muted-foreground">{label}</dt>
          </div>
        ))}
        <div>
          <dd
            data-testid="summary-ganadores"
            className="text-lg leading-none font-black tabular-nums"
          >
            {ganadores === undefined ? '–' : formatNumber(ganadores)}
          </dd>
          <dt className="mt-1 text-sm text-muted-foreground">Ganadores</dt>
        </div>
      </dl>
    </section>
  );
}
