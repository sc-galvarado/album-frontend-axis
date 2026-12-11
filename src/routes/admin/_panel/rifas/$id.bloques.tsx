import { createFileRoute } from '@tanstack/react-router';

import { pageTitle } from '@/lib/page-title';
import { RifaBloquesPage } from '@/pages/rifa-bloques-page';

export const Route = createFileRoute('/admin/_panel/rifas/$id/bloques')({
  head: () => pageTitle('Rifa'),
  component: RouteComponent,
});

function RouteComponent() {
  const { id } = Route.useParams();
  return <RifaBloquesPage raffleId={id} />;
}
