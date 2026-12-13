import { Link, useNavigate } from '@tanstack/react-router';
import { useEffect, useReducer, useRef, useState, type ReactNode } from 'react';

import { LogoUnoBadge } from '@/components/brand/logo-uno';
import {
  EXIT_LINK_CLASS,
  ExitIcon,
  PresentationControls,
} from '@/components/presentacion/presentation-controls';
import {
  currentFoto,
  initialQueue,
  queueReducer,
  upcomingIds,
} from '@/features/presentation/presentation-queue';
import { useFullscreen } from '@/hooks/use-fullscreen';
import { useIdleControls } from '@/hooks/use-idle-controls';
import { usePresentationStream } from '@/hooks/use-presentation-stream';
import { useSwipe } from '@/hooks/use-swipe';
import { useWakeLock } from '@/hooks/use-wake-lock';
import { cn } from '@/lib/utils';
import type {
  Presentacion,
  PresentationChange,
  PresentationSource,
} from '@/types/photos/photos.type';

/** Cuánto dura cada foto. */
export const SLIDE_MS = 7_000;

const preloaded = new Map<string, HTMLImageElement>();
function preload(url: string): void {
  if (preloaded.has(url) || typeof Image === 'undefined') return;
  const image = new Image();
  image.src = url;
  preloaded.set(url, image);
  if (preloaded.size > 30) preloaded.delete(preloaded.keys().next().value as string);
}

function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName);
}

interface Props {
  source: PresentationSource;
  data: Presentacion;
  /** Vuelve a pedir la presentación; devuelve el nuevo `ultimoCambio` (o `null` si falló). */
  onReload: () => Promise<Presentacion | null>;
  exitLink: ReactNode;
}

