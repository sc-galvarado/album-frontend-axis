import { createFileRoute } from '@tanstack/react-router';

import { pageTitle } from '@/lib/page-title';
import { RifasPage } from '@/pages/rifas-page';
import { rifasSearchSchema } from '@/schemas/raffles/raffles.schema';

// El evento elegido (`evento`) vive en la URL.
export const Route = createFileRoute('/admin/_panel/rifas/')({
  validateSearch: rifasSearchSchema,
  head: () => pageTitle('Rifas'),
  component: RifasPage,
});
