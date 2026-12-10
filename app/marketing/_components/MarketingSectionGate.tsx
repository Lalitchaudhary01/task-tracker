import React from 'react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowLeft, ShieldAlert } from 'lucide-react';
import { authorizeMarketingPageSection } from '@/features/marketing/lib/authorization';
import type {
  MarketingPermissionKey,
  MarketingPortalContextDTO,
} from '@/features/marketing/types';

export async function MarketingSectionGate({
  requiredPermission,
  redirectPath,
  render,
}: {
  requiredPermission: MarketingPermissionKey;
  redirectPath: string;
  render: (context: MarketingPortalContextDTO) => Promise<React.ReactNode>;
}) {
  const decision = await authorizeMarketingPageSection(requiredPermission);

  if (decision.status === 'UNAUTHENTICATED') {
    redirect(`/login?next=${encodeURIComponent(redirectPath)}`);
  }

  if (decision.status === 'FORBIDDEN_PORTAL') {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <div className="max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
          <ShieldAlert className="mx-auto h-10 w-10 text-rose-500" />
          <h2 className="mt-3 text-base font-bold text-slate-900">
            Marketing Portal Restricted (403)
          </h2>
          <p className="mt-1.5 text-xs text-slate-600">{decision.reason}</p>
          <Link
            href="/dashboard"
            className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[#635BDB] px-4 py-2 text-xs font-semibold text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Return to Workspace
          </Link>
        </div>
      </div>
    );
  }

  if (decision.status === 'FORBIDDEN_SECTION') {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <div className="max-w-md rounded-2xl border border-amber-200 bg-white p-6 text-center shadow-sm">
          <ShieldAlert className="mx-auto h-10 w-10 text-amber-500" />
          <h2 className="mt-3 text-base font-bold text-slate-900">
            Section Access Restricted (403)
          </h2>
          <p className="mt-1.5 text-xs text-slate-600">
            Your assigned role lacks{' '}
            <code className="rounded bg-slate-100 px-1 py-0.5 font-mono">
              {decision.requiredPermission}
            </code>{' '}
            permission.
          </p>
          <Link
            href="/marketing"
            className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[#635BDB] px-4 py-2 text-xs font-semibold text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Marketing Overview
          </Link>
        </div>
      </div>
    );
  }

  return <>{await render(decision.context)}</>;
}
