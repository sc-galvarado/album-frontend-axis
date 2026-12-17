import { useNavigate, useRouter } from '@tanstack/react-router';
import type { ReactNode } from 'react';

import { LogoAxis } from '@/components/brand/logo-axis';
import { useAlbumLiveStore } from '@/store/album-live.store';

/**
 * Marco oscuro (`grafito`) del detalle de una foto: cabecera con `← Álbum` y el logo. Si se llegó
 * desde la grilla, `← Álbum` vuelve atrás y la grilla queda donde estaba; si se llegó por un QR,
 * va al álbum del evento.
 */
export function PhotoShell({ slug, children }: { slug: string | null; children: ReactNode }) {
  const router = useRouter();
  const navigate = useNavigate();

  const back = () => {
    const fromAlbum = useAlbumLiveStore.getState().fromAlbum;
    useAlbumLiveStore.getState().setFromAlbum(false);
    if (fromAlbum) {
      router.history.back();
    } else if (slug) {
      void navigate({ to: '/evento/$slug/album', params: { slug } });
    } else {
      void navigate({ to: '/' });
    }
  };

  return (
    <div className="flex min-h-svh flex-col bg-grafito text-white">
      <header className="sticky top-0 z-40 flex min-h-16 items-center gap-3 bg-grafito/95 px-4 py-2 backdrop-blur">
        <button
          type="button"
          onClick={back}
          className="inline-flex h-11 items-center rounded-full px-3 text-sm font-bold outline-none hover:bg-white/10 focus-visible:ring-[3px] focus-visible:ring-white/60"
        >
          ← Álbum
        </button>
        <div className="flex-1" />
        <LogoAxis size="sm" />
      </header>
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col">{children}</main>
    </div>
  );
}
