import { createFileRoute, Outlet } from '@tanstack/react-router';

import { SorteoLayout } from '@/components/layout/sorteo-layout';
import { requireAdminSession } from '@/features/tanstack-router/guards/require-admin.guard';

// La pantalla de sorteo la maneja el Admin: pide su sesión.
export const Route = createFileRoute('/_sorteo')({
  beforeLoad: ({ context, location }) => requireAdminSession(context.queryClient, location.href),
  component: () => (
    <SorteoLayout>
      <div className="flex flex-1">
        <Outlet />
      </div>
    </SorteoLayout>
  ),
});
