import { Flag } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { formatShortDateTime } from '@/lib/format';

/**
 * El chip `Finalizado` de un evento al que ya no se suben fotos. Con `withDate`, suma cuándo se
 * finalizó (`Finalizado · 17 dic, 22:40`). No se muestra si el evento sigue abierto.
 */
export function FinalizedChip({
  finalizadoEn,
  withDate = false,
}: {
  finalizadoEn: string | null;
  withDate?: boolean;
}) {
  if (!finalizadoEn) return null;
  const when = withDate ? formatShortDateTime(finalizadoEn) : '';
  return (
    <Badge variant="secondary" data-testid="finalized-chip">
      <Flag aria-hidden />
      {when ? `Finalizado · ${when}` : 'Finalizado'}
    </Badge>
  );
}
