import React, { Suspense } from 'react';
import Link from 'next/link';
import { ShieldAlert } from 'lucide-react';
import { HrOffboardingDetailClient } from '@/features/hr';
import { resolveOptionalHrContextForCurrentUser } from '@/features/hr/lib/authorization';
import HrLoading from '../../loading';

async function OffboardingDetailContent({ caseId }: { caseId: string }) {
  const { context } = await resolveOptionalHrContextForCurrentUser();

  if (!context) {
    return null;
  }

  if (!context.canViewOffboarding) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#060d18] text-slate-100 p-6">
        <div className="max-w-md w-full rounded-2xl border border-rose-500/30 bg-[#0d172a] p-6 text-center space-y-4">
          <div className="mx-auto w-12 h-12 rounded-2xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center text-rose-400">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h1 className="text-lg font-bold text-white">403 — Access Denied</h1>
          <p className="text-xs text-slate-400">
            You do not have permission to view this offboarding dossier. Request{' '}
            <code className="text-rose-300">hr.offboarding.view</code> from a Super Admin.
          </p>
          <Link
            href="/hr"
            className="inline-flex items-center justify-center px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white transition-colors"
          >
            Back to HR Overview
          </Link>
        </div>
      </div>
    );
  }

  return <HrOffboardingDetailClient context={context} caseId={caseId} />;
}

export default async function HrOffboardingDetailPage(props: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await props.params;

  return (
    <Suspense fallback={<HrLoading />}>
      <OffboardingDetailContent caseId={id} />
    </Suspense>
  );
}
