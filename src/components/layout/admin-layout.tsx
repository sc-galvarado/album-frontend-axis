import { Link, useMatchRoute } from '@tanstack/react-router';
import { CalendarDays, CircleUserRound, LogOut, Users } from 'lucide-react';
import type { ReactNode } from 'react';

import { LogoAxis } from '@/components/brand/logo-axis';
import { PatternBackground } from '@/components/registro/pattern-layout';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from '@/components/ui/sidebar';
import { useLogoutMutation } from '@/mutation/auth/logout.mutation';
import { useAuthStore } from '@/store/auth.store';

const NAV_ITEMS = [
  { to: '/admin/eventos', label: 'Eventos', icon: CalendarDays },
  { to: '/admin/participantes', label: 'Participantes', icon: Users },
] as const;

function AdminNav() {
  const matchRoute = useMatchRoute();
  const { isMobile, setOpenMobile } = useSidebar();

  return (
    <SidebarMenu>
      {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
        <SidebarMenuItem key={to}>
          <SidebarMenuButton
            asChild
            size="lg"
            isActive={Boolean(matchRoute({ to, fuzzy: true }))}
            className="text-base"
          >
            <Link
              to={to}
              onClick={() => {
                // En móvil el menú es un Sheet: se cierra al navegar.
                if (isMobile) setOpenMobile(false);
              }}
            >
              <Icon />
              <span>{label}</span>
            </Link>
          </SidebarMenuButton>
        </SidebarMenuItem>
      ))}
    </SidebarMenu>
  );
}

/** Pie del sidebar (y del Sheet en móvil): el Admin con sesión y "Cerrar sesión". */
function AdminSessionFooter() {
  const admin = useAuthStore((state) => state.admin);
  const logout = useLogoutMutation();

  return (
    <SidebarFooter className="gap-3 border-t border-sidebar-border px-4 py-4">
      {admin && (
        <p className="flex min-w-0 items-center gap-2 text-sm">
          <CircleUserRound className="size-5 shrink-0" aria-hidden />
          <span className="sr-only">Sesión iniciada como </span>
          <span className="truncate font-bold">{admin.username}</span>
        </p>
      )}
      <SidebarMenu>
        <SidebarMenuItem>
          <SidebarMenuButton
            size="lg"
            className="text-base"
            disabled={logout.isPending}
            onClick={() => logout.mutate()}
          >
            <LogOut />
            <span>{logout.isPending ? 'Cerrando sesión…' : 'Cerrar sesión'}</span>
          </SidebarMenuButton>
        </SidebarMenuItem>
      </SidebarMenu>
    </SidebarFooter>
  );
}

/**
 * Layout de admin (/admin/..., salvo /admin/login): Sidebar de shadcn (Grafito, ítem activo en
 * Cobre) en escritorio y Sheet en móvil (el propio Sidebar cambia a Sheet por debajo de 768px).
 * Detrás del contenido va el patrón de Axis sobre Mármol, y cada página se apoya en una superficie
 * blanca para que las tablas se lean bien.
 */
export function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <SidebarProvider className="min-h-[calc(100svh-var(--env-banner-h))]">
      <Sidebar>
        <div className=' border-2 border-amber-950'>
        <LogoAxis size="fill" className=" " />
        </div>

        
        <SidebarContent>
          <SidebarGroup>
            <SidebarGroupLabel className="text-sidebar-foreground/70 tracking-widest uppercase">
              Administración
            </SidebarGroupLabel>
            <SidebarGroupContent>
              <AdminNav />
            </SidebarGroupContent>
          </SidebarGroup>
        </SidebarContent>
        <AdminSessionFooter />
      </Sidebar>
      <SidebarInset>
        <header className="sticky top-(--env-banner-h) z-30 flex h-16 items-center gap-3 border-b-[5px] border-brand-accent bg-brand px-3 text-brand-foreground md:hidden">
          <SidebarTrigger
            aria-label="Abrir menú"
            className="size-11 text-brand-foreground hover:bg-brand-foreground/10 hover:text-brand-foreground"
          />
          <LogoAxis size="sm" className="w-fit" />
        </header>
        <main className="relative isolate w-full flex-1 px-3 py-4 md:px-8 md:py-8">
          <PatternBackground />
          <div className="mx-auto w-full max-w-6xl rounded-2xl border bg-card p-4 text-card-foreground shadow-xl shadow-grafito/10 md:p-6">
            {children}
          </div>
        </main>
      </SidebarInset>
    </SidebarProvider>
  );
}
