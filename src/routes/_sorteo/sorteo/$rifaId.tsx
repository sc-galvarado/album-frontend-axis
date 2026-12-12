import { createFileRoute } from '@tanstack/react-router';

import { pageTitle } from '@/lib/page-title';
import { SorteoPage } from '@/pages/sorteo-page';

export const Route = createFileRoute('/_sorteo/sorteo/$rifaId')({
  head: () => pageTitle('Sorteo'),
  component: RouteComponent,
});

function RouteComponent() {
  const { rifaId } = Route.useParams();
  return <SorteoPage raffleId={rifaId} />;
}
