import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { ArrowLeft, FileArchive, LoaderCircle, Play, RotateCw } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';

import { PhotoDialogsHost } from '@/components/fotos/photo-dialogs-host';
import {
  PhotoModerationList,
  PhotoModerationSkeleton,
} from '@/components/fotos/photo-moderation-list';
import { FinalizedChip } from '@/components/evento/finalized-chip';
import { LiveIndicator } from '@/components/evento/live-indicator';
import { NewPhotosPill } from '@/components/evento/new-photos-pill';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { flattenAdmin } from '@/features/moderacion/moderation-cache';
import { getApiErrorInfo, getErrorStatus } from '@/features/axios/helpers/api-error.helper';
import { useModerationStream } from '@/hooks/use-moderation-stream';
import { formatDate, formatNumber } from '@/lib/format';
import { albumZipUrl } from '@/lib/photo-admin';
import { useVisibilityMutation } from '@/mutation/photos/moderation.mutation';
import { eventDetailOptions } from '@/queries/events/events.queries';
import { PhotoRanking } from '@/components/fotos/photo-ranking';
import { adminPhotosOptions, adminSummaryOptions } from '@/queries/photos/photos.queries';
import { PHOTO_STATES } from '@/schemas/photos/photos.schema';
import { selectPending, useAlbumLiveStore } from '@/store/album-live.store';
import type { Evento } from '@/types/events/events.type';
import type { FotoAdmin, PhotoState } from '@/types/photos/photos.type';

const EVENT_GONE_MESSAGE = 'Ese evento ya no existe.';
const NO_VISIBLE_MESSAGE = 'El álbum todavía no tiene fotos visibles.';
/** Hasta dónde (px) desde arriba se considera "arriba de todo": ahí las fotos nuevas entran solas. */
const TOP_THRESHOLD = 120;

const STATE_LABELS: Record<PhotoState, string> = {
  todas: 'Todas',
  visibles: 'Visibles',
  ocultas: 'Ocultas',
};

function BackLink() {
  return (
    <Link
      to="/admin/eventos"
      className="inline-flex h-11 w-fit items-center gap-2 rounded-full px-1 text-sm font-medium text-brand underline-offset-4 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50"
    >
      <ArrowLeft className="size-4" aria-hidden />
      Eventos
    </Link>
  );
}

/**
 * `/admin/eventos/$id/fotos`: la moderación de las fotos de un evento. Si el evento no existe
 * avisa con un toast y vuelve a Eventos.
 */
export function ModeracionPage({ eventoId }: { eventoId: string }) {
  const navigate = useNavigate();
  const eventQuery = useQuery(eventDetailOptions(eventoId));
  const gone = eventQuery.isError && getErrorStatus(eventQuery.error) === 404;

  useEffect(() => {
    if (!gone) return;
    toast.warning(EVENT_GONE_MESSAGE);
    void navigate({ to: '/admin/eventos', replace: true });
  }, [gone, navigate]);

  if (eventQuery.isError && !gone) {
    const info = getApiErrorInfo(eventQuery.error);
    return (
      <section className="mx-auto flex w-full max-w-6xl flex-col gap-6">
        <BackLink />
        <Alert variant="destructive">
          <AlertTitle>{info.title}</AlertTitle>
          <AlertDescription className="flex flex-col items-start gap-3">
            {info.message}
            <Button variant="outline" size="sm" onClick={() => void eventQuery.refetch()}>
              Reintentar
            </Button>
          </AlertDescription>
        </Alert>
      </section>
    );
  }

  if (!eventQuery.data) {
    return (
      <section className="mx-auto flex w-full max-w-6xl flex-col gap-6">
        <BackLink />
        <Skeleton className="h-16 w-full" role="status" aria-label="Cargando el evento" />
      </section>
    );
  }

  return <Moderation evento={eventQuery.data.evento} />;
}

