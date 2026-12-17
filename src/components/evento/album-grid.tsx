import { Link } from '@tanstack/react-router';
import { useState } from 'react';

import { useAlbumColumns } from '@/hooks/use-album-columns';
import { useAlbumLiveStore } from '@/store/album-live.store';
import { initialLayout, nextLayout, toColumns, type GridLayout } from '@/lib/masonry';
import type { Foto } from '@/types/photos/photos.type';

function Tile({ foto, entering, position }: { foto: Foto; entering: boolean; position: number }) {
  return (
    <Link
      to="/f/$photoId"
      params={{ photoId: foto.id }}
      onClick={() => useAlbumLiveStore.getState().setFromAlbum(true)}
      data-foto-id={foto.id}
      data-position={position}
      aria-label={foto.descripcion ?? 'Abrir foto'}
      className={
        'group relative block w-full overflow-hidden rounded-lg bg-muted outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50' +
        (entering ? ' motion-safe:animate-foto-entra' : '')
      }
    >
      <img
        src={foto.urls.miniatura}
        alt={foto.descripcion ?? 'Foto del álbum'}
        width={foto.ancho}
        height={foto.alto}
        loading="lazy"
        decoding="async"
        // El alto se reserva con la proporción real: la foto no hace saltar la grilla al cargar.
        style={{ aspectRatio: `${foto.ancho} / ${foto.alto}` }}
        className="block h-auto w-full object-cover"
      />
      {foto.descripcion && (
        <span className="absolute inset-x-0 bottom-0 line-clamp-2 bg-grafito/70 px-2 py-1.5 text-xs leading-snug text-white">
          {foto.descripcion}
        </span>
      )}
    </Link>
  );
}

/**
 * Grilla masonry de miniaturas. Cada foto se ubica en la columna más corta, en orden, y **conserva
 * su columna** mientras se queda: cargar más páginas o recibir una foto nueva no mueve las ya puestas.
 */
export function AlbumGrid({ fotos }: { fotos: readonly Foto[] }) {
  const columns = useAlbumColumns();
  const [layout, setLayout] = useState<GridLayout>(() => initialLayout(columns));
  const current = nextLayout(layout, fotos, columns);
  // Se actualiza durante el render (patrón de React para derivar estado): solo cuando cambia algo.
  if (current !== layout) setLayout(current);
  const { assignment, entering } = current;

  const positions = new Map(fotos.map((foto, index) => [foto.id, index]));
  const lists = toColumns(fotos, columns, assignment);
  return (
    <div data-testid="album-grid" className="flex items-start gap-2 md:gap-3">
      {lists.map((list, index) => (
        <div key={index} className="flex min-w-0 flex-1 flex-col gap-2 md:gap-3">
          {list.map((foto) => (
            <Tile
              key={foto.id}
              foto={foto}
              entering={entering.has(foto.id)}
              position={positions.get(foto.id) ?? 0}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

/** Esqueletos de la primera carga: columnas con alturas distintas. */
export function AlbumGridSkeleton() {
  const columns = useAlbumColumns();
  const heights = [170, 230, 140, 200, 180, 150];
  return (
    <div role="status" aria-label="Cargando fotos" className="flex items-start gap-2 md:gap-3">
      {Array.from({ length: columns }, (_, column) => (
        <div key={column} className="flex min-w-0 flex-1 flex-col gap-2 md:gap-3">
          {[0, 1, 2].map((row) => (
            <div
              key={row}
              style={{ height: heights[(column * 2 + row) % heights.length] }}
              className="w-full animate-pulse rounded-lg bg-muted"
            />
          ))}
        </div>
      ))}
    </div>
  );
}
