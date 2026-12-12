import { createFileRoute } from '@tanstack/react-router';

import { pageTitle } from '@/lib/page-title';
import { SorteoResultadosPage } from '@/pages/sorteo-resultados-page';

export const Route = createFileRoute('/admin/_panel/sorteos/$id/resultados')({
  head: () => pageTitle('Resultados'),
  component: RouteComponent,
});

function RouteComponent() {
  const { id } = Route.useParams();
  return <SorteoResultadosPage raffleId={id} />;
}
