import { useQuery, useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { ChevronLeft, ChevronRight, Download, Pencil } from 'lucide-react';
import { useEffect, useState } from 'react';

import { EditDescriptionModal } from '@/components/evento/edit-description-modal';
import { PhotoGone } from '@/components/evento/photo-gone';
import { PhotoShell } from '@/components/evento/photo-shell';
import { Button } from '@/components/ui/button';
import { useAlbumStream } from '@/hooks/use-album-stream';
import { useSwipe } from '@/hooks/use-swipe';
import { formatDateTime } from '@/lib/format';
import { myEventOptions } from '@/queries/participants/participants.queries';
import { photoDetailOptions } from '@/queries/photos/photos.queries';
import { useAlbumLiveStore } from '@/store/album-live.store';

/** Precarga la imagen grande de una foto vecina (para que el deslizar sea instantáneo). */
function usePreloadNeighbor(id: string | null) {
  const queryClient = useQueryClient();
  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    void queryClient
      .fetchQuery(photoDetailOptions(id))
      .then((detail) => {
        if (!cancelled) new Image().src = detail.foto.urls.imagen;
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [id, queryClient]);
}

/** `/f/$photoId`: la foto grande, deslizable entre vecinas, con autor y descarga. */
export function FotoPage({ photoId }: { photoId: string }) {
  const { data } = useSuspenseQuery(photoDetailOptions(photoId));
  const { foto, evento, anteriorId, siguienteId, esMia } = data;
  const navigate = useNavigate();
  const gone = useAlbumLiveStore((state) => state.goneIds.includes(photoId));
  const [editing, setEditing] = useState(false);
  // `finalizadoEn` viene del evento de la persona (el detalle de la foto no lo trae).
  const { data: miEvento } = useQuery(myEventOptions(evento.slug));
  const finalized = Boolean(miEvento?.finalizadoEn);
  useAlbumStream(evento.slug);
  usePreloadNeighbor(anteriorId);
  usePreloadNeighbor(siguienteId);

  // `replace`: "atrás" vuelve al álbum y no recorre cada foto que se miró.
  const goTo = (id: string | null) => {
    if (id) void navigate({ to: '/f/$photoId', params: { photoId: id }, replace: true });
  };
  const previous = anteriorId ? () => goTo(anteriorId) : null;
  const next = siguienteId ? () => goTo(siguienteId) : null;
  const swipe = useSwipe({ onPrevious: previous, onNext: next });

  useEffect(() => {
    if (editing) return;
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      if (event.key === 'ArrowLeft') previous?.();
      if (event.key === 'ArrowRight') next?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (gone) {
    return (
      <PhotoShell slug={evento.slug}>
        <PhotoGone slug={evento.slug} />
      </PhotoShell>
    );
  }

  const downloadHref = `${foto.urls.imagen}?descargar=1`;

  return (
    <PhotoShell slug={evento.slug}>
      <div
        data-testid="photo-stage"
        {...swipe.handlers}
        className="relative flex touch-pan-y items-center justify-center px-2 select-none md:px-14"
      >
        <img
          key={foto.id}
          src={foto.urls.imagen}
          alt={foto.descripcion ?? 'Foto del álbum'}
          width={foto.ancho}
          height={foto.alto}
          draggable={false}
          style={{ transform: swipe.offset ? `translateX(${swipe.offset}px)` : undefined }}
          className="max-h-[68svh] w-auto max-w-full object-contain"
        />
        {anteriorId && (
          <Button
            type="button"
            size="icon"
            variant="secondary"
            aria-label="Foto anterior"
            onClick={() => goTo(anteriorId)}
            className="absolute top-1/2 left-2 hidden -translate-y-1/2 md:inline-flex"
          >
            <ChevronLeft />
          </Button>
        )}
        {siguienteId && (
          <Button
            type="button"
            size="icon"
            variant="secondary"
            aria-label="Foto siguiente"
            onClick={() => goTo(siguienteId)}
            className="absolute top-1/2 right-2 hidden -translate-y-1/2 md:inline-flex"
          >
            <ChevronRight />
          </Button>
        )}
      </div>

      <div className="flex flex-col gap-3 px-4 py-5 md:px-14">
        <p className="text-xs font-bold tracking-widest text-primary uppercase">{evento.name}</p>
        {foto.descripcion && <p className="text-base leading-relaxed">{foto.descripcion}</p>}
        <p className="text-sm text-white/80">Subida por {foto.autor.nombre}</p>
        <p className="text-sm text-white/60">
          {formatDateTime(foto.createdAt).replace(', ', ' · ')}
        </p>

        <div className="flex flex-wrap gap-2 pt-1">
          <Button asChild size="lg">
            <a href={downloadHref} download>
              <Download />
              Descargar
            </a>
          </Button>
          {esMia && !finalized && (
            <Button
              type="button"
              size="lg"
              variant="outline"
              onClick={() => setEditing(true)}
              className="border-white/60 bg-transparent text-white hover:bg-white/10 hover:text-white"
            >
              <Pencil />
              Editar descripción
            </Button>
          )}
        </div>
      </div>

      {editing && (
        <EditDescriptionModal
          open
          onOpenChange={setEditing}
          slug={evento.slug}
          fotoId={foto.id}
          initial={foto.descripcion}
        />
      )}
    </PhotoShell>
  );
}
