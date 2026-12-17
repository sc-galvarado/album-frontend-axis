import { Link } from '@tanstack/react-router';

import { LogoAxis } from '@/components/brand/logo-axis';
import { Button } from '@/components/ui/button';

export function NotFoundPage() {
  return (
    <main className="flex min-h-[calc(100svh-var(--env-banner-h))] flex-col items-center justify-center gap-6 px-6 py-10 text-center">
      <LogoAxis />
      <h1 className="text-3xl font-black tracking-wide text-brand uppercase">
        Esta página no existe
      </h1>
      <p className="max-w-md text-muted-foreground">
        Revisa la dirección o vuelve al inicio. Si llegaste con un QR, puede que ya no esté
        disponible.
      </p>
      <Button asChild>
        <Link to="/">Ir al inicio</Link>
      </Button>
    </main>
  );
}
