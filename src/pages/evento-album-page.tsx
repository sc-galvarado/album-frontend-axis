import { useInfiniteQuery, useSuspenseQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Camera, LoaderCircle, Play, RotateCw, Share2 } from 'lucide-react';
import { useEffect, useMemo, useRef } from 'react';

import { AlbumGrid, AlbumGridSkeleton } from '@/components/evento/album-grid';
import { EventFinalizedNotice } from '@/components/evento/event-finalized-notice';
import { LiveIndicator } from '@/components/evento/live-indicator';
import { NewPhotosPill } from '@/components/evento/new-photos-pill';
import { Button } from '@/components/ui/button';
import { flattenAlbum } from '@/features/album/album-cache';
import { getApiErrorInfo } from '@/features/axios/helpers/api-error.helper';
import { useAlbumStream } from '@/hooks/use-album-stream';
import { formatDate } from '@/lib/format';
import { shareLink } from '@/lib/share';
import { albumOptions } from '@/queries/photos/photos.queries';
import { myEventOptions } from '@/queries/participants/participants.queries';
import { selectPending, useAlbumLiveStore } from '@/store/album-live.store';

/** Hasta dónde (px) desde arriba se considera "arriba de todo": ahí las fotos nuevas entran solas. */
const TOP_THRESHOLD = 120;

/** `/evento/$slug/album`: el álbum en tiempo real (grilla masonry con scroll infinito). */
export function EventoAlbumPage({ slug }: { slug: string }) {
  const { data: evento } = useSuspenseQuery(myEventOptions(slug));
  const query = useInfiniteQuery(albumOptions(slug));
  const pending = useAlbumLiveStore(selectPending(slug));
  const setAtTop = useAlbumLiveStore((state) => state.setAtTop);
  const clearPending = useAlbumLiveStore((state) => state.clearPending);
  // El canal arranca desde el `ultimoCambio` de la primera página: se abre cuando ya la tiene.
  useAlbumStream(slug, query.isSuccess);

  const { hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage } = query;
  const all = useMemo(() => flattenAlbum(query.data), [query.data]);
  // Las fotos retenidas por la píldora no se muestran hasta tocarla: la grilla no se mueve.
  const fotos = useMemo(
    () => (pending.length ? all.filter((foto) => !pending.includes(foto.id)) : all),
    [all, pending],
  );
  const total = query.data?.pages[0]?.total;
  const isEmpty = query.isSuccess && fotos.length === 0 && !hasNextPage;

  // ¿Arriba de todo? Decide si una foto nueva entra o va a la píldora.
  useEffect(() => {
    const update = () => setAtTop(window.scrollY < TOP_THRESHOLD);
    update();
    window.addEventListener('scroll', update, { passive: true });
    return () => {
      window.removeEventListener('scroll', update);
      setAtTop(true);
    };
  }, [setAtTop]);

  // Scroll infinito: al acercarse al final se pide la página que sigue.
  const sentinelRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = sentinelRef.current;
    if (!node || !hasNextPage || isFetchNextPageError) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting) && !isFetchingNextPage) {
          void fetchNextPage();
        }
      },
      { rootMargin: '600px 0px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage, fotos.length]);

  const showPending = () => {
    clearPending(slug);
    window.scrollTo({
      top: 0,
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    });
  };

  const finalized = evento.finalizadoEn !== null;
  const share = () => void shareLink(`${window.location.origin}/evento/${slug}`, evento.name);

  return (
    <section className="flex flex-col gap-5 pb-24 md:pb-0">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div className="flex flex-col gap-2">
          <p className="text-xs font-bold tracking-widest text-brand-accent uppercase">
            Álbum del evento
          </p>
          <h1 className="text-2xl leading-tight font-black tracking-wide uppercase md:text-3xl">
            {evento.name}
          </h1>
          {evento.description && (
            <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">
              {evento.description}
            </p>
          )}
          <p className="flex gap-2 text-sm text-muted-foreground">
            <span>{formatDate(evento.eventDate)}</span>
            {total !== undefined && (
              <>
                <span aria-hidden="true">·</span>
                <span data-testid="album-total">{total === 1 ? '1 foto' : `${total} fotos`}</span>
              </>
            )}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {/* En el celular el botón de subir flota abajo; en escritorio va acá. */}
          {!finalized && (
            <Button asChild size="lg" className="hidden md:inline-flex">
              <Link to="/evento/$slug/subir" params={{ slug }}>
                <Camera />
                Subir fotos
              </Link>
            </Button>
          )}
          <Button asChild size="lg" variant="secondary">
            <Link to="/evento/$slug/presentacion" params={{ slug }}>
              <Play />
              Presentación
            </Link>
          </Button>
          <Button type="button" size="lg" variant="outline" onClick={share}>
            <Share2 />
            Compartir
          </Button>
        </div>
      </div>

      {finalized && <EventFinalizedNotice />}

      <div className="flex items-center justify-between gap-3 border-b pb-3">
        <span className="text-xs font-bold tracking-wider text-muted-foreground uppercase">
          Más recientes primero
        </span>
        <LiveIndicator slug={slug} />
      </div>

      <NewPhotosPill count={pending.length} onClick={showPending} />

      {query.isPending ? (
        <AlbumGridSkeleton />
      ) : query.isError && !query.data ? (
        <div
          role="alert"
          className="flex flex-col items-center gap-3 rounded-xl border border-dashed px-6 py-12 text-center"
        >
          <p className="font-bold">No pudimos cargar el álbum</p>
          <p className="max-w-xs text-sm text-muted-foreground">
            {getApiErrorInfo(query.error).message}
          </p>
          <Button type="button" onClick={() => void query.refetch()}>
            <RotateCw />
            Reintentar
          </Button>
        </div>
      ) : isEmpty ? (
        <div className="flex flex-col items-center gap-4 rounded-xl border border-dashed px-6 py-12 text-center">
          <p className="max-w-xs text-sm leading-relaxed text-muted-foreground">
            {finalized ? 'Este evento no tiene fotos.' : 'Todavía no hay fotos. ¡Subí la primera!'}
          </p>
          {!finalized && (
            <Button asChild size="lg">
              <Link to="/evento/$slug/subir" params={{ slug }}>
                <Camera />
                Subir fotos
              </Link>
            </Button>
          )}
        </div>
      ) : (
        <>
          <AlbumGrid fotos={fotos} />
          <div ref={sentinelRef} className="flex min-h-12 items-center justify-center">
            {isFetchNextPageError ? (
              <div role="alert" className="flex flex-col items-center gap-2 text-sm">
                <p className="text-muted-foreground">No pudimos cargar más fotos.</p>
                <Button type="button" variant="outline" onClick={() => void fetchNextPage()}>
                  <RotateCw />
                  Reintentar
                </Button>
              </div>
            ) : hasNextPage ? (
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
                Cargando más fotos…
              </p>
            ) : (
              <p className="text-sm text-muted-foreground">No hay más fotos.</p>
            )}
          </div>
        </>
      )}

      {/* En el celular flota abajo, al alcance del pulgar (con el álbum vacío ya está el botón del aviso). */}
      {!isEmpty && !finalized && (
        <div className="fixed inset-x-4 bottom-4 z-30 md:hidden">
          <Button asChild size="lg" className="w-full shadow-lg">
            <Link to="/evento/$slug/subir" params={{ slug }}>
              <Camera />
              Subir fotos
            </Link>
          </Button>
        </div>
      )}
    </section>
  );
}
