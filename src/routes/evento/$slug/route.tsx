import { useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import {
  createFileRoute,
  Outlet,
  redirect,
  useLocation,
  useNavigate,
  useRouter,
  type ErrorComponentProps,
} from '@tanstack/react-router';

import {
  EventLoadErrorScreen,
  EventUnavailableScreen,
  NotListedScreen,
} from '@/components/evento/event-entry-screens';
import { EventLayout, EventLayoutSkeleton } from '@/components/evento/event-layout';
import { uploadRunner } from '@/features/uploads/upload-runner';
import { getApiErrorInfo, getErrorStatus } from '@/features/axios/helpers/api-error.helper';
import { requireParticipantRegistration } from '@/features/tanstack-router/guards/require-participant.guard';
import { myEventOptions, participantKeys } from '@/queries/participants/participants.queries';
import { useParticipantStore } from '@/store/participant.store';

// /evento/$slug y todas sus páginas: piden el registro del teléfono (si no, van a `/?redirect=…`)
// y que la persona esté en la lista del evento (`GET /api/participantes/me/eventos/:slug`).
export const Route = createFileRoute('/evento/$slug')({
  beforeLoad: ({ location }) => requireParticipantRegistration(location.href),
  loader: async ({ context, params, location }) => {
    try {
      await context.queryClient.ensureQueryData(myEventOptions(params.slug));
    } catch (error) {
      // El token del teléfono ya no vale: se borra el registro y se vuelve a registrar.
      if (getErrorStatus(error) === 401) {
        useParticipantStore.getState().clear();
        context.queryClient.removeQueries({ queryKey: participantKeys.all });
        throw redirect({ to: '/', search: { redirect: location.href }, replace: true });
      }
      throw error;
    }
  },
  pendingMs: 150,
  pendingComponent: EventLayoutSkeleton,
  errorComponent: EventEntryError,
  component: EventRoute,
});

function EventRoute() {
  const { slug } = Route.useParams();
  const { data: evento } = useSuspenseQuery(myEventOptions(slug));
  const navigate = useNavigate();
  const href = useLocation({ select: (location) => location.href });
  const registered = useParticipantStore((state) => Boolean(state.token));
  const queryClient = useQueryClient();

  // Una subida rechazada porque el evento se finalizó: se vuelve a pedir el evento (y el listado)
  // para esconder los botones de subir.
  useEffect(
    () =>
      uploadRunner.onEventFinalized((finalizedSlug) => {
        void queryClient.invalidateQueries({ queryKey: participantKeys.myEvent(finalizedSlug) });
        void queryClient.invalidateQueries({ queryKey: participantKeys.myEvents() });
      }),
    [queryClient],
  );

  // Un 401 de una subida (o de cualquier llamada del participante) borra el registro del
  // teléfono: se vuelve al registro y, al registrarse, a esta página. Solo mientras la ruta sigue
  // siendo del evento: la propia navegación a `/` cambia `href` antes de desmontar esta ruta.
  useEffect(() => {
    if (!registered && href.startsWith('/evento/')) {
      void navigate({ to: '/', search: { redirect: href }, replace: true });
    }
  }, [registered, href, navigate]);

  return (
    <EventLayout evento={evento}>
      <Outlet />
    </EventLayout>
  );
}

/** 403 (no está en la lista), 404 (evento no disponible) y el resto (con "Reintentar"). */
function EventEntryError({ error, reset }: ErrorComponentProps) {
  const { slug } = Route.useParams();
  const router = useRouter();
  // Vuelve a pedir el evento (el error no queda en el caché de Query).
  const retry = () => {
    reset();
    void router.invalidate();
  };
  const info = getApiErrorInfo(error);
  if (info.status === 403) return <NotListedScreen slug={slug} message={info.message} />;
  if (info.status === 404) return <EventUnavailableScreen />;
  return <EventLoadErrorScreen title={info.title} message={info.message} onRetry={retry} />;
}
