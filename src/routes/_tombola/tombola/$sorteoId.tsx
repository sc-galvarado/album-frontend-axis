import { createFileRoute } from '@tanstack/react-router';

import { pageTitle } from '@/lib/page-title';
import { TombolaPage } from '@/pages/tombola-page';

export const Route = createFileRoute('/_tombola/tombola/$sorteoId')({
  head: () => pageTitle('Tómbola'),
  component: RouteComponent,
});

function RouteComponent() {
  const { sorteoId } = Route.useParams();
  return <TombolaPage raffleId={sorteoId} />;
}
