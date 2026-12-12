import { createFileRoute } from '@tanstack/react-router';

import { pageTitle } from '@/lib/page-title';
import { SorteoBloquesPage } from '@/pages/sorteo-bloques-page';

export const Route = createFileRoute('/admin/_panel/sorteos/$id/bloques')({
  head: () => pageTitle('Sorteo'),
  component: RouteComponent,
});

function RouteComponent() {
  const { id } = Route.useParams();
  return <SorteoBloquesPage raffleId={id} />;
}
