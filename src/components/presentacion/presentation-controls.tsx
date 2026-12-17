import { ChevronLeft, ChevronRight, Maximize, Minimize, Pause, Play, X } from 'lucide-react';
import type { ReactNode } from 'react';

import { Button } from '@/components/ui/button';

interface Props {
  paused: boolean;
  fullscreen: boolean;
  canFullscreen: boolean;
  onPrevious: () => void;
  onNext: () => void;
  onTogglePause: () => void;
  onToggleFullscreen: () => void;
  /** El botón de salir (un enlace al álbum o a la moderación). */
  exit: ReactNode;
}

const BTN = 'size-11 rounded-full text-brand-foreground hover:bg-brand-foreground/15';

/** La botonera de la presentación (áreas de 44 px). El contenedor la esconde con la inactividad. */
export function PresentationControls({
  paused,
  fullscreen,
  canFullscreen,
  onPrevious,
  onNext,
  onTogglePause,
  onToggleFullscreen,
  exit,
}: Props) {
  return (
    <div className="flex items-center gap-1 rounded-full bg-grafito/70 p-1 backdrop-blur">
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className={BTN}
        aria-label="Anterior"
        onClick={onPrevious}
      >
        <ChevronLeft />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className={BTN}
        aria-label={paused ? 'Seguir' : 'Pausar'}
        onClick={onTogglePause}
      >
        {paused ? <Play /> : <Pause />}
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className={BTN}
        aria-label="Siguiente"
        onClick={onNext}
      >
        <ChevronRight />
      </Button>
      {canFullscreen && (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className={BTN}
          aria-label={fullscreen ? 'Salir de pantalla completa' : 'Pantalla completa'}
          onClick={onToggleFullscreen}
        >
          {fullscreen ? <Minimize /> : <Maximize />}
        </Button>
      )}
      {exit}
    </div>
  );
}

/** Estilo del botón de salir (un `Link` con el mismo aspecto que los demás). */
export const EXIT_LINK_CLASS =
  'inline-flex size-11 items-center justify-center rounded-full text-brand-foreground outline-none hover:bg-brand-foreground/15 focus-visible:ring-[3px] focus-visible:ring-ring/50';
export { X as ExitIcon };
