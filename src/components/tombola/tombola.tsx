import { useEffect, useRef } from 'react';

import { REDUCED_FADE_MS } from '@/features/raffles/draw-timing';
import { themeColor } from '@/lib/theme-colors';

const WIDTH = 1000;
const HEIGHT = 640;
const CENTER = { x: 500, y: 270 };
const RADIUS = 236;
const BALL_R = 22;
const DECOR_BALLS = 36;
const TRAY_Y = 597;
const TRAVEL_MS = 620;

interface DrumBall {
  x: number;
  y: number;
  vx: number;
  vy: number;
  out: boolean;
}

interface ExitBall {
  label: string;
  x: number;
  y: number;
  r: number;
  from: { x: number; y: number };
  to: { x: number; y: number; r: number };
  start: number;
}

/** Colores del tema (los tokens UNO) leídos una sola vez: el canvas no entiende `var(...)`. */
function palette() {
  return {
    yellow: themeColor('--uno-amarillo'),
    ink: themeColor('--uno-azul-uno'),
    mid: themeColor('--uno-azul-medio'),
    grey: themeColor('--uno-gris-uno'),
    white: themeColor('--uno-blanco'),
  };
}

type Palette = ReturnType<typeof palette>;

function drawBall(
  g: CanvasRenderingContext2D,
  colors: Palette,
  x: number,
  y: number,
  r: number,
  label: string | null,
  alpha = 1,
) {
  g.save();
  g.globalAlpha = alpha;
  g.beginPath();
  g.arc(x, y, r, 0, 2 * Math.PI);
  g.fillStyle = label === null ? colors.white : colors.yellow;
  g.fill();
  g.lineWidth = Math.max(2, r * 0.1);
  g.strokeStyle = colors.grey;
  g.stroke();
  if (label !== null && r >= 13) {
    g.fillStyle = colors.ink;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `900 ${Math.round(r * 0.78)}px "Helvetica Neue", Arial, sans-serif`;
    g.fillText(label, x, y + 1);
  }
  g.restore();
}

/**
 * La tómbola: un bombo con bolas que gira (canvas propio, sin dependencias) y una bandeja donde
 * van cayendo las bolas ganadoras, en el orden en que llegaron de la API. El movimiento es solo
 * decorativo (`Math.random` mueve las bolas del bombo): lo que sale lo decidió el backend.
 */
