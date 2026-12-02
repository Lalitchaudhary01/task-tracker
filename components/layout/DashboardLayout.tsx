'use client';

import React, { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Sidebar, SidebarContent } from './Sidebar';
import { Header } from './Header';
import { Modal } from '@/components/common/Modal';
import { ToastContainer } from '@/components/common/ToastContainer';
import { AccessDenied } from '@/components/common/AccessDenied';
import { CreateTaskDialog } from '@/components/tasks/CreateTaskDialog';
import { TaskDetailsDrawer } from '@/components/tasks/TaskDetailsDrawer';
import { CreateProjectDialog } from '@/components/projects/CreateProjectDialog';
import { useWorkspace } from '@/components/providers/WorkspaceProvider';
import { isRouteAllowedForUser } from '@/lib/auth-client';

export function DashboardLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { authReady, isAuthenticated, currentMember } = useWorkspace();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  useEffect(() => {
    if (authReady && !isAuthenticated) {
      const target =
        pathname && pathname.startsWith('/dashboard') && pathname !== '/dashboard'
          ? `/login?next=${encodeURIComponent(pathname)}`
          : '/login';
      router.replace(target);
    }
  }, [authReady, isAuthenticated, pathname, router]);

  if (!authReady || !isAuthenticated || !currentMember) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#F8F9FB]">
        <div className="flex items-center gap-2.5 text-xs font-medium text-slate-500">
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-slate-300 border-t-[#635BDB]" />
          {authReady ? 'Redirecting to sign in...' : 'Loading workspace...'}
        </div>
      </div>
    );
  }

  const routeAllowed = isRouteAllowedForUser(pathname, currentMember);

  return (
    <div className="flex min-h-dvh bg-[#F8F9FB]">
      <Sidebar />

      <div className="flex min-w-0 flex-1 flex-col overflow-x-hidden">
        <Header onOpenMobileNav={() => setMobileNavOpen(true)} />
        <main className="w-full min-w-0 flex-1 px-3 py-4 sm:px-4 sm:py-6 lg:px-8">
          {routeAllowed ? (
            children
          ) : (
            <AccessDenied
              title="Page Restricted (403)"
              description={`The ${currentMember.systemRole} role does not have permission to access ${pathname}.`}
            />
          )}
        </main>
      </div>

      {/* Mobile Navigation Drawer */}
      <Modal
        open={mobileNavOpen}
        onClose={() => setMobileNavOpen(false)}
        title="Navigation menu"
        variant="nav-drawer"
        hideHeader
        className="p-0"
      >
        <div className="-mx-5 -my-4 h-dvh">
          <SidebarContent
            isMobileDrawer
            onNavigate={() => setMobileNavOpen(false)}
          />
        </div>
      </Modal>

      {/* Global Interactive Modals & Drawers */}
      <CreateTaskDialog />
      <TaskDetailsDrawer />
      <CreateProjectDialog />
      <ToastContainer />
    </div>
  );
}
