import React, { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { LoginClient } from '@/features/auth';
import { getAuthStatusAction } from '@/features/auth/actions/auth.actions';
import { WorkspaceProvider } from '@/features/providers';

function resolveSafeNextRedirect(raw?: string): string {
  if (
    raw &&
    (raw.startsWith('/dashboard') ||
      raw.startsWith('/admin') ||
      raw.startsWith('/finance') ||
      raw.startsWith('/hr') ||
      raw.startsWith('/analytics'))
  ) {
    return raw;
  }
  return '/dashboard';
}

async function LoginGateInner({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const [params, status] = await Promise.all([
    searchParams,
    getAuthStatusAction(),
  ]);

  if (status.authenticated) {
    redirect(resolveSafeNextRedirect(params.next));
  }

  return (
    <WorkspaceProvider skipAutoFetch>
      <LoginClient initialStatus={status} />
    </WorkspaceProvider>
  );
}

export default function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-dvh items-center justify-center bg-[#F8F9FB]">
          <div className="flex items-center gap-2.5 text-xs font-medium text-slate-500">
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-slate-300 border-t-[#635BDB]" />
            Preparing sign-in...
          </div>
        </div>
      }
    >
      <LoginGateInner searchParams={searchParams} />
    </Suspense>
  );
}