export function Tombola({
  spinning,
  exits,
  total,
  reduced,
}: {
  spinning: boolean;
  /** Los números de las bolas que ya salieron, en orden. */
  exits: string[];
  /** Cuántas bolas van a salir en total (acomoda la bandeja). */
  total: number;
  reduced: boolean;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  // Lo que el bucle de animación lee en cada cuadro (se actualiza en un efecto, no al renderizar).
  const spinRef = useRef(spinning);
  const exitsRef = useRef(exits);
  const totalRef = useRef(total);
  const reducedRef = useRef(reduced);
  useEffect(() => {
    spinRef.current = spinning;
    exitsRef.current = exits;
    totalRef.current = total;
    reducedRef.current = reduced;
  }, [spinning, exits, total, reduced]);

  useEffect(() => {
    const element = canvas.current;
    const g = element?.getContext('2d');
    if (!element || !g) return;
    const colors = palette();
    let angle = 0;
    let handled = 0;
    let frame = 0;
    const balls: DrumBall[] = Array.from({ length: DECOR_BALLS }, () => ({
      x: CENTER.x + (Math.random() - 0.5) * RADIUS,
      y: CENTER.y + RADIUS * 0.25 + Math.random() * RADIUS * 0.5,
      vx: (Math.random() - 0.5) * 2,
      vy: 0,
      out: false,
    }));
    let outs: ExitBall[] = [];

    const addExit = (label: string, index: number, now: number) => {
      const n = Math.max(1, totalRef.current);
      const gap = Math.min(94, 940 / n);
      const radius = Math.max(5, Math.min(32, gap / 2 - 2));
      const source = balls.find((ball) => !ball.out) ?? { x: CENTER.x, y: CENTER.y };
      if ('out' in source) source.out = true;
      outs.push({
        label,
        x: source.x,
        y: source.y,
        r: BALL_R,
        from: { x: source.x, y: source.y },
        to: { x: CENTER.x + (index - (n - 1) / 2) * gap, y: TRAY_Y, r: radius },
        start: now,
      });
    };

    const step = () => {
      const spin = spinRef.current && !reducedRef.current;
      if (spin) angle += 0.09;
      const inside = balls.filter((ball) => !ball.out);
      for (const b of inside) {
        b.vy += 0.38;
        if (spin) {
          const dx = b.x - CENTER.x;
          const dy = b.y - CENTER.y;
          const d = Math.hypot(dx, dy) || 1;
          b.vx += (-dy / d) * 0.75 + (Math.random() - 0.5) * 1.6;
          b.vy += (dx / d) * 0.75 + (Math.random() - 0.5) * 1.6 - 0.25;
        }
        b.vx *= 0.992;
        b.vy *= 0.992;
        b.x += b.vx;
        b.y += b.vy;
        const dx = b.x - CENTER.x;
        const dy = b.y - CENTER.y;
        const d = Math.hypot(dx, dy);
        if (d > RADIUS - BALL_R) {
          const nx = dx / d;
          const ny = dy / d;
          b.x = CENTER.x + nx * (RADIUS - BALL_R);
          b.y = CENTER.y + ny * (RADIUS - BALL_R);
          const dot = b.vx * nx + b.vy * ny;
          if (dot > 0) {
            b.vx -= 1.75 * dot * nx;
            b.vy -= 1.75 * dot * ny;
          }
        }
      }
      for (let i = 0; i < inside.length; i += 1) {
        for (let j = i + 1; j < inside.length; j += 1) {
          const a = inside[i];
          const b = inside[j];
          if (!a || !b) continue;
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const d = Math.hypot(dx, dy);
          if (d > 0 && d < 2 * BALL_R) {
            const nx = dx / d;
            const ny = dy / d;
            const overlap = (2 * BALL_R - d) / 2;
            a.x -= nx * overlap;
            a.y -= ny * overlap;
            b.x += nx * overlap;
            b.y += ny * overlap;
            const rv = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
            if (rv < 0) {
              const k = rv * 0.9;
              a.vx += k * nx;
              a.vy += k * ny;
              b.vx -= k * nx;
              b.vy -= k * ny;
            }
          }
        }
      }
    };

    const draw = (now: number) => {
      g.clearRect(0, 0, WIDTH, HEIGHT);
      g.beginPath();
      g.arc(CENTER.x, CENTER.y, RADIUS, 0, 2 * Math.PI);
      g.fillStyle = 'rgba(255,255,255,.06)';
      g.fill();
      g.save();
      g.translate(CENTER.x, CENTER.y);
      g.rotate(angle);
      g.strokeStyle = 'rgba(255,255,255,.12)';
      g.lineWidth = 3;
      for (let k = 0; k < 6; k += 1) {
        g.rotate(Math.PI / 3);
        g.beginPath();
        g.moveTo(0, 0);
        g.lineTo(RADIUS, 0);
        g.stroke();
      }
      g.restore();
      g.fillStyle = colors.mid;
      g.fillRect(CENTER.x - 34, CENTER.y + RADIUS - 6, 68, 40);
      g.fillStyle = 'rgba(0,0,0,.22)';
      g.beginPath();
      g.roundRect(20, 560, 960, 74, 37);
      g.fill();
      for (const ball of balls) {
        if (!ball.out) drawBall(g, colors, ball.x, ball.y, BALL_R, null);
      }
      g.beginPath();
      g.arc(CENTER.x, CENTER.y, RADIUS, 0, 2 * Math.PI);
      g.lineWidth = 10;
      g.strokeStyle = colors.yellow;
      g.stroke();
      outs = outs.map((o) => {
        const t = Math.min(1, (now - o.start) / (reducedRef.current ? REDUCED_FADE_MS : TRAVEL_MS));
        if (reducedRef.current) {
          drawBall(g, colors, o.to.x, o.to.y, o.to.r, o.label, t);
          return o;
        }
        const chute = { x: CENTER.x, y: CENTER.y + RADIUS + 14 };
        let x: number;
        let y: number;
        let r = BALL_R;
        if (t < 0.4) {
          const q = t / 0.4;
          x = o.from.x + (chute.x - o.from.x) * q;
          y = o.from.y + (chute.y - o.from.y) * q;
        } else {
          const q = (t - 0.4) / 0.6;
          const e = 1 - Math.pow(1 - q, 3);
          x = chute.x + (o.to.x - chute.x) * e;
          y = chute.y + (o.to.y - chute.y) * e;
          r = BALL_R + (o.to.r - BALL_R) * e;
        }
        drawBall(g, colors, x, y, r, o.label);
        return o;
      });
    };

    const loop = (now: number) => {
      while (handled < exitsRef.current.length) {
        addExit(exitsRef.current[handled] ?? '', handled, now);
        handled += 1;
      }
      if (exitsRef.current.length < handled) {
        handled = exitsRef.current.length;
        outs = outs.slice(0, handled);
      }
      step();
      draw(now);
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <canvas
      ref={canvas}
      width={WIDTH}
      height={HEIGHT}
      data-testid="tombola"
      aria-label="Tómbola"
      role="img"
      className="h-auto w-full"
    />
  );
}
