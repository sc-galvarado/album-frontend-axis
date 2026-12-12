import { useEffect, useState } from 'react';

export const STAGE_WIDTH = 1920;
export const STAGE_HEIGHT = 1080;
/** Por debajo de este ancho el escenario no se escala: se apila. */
export const FLUID_BREAKPOINT = 900;

interface StageScale {
  /** `true`: layout apilado (celular y tablet vertical). */
  fluid: boolean;
  /** Escala del escenario de 1920 x 1080 para que entre en la ventana. */
  scale: number;
}

function bannerHeight(): number {
  const raw = getComputedStyle(document.documentElement).getPropertyValue('--env-banner-h');
  return Number.parseFloat(raw) || 0;
}

function measure(): StageScale {
  const width = window.innerWidth;
  const height = window.innerHeight - bannerHeight();
  return {
    fluid: width < FLUID_BREAKPOINT,
    scale: Math.min(width / STAGE_WIDTH, height / STAGE_HEIGHT),
  };
}

/** Como `fit()` del mockup: el escenario de 1920 x 1080 se escala según la ventana. */
export function useStageScale(): StageScale {
  const [state, setState] = useState<StageScale>(measure);

  useEffect(() => {
    const update = () => setState(measure());
    window.addEventListener('resize', update);
    document.addEventListener('fullscreenchange', update);
    update();
    return () => {
      window.removeEventListener('resize', update);
      document.removeEventListener('fullscreenchange', update);
    };
  }, []);

  return state;
}
