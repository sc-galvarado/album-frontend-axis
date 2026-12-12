import { createFileRoute, Outlet } from '@tanstack/react-router';

import { TombolaLayout } from '@/components/layout/tombola-layout';
import { requireAdminSession } from '@/features/tanstack-router/guards/require-admin.guard';

// La tómbola la maneja el Admin: pide su sesión.
export const Route = createFileRoute('/_tombola')({
  beforeLoad: ({ context, location }) => requireAdminSession(context.queryClient, location.href),
  component: () => (
    <TombolaLayout>
      <div className="flex flex-1">
        <Outlet />
      </div>
    </TombolaLayout>
  ),
});
