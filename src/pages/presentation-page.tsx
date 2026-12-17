import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { RotateCw } from 'lucide-react';
import { useEffect } from 'react';
import { toast } from 'sonner';

import { ExitLink, PresentationStage } from '@/components/presentacion/presentation-stage';
import { Button } from '@/components/ui/button';
import { getApiErrorInfo, getErrorStatus } from '@/features/axios/helpers/api-error.helper';
import { presentationOptions } from '@/queries/photos/photos.queries';
import type { PresentationSource } from '@/types/photos/photos.type';

const EVENT_GONE_MESSAGE = 'Ese evento ya no existe.';

function DarkScreen({ children }: { children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 flex flex-col items-center justify-center gap-4 bg-grafito px-6 text-center text-brand-foreground">
      {children}
    </div>
  );
}

/**
 * La presentación a pantalla completa. Recibe de dónde salen los datos (participante por slug o
 * Admin por id): el resto (cola, controles, tiempo real) es lo mismo.
 */
export function PresentationPage({ source }: { source: PresentationSource }) {
  const navigate = useNavigate();
  const query = useQuery(presentationOptions(source));
  const gone = source.kind === 'admin' && query.isError && getErrorStatus(query.error) === 404;

  useEffect(() => {
    if (!gone) return;
    toast.warning(EVENT_GONE_MESSAGE);
    void navigate({ to: '/admin/eventos', replace: true });
  }, [gone, navigate]);

  if (query.data) {
    const { refetch } = query;
    return (
      <PresentationStage
        source={source}
        data={query.data}
        exitLink={<ExitLink source={source} />}
        onReload={async () => (await refetch()).data ?? null}
      />
    );
  }

  if (query.isError && !gone) {
    const info = getApiErrorInfo(query.error);
    return (
      <DarkScreen>
        <p role="alert" className="text-xl font-black">
          {info.title}
        </p>
        <p className="max-w-sm text-sm opacity-85">{info.message}</p>
        <Button type="button" onClick={() => void query.refetch()}>
          <RotateCw />
          Reintentar
        </Button>
      </DarkScreen>
    );
  }

  return (
    <DarkScreen>
      <p role="status" className="text-sm opacity-85">
        Cargando la presentación…
      </p>
    </DarkScreen>
  );
}
