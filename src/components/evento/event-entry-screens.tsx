import { Link, useNavigate } from '@tanstack/react-router';
import { useQueryClient } from '@tanstack/react-query';
import { RotateCw } from 'lucide-react';
import type { ReactNode } from 'react';

import { LogoAxis } from '@/components/brand/logo-axis';
import { BrandCard } from '@/components/registro/brand-card';
import { PatternLayout } from '@/components/registro/pattern-layout';
import { Button } from '@/components/ui/button';
import { participantKeys } from '@/queries/participants/participants.queries';
import { useParticipantStore } from '@/store/participant.store';

/** Tarjeta blanca sobre el fondo del registro, con el logo oficial (los avisos de la entrada). */
function EntryScreen({ title, children }: { title: string; children: ReactNode }) {
  return (
    <PatternLayout>
      <BrandCard className="motion-safe:animate-in motion-safe:fade-in">
        <header className="flex flex-col items-center gap-4 text-center">
          <LogoAxis />
          <h1 className="text-2xl leading-tight font-bold">{title}</h1>
        </header>
        {children}
      </BrandCard>
    </PatternLayout>
  );
}

function MyAlbumsLink() {
  return (
    <Link
      to="/"
      className="mx-auto flex h-11 w-fit items-center rounded-full px-4 text-sm font-medium text-secondary underline underline-offset-4 outline-none hover:text-secondary/80 focus-visible:ring-[3px] focus-visible:ring-ring/50"
    >
      Ver mis álbumes
    </Link>
  );
}

/**
 * `403 No estás en la lista`: el evento existe pero la identidad no está en su lista. La persona
 * puede registrarse con otra identidad ("Cambiar de persona") y vuelve al evento.
 */
export function NotListedScreen({
  slug,
  redirectTo,
  message,
}: {
  /** El evento al que volver tras cambiar de persona. */
  slug?: string;
  /** O una ruta cualquiera (por ejemplo la foto de un QR). */
  redirectTo?: string;
  message: string;
}) {
  const participante = useParticipantStore((state) => state.participante);
  const clear = useParticipantStore((state) => state.clear);
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const changePerson = () => {
    clear();
    queryClient.removeQueries({ queryKey: participantKeys.all });
    void navigate({
      to: '/',
      search: { redirect: redirectTo ?? `/evento/${slug ?? ''}` },
      replace: true,
    });
  };

  return (
    <EntryScreen title="No estás en la lista">
      <div className="flex flex-col gap-2 text-center text-sm leading-relaxed text-muted-foreground">
        <p>{message}</p>
        {participante && <p>Te registraste como {participante.name}.</p>}
      </div>
      <div className="flex flex-col gap-1">
        <Button type="button" size="lg" onClick={changePerson} className="w-full">
          ¿No sos vos? Cambiar de persona
        </Button>
        <MyAlbumsLink />
      </div>
    </EntryScreen>
  );
}

/** `404 Evento no disponible`: no hay evento con ese slug (o ya no existe). */
export function EventUnavailableScreen() {
  return (
    <EntryScreen title="Este evento ya no está disponible">
      <p className="text-center text-sm leading-relaxed text-muted-foreground">
        Puede que lo hayan cambiado o eliminado.
      </p>
      <MyAlbumsLink />
    </EntryScreen>
  );
}

/** Sin conexión u otro error: se puede reintentar; el registro del teléfono no se toca. */
export function EventLoadErrorScreen({
  title,
  message,
  onRetry,
}: {
  title: string;
  message: string;
  onRetry: () => void;
}) {
  return (
    <EntryScreen title={title}>
      <div role="alert" className="flex flex-col gap-4">
        <p className="text-center text-sm leading-relaxed text-muted-foreground">{message}</p>
        <Button type="button" size="lg" onClick={onRetry} className="w-full">
          <RotateCw />
          Reintentar
        </Button>
      </div>
    </EntryScreen>
  );
}