function Moderation({ evento }: { evento: Evento }) {
  const eventoId = evento.id;
  const { estado = 'todas' } = useSearch({ from: '/admin/_panel/eventos/$id/fotos' });
  const navigate = useNavigate({ from: '/admin/eventos/$id/fotos' });
  const queryClient = useQueryClient();

  const query = useInfiniteQuery(adminPhotosOptions(eventoId, estado));
  const summary = useQuery(adminSummaryOptions(eventoId));
  const resumen = summary.data?.resumen ?? query.data?.pages[0]?.resumen;
  const pending = useAlbumLiveStore(selectPending(eventoId));
  const setAtTop = useAlbumLiveStore((state) => state.setAtTop);
  const clearPending = useAlbumLiveStore((state) => state.clearPending);
  const { setHidden } = useVisibilityMutation(eventoId);

  const [previewing, setPreviewing] = useState<FotoAdmin | null>(null);
  const [deleting, setDeleting] = useState<FotoAdmin | null>(null);

  // El canal en vivo se abre desde el `ultimoCambio` de la primera página (sin hueco con la lista).
  const firstPage = query.data?.pages[0];

  const { hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage } = query;
  const all = useMemo(() => flattenAdmin(query.data), [query.data]);
  // Las fotos retenidas por la píldora no se muestran hasta tocarla: la lista no se mueve.
  const fotos = useMemo(
    () => (pending.length ? all.filter((foto) => !pending.includes(foto.id)) : all),
    [all, pending],
  );

  useEffect(() => {
    const update = () => setAtTop(window.scrollY < TOP_THRESHOLD);
    update();
    window.addEventListener('scroll', update, { passive: true });
    return () => {
      window.removeEventListener('scroll', update);
      setAtTop(true);
    };
  }, [setAtTop]);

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

  const changeState = (value: string) => {
    const next = PHOTO_STATES.find((item) => item === value);
    if (!next) return; // ToggleGroup devuelve '' al soltar el activo: se ignora.
    void navigate({ search: { estado: next === 'todas' ? undefined : next }, replace: true });
  };

  const showPending = () => {
    clearPending(eventoId);
    window.scrollTo({
      top: 0,
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    });
  };

  const noVisible = resumen !== undefined && resumen.visibles === 0;

  // El ZIP es un enlace normal (el navegador lo baja en streaming). Antes se confirma que haya
  // fotos visibles: sin ellas el servidor da 409 (JSON) y el navegador guardaría ese JSON.
  const downloadZip = async (event: React.MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    const fresh = await queryClient.fetchQuery({ ...adminSummaryOptions(eventoId), staleTime: 0 });
    if (fresh.resumen.visibles === 0) {
      toast.error('No hay fotos para descargar', { description: NO_VISIBLE_MESSAGE });
      return;
    }
    const link = document.createElement('a');
    link.href = albumZipUrl(eventoId);
    link.download = '';
    document.body.append(link);
    link.click();
    link.remove();
  };

  const emptyMessage =
    estado === 'ocultas' ? 'No hay fotos ocultas.' : 'Todavía no hay fotos en este evento.';

  let content;
  if (query.isError && !query.data) {
    const info = getApiErrorInfo(query.error);
    content = (
      <Alert variant="destructive">
        <AlertTitle>{info.title}</AlertTitle>
        <AlertDescription className="flex flex-col items-start gap-3">
          {info.message}
          <Button variant="outline" size="sm" onClick={() => void query.refetch()}>
            Reintentar
          </Button>
        </AlertDescription>
      </Alert>
    );
  } else if (!query.data) {
    content = <PhotoModerationSkeleton />;
  } else if (fotos.length === 0 && !hasNextPage) {
    content = (
      <p className="rounded-lg border bg-card px-4 py-10 text-center text-muted-foreground">
        {emptyMessage}
      </p>
    );
  } else {
    content = (
      <>
        <PhotoModerationList
          fotos={fotos}
          onOpen={setPreviewing}
          onToggleHidden={(foto) => setHidden(foto, !foto.oculta)}
          onDelete={setDeleting}
        />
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
          ) : null}
        </div>
      </>
    );
  }

  return (
    <section className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <BackLink />

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p
            data-testid="moderation-eyebrow"
            className="text-xs font-bold tracking-widest text-muted-foreground uppercase"
          >
            Moderación{resumen ? ` · ${formatNumber(resumen.total)} fotos` : ''}
          </p>
          <h1 className="text-2xl font-black tracking-wide uppercase md:text-3xl">{evento.name}</h1>
          <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            {formatDate(evento.eventDate)}
            <FinalizedChip finalizadoEn={evento.finalizadoEn} />
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild size="lg" variant="secondary">
            <a href={`/admin/presentacion/${eventoId}`} target="_blank" rel="noopener noreferrer">
              <Play />
              Presentación
            </a>
          </Button>
          <Button
            asChild
            size="lg"
            aria-disabled={noVisible}
            className={noVisible ? 'pointer-events-none opacity-50' : undefined}
          >
            <a
              href={albumZipUrl(eventoId)}
              download
              onClick={(event) => void downloadZip(event)}
              tabIndex={noVisible ? -1 : undefined}
            >
              <FileArchive />
              Descargar todo (ZIP)
            </a>
          </Button>
        </div>
      </div>

      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <ToggleGroup
          type="single"
          variant="outline"
          value={estado}
          onValueChange={changeState}
          aria-label="Filtrar por estado"
          className="w-full md:w-auto"
        >
          {PHOTO_STATES.map((item) => (
            <ToggleGroupItem
              key={item}
              value={item}
              className="h-11 flex-1 data-[state=on]:bg-brand data-[state=on]:text-brand-foreground data-[state=on]:hover:bg-brand data-[state=on]:hover:text-brand-foreground md:flex-none"
            >
              {STATE_LABELS[item]}
              {resumen ? ` · ${formatNumber(resumen[item === 'todas' ? 'total' : item])}` : ''}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <LiveIndicator slug={eventoId} />
      </div>

      <PhotoRanking eventoId={eventoId} />

      <NewPhotosPill count={pending.length} onClick={showPending} />

      {content}

      <PhotoDialogsHost
        eventoId={eventoId}
        previewing={previewing}
        onClosePreview={() => setPreviewing(null)}
        deleting={deleting}
        onCloseDelete={() => setDeleting(null)}
      />
      {firstPage && <ModerationLive eventoId={eventoId} desde={firstPage.ultimoCambio} />}
    </section>
  );
}

/** Abre el canal en vivo (se monta recién cuando la primera página ya llegó, con su `ultimoCambio`). */
function ModerationLive({ eventoId, desde }: { eventoId: string; desde: number }) {
  useModerationStream(eventoId, desde, true);
  return null;
}
