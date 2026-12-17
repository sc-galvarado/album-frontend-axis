import { createFileRoute } from '@tanstack/react-router';

import { PatternLayout } from '@/components/registro/pattern-layout';
import { validateParticipantRegistration } from '@/features/tanstack-router/guards/require-participant.guard';
import { pageTitle } from '@/lib/page-title';
import { InicioPage, InicioSkeleton } from '@/pages/inicio-page';
import { RegistroPage } from '@/pages/registro-page';
import { registroSearchSchema } from '@/schemas/participants/participants.schema';
import { useParticipantStore } from '@/store/participant.store';

// La raíz del sitio: sin registro en el teléfono, el formulario; con registro, el listado de
// álbumes. El Admin entra directo por /admin/login (sin link desde acá).
export const Route = createFileRoute('/')({
  validateSearch: registroSearchSchema,
  head: () => pageTitle('Inicio'),
  // Con un registro guardado, pregunta si el token sigue valiendo (un 401 lo borra).
  loader: ({ context }) => validateParticipantRegistration(context.queryClient),
  pendingComponent: () => (
    <PatternLayout>
      <InicioSkeleton />
    </PatternLayout>
  ),
  component: RouteComponent,
});

// El fondo (`PatternLayout`) es el mismo para las dos pantallas: al registrarse no se vuelve a montar
// (ni a animar), solo cambia la tarjeta.
function RouteComponent() {
  const registered = useParticipantStore((state) => Boolean(state.token && state.participante));
  return <PatternLayout>{registered ? <InicioPage /> : <RegistroPage />}</PatternLayout>;
}
