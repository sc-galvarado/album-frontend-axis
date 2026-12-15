import { useEffect, useRef } from 'react';

import { themeColor } from '@/lib/theme-colors';

export interface ConfettiBurst {
  /** Cambia con cada ráfaga. */
  id: number;
  count: number;
  /** Desde dónde sale, como fracción del ancho y del alto (por defecto, el centro). */
  origin?: { x: number; y: number };
}

const DURATION_MS = 4_500;

/** Confeti en un canvas propio (colores del tema UNO). Es solo decoración: `Math.random` basta. */
export function Confetti({ burst }: { burst: ConfettiBurst | null }) {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const element = canvas.current;
    const g = element?.getContext('2d');
    if (!burst || !element || !g) return;
    const width = element.clientWidth || 1920;
    const height = element.clientHeight || 1080;
    element.width = width;
    element.height = height;
    const k = width / 1920;
    const colors = [
      '--uno-amarillo',
      '--uno-azul-acento',
      '--uno-blanco',
      '--uno-azul-medio',
      '--uno-gris-uno',
    ].map(themeColor);
    const pieces = Array.from({ length: burst.count }, () => ({
      x: width * (burst.origin?.x ?? 0.5) + (Math.random() - 0.5) * 400 * k,
      y: height * (burst.origin?.y ?? 0.52),
      vx: (Math.random() - 0.5) * 28 * k,
      vy: (-Math.random() * 28 - 8) * k,
      w: (10 + Math.random() * 12) * k,
      h: (6 + Math.random() * 8) * k,
      r: Math.random() * 6,
      vr: (Math.random() - 0.5) * 0.4,
      color: colors[Math.floor(Math.random() * colors.length)] ?? colors[0] ?? '',
    }));
    const start = performance.now();
    let frame = 0;
    const step = (now: number) => {
      g.clearRect(0, 0, width, height);
      for (const p of pieces) {
        p.vy += 0.55 * k;
        p.vx *= 0.99;
        p.x += p.vx;
        p.y += p.vy;
        p.r += p.vr;
        g.save();
        g.translate(p.x, p.y);
        g.rotate(p.r);
        g.fillStyle = p.color;
        g.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        g.restore();
      }
      if (now - start < DURATION_MS) frame = requestAnimationFrame(step);
      else g.clearRect(0, 0, width, height);
    };
    frame = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(frame);
      g.clearRect(0, 0, width, height);
    };
  }, [burst]);

  return (
    <canvas
      ref={canvas}
      aria-hidden
      data-testid="confetti"
      className="pointer-events-none absolute inset-0 z-25 size-full"
    />
  );
}
