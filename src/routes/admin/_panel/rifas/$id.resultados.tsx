import { createFileRoute } from '@tanstack/react-router';

import { pageTitle } from '@/lib/page-title';
import { RifaResultadosPage } from '@/pages/rifa-resultados-page';

export const Route = createFileRoute('/admin/_panel/rifas/$id/resultados')({
  head: () => pageTitle('Resultados'),
  component: RouteComponent,
});

function RouteComponent() {
  const { id } = Route.useParams();
  return <RifaResultadosPage raffleId={id} />;
}
