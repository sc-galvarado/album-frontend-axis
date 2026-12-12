import { createFileRoute } from '@tanstack/react-router';

import { pageTitle } from '@/lib/page-title';
import { SorteosPage } from '@/pages/sorteos-page';
import { sorteosSearchSchema } from '@/schemas/raffles/raffles.schema';

// El evento elegido (`evento`) vive en la URL.
export const Route = createFileRoute('/admin/_panel/sorteos/')({
  validateSearch: sorteosSearchSchema,
  head: () => pageTitle('Sorteos'),
  component: SorteosPage,
});
