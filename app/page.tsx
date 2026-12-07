import React, { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { getAuthenticatedUser } from '@/lib/rbac';

async function RootRedirectGate(): Promise<React.ReactNode> {
  const user = await getAuthenticatedUser();
  redirect(user ? '/dashboard' : '/login');
}

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-dvh items-center justify-center bg-[#F8F9FB]">
          <div className="flex items-center gap-2.5 text-xs font-medium text-slate-500">
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-slate-300 border-t-[#635BDB]" />
            Loading ArthoVista Workspace...
          </div>
        </div>
      }
    >
      <RootRedirectGate />
    </Suspense>
  );
}