/** El slideshow: cola, temporizador de 7 s, teclado, controles, deslizar y tiempo real. */
export function PresentationStage({ source, data, onReload, exitLink }: Props) {
  const [queue, dispatch] = useReducer(queueReducer, initialQueue, (base) =>
    queueReducer(base, { type: 'load', fotos: data.fotos }),
  );
  const [paused, setPaused] = useState(false);
  const [cycle, setCycle] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const { visible, poke } = useIdleControls();
  const fullscreen = useFullscreen(root);
  const navigate = useNavigate();
  useWakeLock(true);

  const reload = async (): Promise<number | null> => {
    const fresh = await onReload();
    if (!fresh) return null;
    dispatch({ type: 'load', fotos: fresh.fotos });
    return fresh.ultimoCambio;
  };

  const onChange = (change: PresentationChange) => {
    if (change.type === 'foto-nueva' || change.type === 'foto-visible') {
      preload(change.foto.urls.imagen);
      dispatch({ type: 'upsert', foto: change.foto });
    } else if (change.type === 'foto-actualizada') {
      dispatch({ type: 'update', foto: change.foto });
    } else if (change.type === 'foto-oculta' || change.type === 'foto-eliminada') {
      dispatch({ type: 'remove', id: change.id });
    }
  };

  const status = usePresentationStream({
    source,
    desde: data.ultimoCambio,
    onChange,
    onReload: reload,
  });

  const foto = currentFoto(queue);
  const next = () => {
    dispatch({ type: 'next' });
    setCycle((value) => value + 1);
  };
  const previous = () => {
    dispatch({ type: 'prev' });
    setCycle((value) => value + 1);
  };

  // Precarga lo que viene.
  useEffect(() => {
    for (const id of upcomingIds(queue)) {
      const item = queue.order.find((candidate) => candidate.id === id);
      if (item) preload(item.urls.imagen);
    }
  }, [queue]);

  // Cada foto dura 7 s; con una sola, el bucle simplemente la deja.
  useEffect(() => {
    if (paused || !foto) return undefined;
    const timer = setTimeout(next, SLIDE_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paused, foto?.id, cycle, queue.order.length]);

  // Teclado y control de presentaciones.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (isTyping(event.target) || event.ctrlKey || event.metaKey || event.altKey) return;
      poke();
      if (event.key === ' ' || event.code === 'Space') {
        event.preventDefault();
        setPaused((value) => !value);
      } else if (event.key === 'ArrowRight') {
        next();
      } else if (event.key === 'ArrowLeft') {
        previous();
      } else if (event.key === 'f' || event.key === 'F') {
        fullscreen.toggle();
      } else if (event.key === 'Escape') {
        fullscreen.exit();
        if (source.kind === 'admin') {
          void navigate({ to: '/admin/eventos/$id/fotos', params: { id: source.eventoId } });
        } else {
          void navigate({ to: '/evento/$slug/album', params: { slug: source.slug } });
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [poke, fullscreen.toggle, fullscreen.exit]);

  const swipe = useSwipe({ onPrevious: previous, onNext: next });

  return (
    <div
      ref={root}
      data-testid="presentation"
      data-count={queue.order.length}
      className={cn(
        'fixed inset-0 touch-pan-y overflow-hidden bg-noche text-brand-foreground select-none',
        !visible && 'cursor-none',
      )}
      onPointerMove={(event) => {
        poke();
        swipe.handlers.onPointerMove(event);
      }}
      onPointerDown={(event) => {
        poke();
        swipe.handlers.onPointerDown(event);
      }}
      onPointerUp={swipe.handlers.onPointerUp}
      onPointerCancel={swipe.handlers.onPointerCancel}
    >
      {foto ? (
        <>
          <img
            key={foto.id}
            data-testid="slide"
            data-foto-id={foto.id}
            src={foto.urls.imagen}
            alt={foto.descripcion ?? `Foto de ${foto.autor.nombre}`}
            draggable={false}
            onError={() => dispatch({ type: 'remove', id: foto.id })}
            className="absolute inset-0 size-full animate-[slideFade_500ms_ease-out] object-contain"
          />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-noche/90 via-noche/60 to-transparent px-6 pt-20 pb-8 md:px-12">
            {foto.descripcion && (
              <p
                data-testid="slide-description"
                className="max-w-4xl text-xl leading-snug font-bold md:text-3xl"
              >
                {foto.descripcion}
              </p>
            )}
            <p className="mt-1 text-sm opacity-85 md:text-lg">Subida por {foto.autor.nombre}</p>
          </div>
        </>
      ) : (
        <div className="flex size-full flex-col items-center justify-center gap-3 px-6 text-center">
          <p className="text-2xl font-black md:text-4xl">Todavía no hay fotos</p>
          <p className="text-base opacity-85 md:text-xl">
            Las fotos que se compartan van a aparecer acá.
          </p>
        </div>
      )}

      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center gap-3 bg-gradient-to-b from-noche/80 to-transparent p-4">
        <LogoUnoBadge size="sm" className="size-9 rounded-lg" />
        <p className="min-w-0 truncate text-sm font-bold md:text-lg">{data.evento.name}</p>
      </div>

      {paused && (
        <p
          data-testid="paused-mark"
          className="absolute top-16 right-4 rounded-full bg-noche/70 px-3 py-1 text-xs font-bold tracking-wider uppercase"
        >
          En pausa
        </p>
      )}

      <p
        data-testid="presentation-live"
        data-status={status}
        role="status"
        className={cn(
          'absolute top-4 right-4 rounded-full bg-noche/70 px-3 py-1 text-xs font-medium transition-opacity',
          !visible && status !== 'reconectando' && 'opacity-0',
        )}
      >
        {status === 'en-vivo'
          ? 'En vivo'
          : status === 'reconectando'
            ? 'Reconectando…'
            : 'Conectando…'}
      </p>

      <div
        data-testid="presentation-controls"
        data-visible={visible}
        aria-hidden={!visible}
        className={cn(
          'absolute inset-x-0 bottom-24 flex justify-center transition-opacity duration-300 md:bottom-28',
          !visible && 'pointer-events-none opacity-0',
        )}
      >
        <PresentationControls
          paused={paused}
          fullscreen={fullscreen.active}
          canFullscreen={fullscreen.supported}
          onPrevious={previous}
          onNext={next}
          onTogglePause={() => setPaused((value) => !value)}
          onToggleFullscreen={fullscreen.toggle}
          exit={exitLink}
        />
      </div>
    </div>
  );
}

/** El botón "Salir": un enlace con la apariencia de los controles. */
export function ExitLink({ source }: { source: PresentationSource }) {
  return source.kind === 'admin' ? (
    <Link
      to="/admin/eventos/$id/fotos"
      params={{ id: source.eventoId }}
      aria-label="Salir"
      className={EXIT_LINK_CLASS}
    >
      <ExitIcon />
    </Link>
  ) : (
    <Link
      to="/evento/$slug/album"
      params={{ slug: source.slug }}
      aria-label="Salir"
      className={EXIT_LINK_CLASS}
    >
      <ExitIcon />
    </Link>
  );
}
