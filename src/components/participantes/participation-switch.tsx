import { Switch } from '@/components/ui/switch';
import { formatDateTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { ParticipanteEvento } from '@/types/participants/event-participants.type';

interface ParticipationSwitchProps {
  participante: ParticipanteEvento;
  /** `true` al encender (incluir), `false` al apagar (abre el diálogo para excluir). */
  onToggle: (participante: ParticipanteEvento, participa: boolean) => void;
  /** Id del participante con un cambio en curso: su switch queda deshabilitado. */
  pendingId: string | null;
}

/**
 * "Participa en los sorteos": encendido es lo normal y pasa casi inadvertido; "Excluido" se destaca,
 * con el motivo y la fecha debajo. El switch sigue al dato del servidor: al cancelar el diálogo de
 * exclusión queda encendido.
 */
export function ParticipationSwitch({
  participante,
  onToggle,
  pendingId,
}: ParticipationSwitchProps) {
  const participa = !participante.excluido;
  const { name } = participante.persona;
  const { exclusion } = participante;

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-2.5">
        <Switch
          checked={participa}
          disabled={pendingId === participante.id}
          onCheckedChange={(next) => onToggle(participante, next)}
          aria-label={participa ? `Excluir a ${name} del sorteo` : `Incluir a ${name} en el sorteo`}
        />
        <span
          className={cn(
            'text-sm',
            participa ? 'text-muted-foreground' : 'font-medium text-foreground',
          )}
          aria-hidden
        >
          {participa ? 'Participa en los sorteos' : 'Excluido'}
        </span>
      </div>
      {exclusion && (
        <p className="text-sm text-muted-foreground">
          {exclusion.motivo} · {formatDateTime(exclusion.fecha)}
        </p>
      )}
    </div>
  );
}
