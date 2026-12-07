import React, { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { WorkspaceProvider } from '@/features/providers';
import { getAuthenticatedUser } from '@/lib/rbac';
import { loadHrWorkspaceReferenceBundle } from '@/lib/workspace-loader';

async function AdminFinanceAccessGuard({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getAuthenticatedUser();
  if (!user) {
    redirect('/login?next=/admin/finance-access');
  }

  const refBundle = await loadHrWorkspaceReferenceBundle(user);

  return (
    <WorkspaceProvider initialBundle={refBundle} skipAutoFetch>
      <DashboardLayout>{children}</DashboardLayout>
    </WorkspaceProvider>
  );
}

export default function AdminFinanceAccessLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-dvh items-center justify-center bg-[#F8F9FB]">
          <div className="flex items-center gap-2.5 text-xs font-medium text-slate-500">
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-slate-300 border-t-[#635BDB]" />
            Loading Finance access console...
          </div>
        </div>
      }
    >
      <AdminFinanceAccessGuard>{children}</AdminFinanceAccessGuard>
    </Suspense>
  );
}
