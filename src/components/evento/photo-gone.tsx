import { Link } from '@tanstack/react-router';
import { Info } from 'lucide-react';

import { Button } from '@/components/ui/button';

/** `404` (o la foto se ocultó o eliminó mientras estaba abierta): su enlace y su QR muestran este aviso. */
export function PhotoGone({ slug }: { slug: string | null }) {
  return (
    <div
      role="alert"
      className="mx-auto flex max-w-sm flex-col items-center gap-4 px-6 py-20 text-center"
    >
      <Info aria-hidden="true" className="size-8 text-muted" />
      <h1 className="text-xl font-bold">Esta foto ya no está disponible</h1>
      <p className="text-sm leading-relaxed text-white/80">
        Puede que la hayan eliminado o que la hayan ocultado.
      </p>
      <Button asChild size="lg">
        {slug ? (
          <Link to="/evento/$slug/album" params={{ slug }}>
            Ir al álbum
          </Link>
        ) : (
          <Link to="/">Ir al álbum</Link>
        )}
      </Button>
    </div>
  );
}
