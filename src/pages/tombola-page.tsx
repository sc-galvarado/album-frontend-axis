import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { useCallback, useEffect } from 'react';
import { toast } from 'sonner';

import { DrawScreen } from '@/components/tombola/draw-screen';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { getApiErrorInfo, getErrorStatus } from '@/features/axios/helpers/api-error.helper';
import { raffleDrawOptions } from '@/queries/raffles/raffles.queries';

const RAFFLE_GONE_MESSAGE = 'Ese sorteo ya no existe.';

/**
 * `/tombola/$sorteoId`: la tómbola, a pantalla completa y fuera del panel. Si el sorteo no
 * existe avisa con un toast y vuelve a `/admin/sorteos`.
 */
export function TombolaPage({ raffleId }: { raffleId: string }) {
  const navigate = useNavigate();
  const query = useQuery(raffleDrawOptions(raffleId));
  const gone = query.isError && getErrorStatus(query.error) === 404;
  const { refetch } = query;

  useEffect(() => {
    if (!gone) return;
    toast.warning(RAFFLE_GONE_MESSAGE);
    void navigate({ to: '/admin/sorteos', replace: true });
  }, [gone, navigate]);

  const reload = useCallback(async () => {
    const result = await refetch();
    return result.data ?? null;
  }, [refetch]);

  if (query.data) return <DrawScreen data={query.data} onReload={reload} />;

  if (query.isError && !gone) {
    const info = getApiErrorInfo(query.error);
    return (
      <div className="flex min-h-[calc(100svh-var(--env-banner-h))] w-full flex-col items-center justify-center gap-4 bg-noche p-6 text-center text-brand-foreground">
        <h1 className="text-2xl font-black uppercase">{info.title}</h1>
        <p>{info.message}</p>
        <div className="flex gap-3">
          <Button variant="secondary" size="lg" onClick={() => void refetch()}>
            Reintentar
          </Button>
          <Button asChild variant="outline" size="lg">
            <Link to="/admin/sorteos">Volver a los sorteos</Link>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[calc(100svh-var(--env-banner-h))] w-full bg-noche p-8">
      <Skeleton
        className="h-24 w-full bg-white/10"
        role="status"
        aria-label="Cargando la tómbola"
      />
    </div>
  );
}
