import type { QueryClient } from '@tanstack/react-query';
import { createRootRouteWithContext, HeadContent, Outlet } from '@tanstack/react-router';

import { EnvBannerFrame } from '@/components/layout/env-banner';
import { Modal401 } from '@/components/modal-401/modal-401';
import { Toaster } from '@/components/ui/sonner';
import { TooltipProvider } from '@/components/ui/tooltip';
import { QueryDevtools } from '@/features/tanstack-query/components/query-devtools';
import { NotFoundPage } from '@/features/tanstack-router/components/not-found-page';
import { RouteErrorFallback } from '@/features/tanstack-router/components/route-error';
import { RouterDevtools } from '@/features/tanstack-router/components/router-devtools';

export interface RouterContext {
  queryClient: QueryClient;
}

export const Route = createRootRouteWithContext<RouterContext>()({
  head: () => ({ meta: [{ title: 'Álbum Axis' }] }),
  component: RootComponent,
  notFoundComponent: NotFoundPage,
  errorComponent: RouteErrorFallback,
});

function RootComponent() {
  return (
    <>
      <HeadContent />
      <TooltipProvider>
        <EnvBannerFrame>
          <Outlet />
        </EnvBannerFrame>
      </TooltipProvider>
      <Modal401 />
      <Toaster position="bottom-right" richColors closeButton />
      <QueryDevtools />
      <RouterDevtools />
    </>
  );
}
