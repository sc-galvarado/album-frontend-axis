import { useSuspenseQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';

import { Button } from '@/components/ui/button';
import { formatTicket } from '@/lib/ticket';
import { myEventOptions } from '@/queries/participants/participants.queries';
import { useParticipantStore } from '@/store/participant.store';

/**
 * `/evento/$slug/boleto`: el boleto en grande, para mostrarle el teléfono a otra persona (alto
 * contraste, el número se lee a un metro). No dice si la persona está presente ni excluida.
 */
export function EventoBoletoPage({ slug }: { slug: string }) {
  const { data: evento } = useSuspenseQuery(myEventOptions(slug));
  const participante = useParticipantStore((state) => state.participante);

  return (
    <section className="mx-auto flex w-full max-w-md flex-col gap-6">
      <div className="flex flex-col items-center gap-3 rounded-2xl bg-brand px-6 py-10 text-center text-brand-foreground shadow-lg">
        <h1 className="text-sm font-bold tracking-[0.28em] uppercase">Tu boleto</h1>
        <p className="text-8xl leading-none font-black text-primary tabular-nums sm:text-9xl">
          {formatTicket(evento.boleto)}
        </p>
        <div className="flex flex-col gap-1">
          {participante && <p className="text-xl font-bold break-words">{participante.name}</p>}
          <p className="text-base break-words opacity-90">{evento.name}</p>
        </div>
      </div>
      <p className="text-center text-sm text-muted-foreground">
        Es tu número en los sorteos del evento.
      </p>
      <Button asChild size="lg" className="w-full">
        <Link to="/evento/$slug/album" params={{ slug }}>
          Ir al álbum
        </Link>
      </Button>
    </section>
  );
}
