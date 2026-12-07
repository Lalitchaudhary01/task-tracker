import React, { Suspense } from 'react';
import Link from 'next/link';
import { ShieldAlert } from 'lucide-react';
import { HrOnboardingDashboardClient } from '@/features/hr';
import { resolveOptionalHrContextForCurrentUser } from '@/features/hr/lib/authorization';
import HrLoading from '../loading';

async function HrOnboardingContent() {
  const { context } = await resolveOptionalHrContextForCurrentUser();
  if (!context) return null;

  if (!context.canViewOnboarding) {
    return (
      <div className="mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
        <ShieldAlert className="mx-auto h-8 w-8 text-rose-500" />
        <h1 className="mt-3 text-sm font-bold text-slate-900">
          HR Onboarding Restricted (403)
        </h1>
        <p className="mt-1.5 text-xs text-slate-600">
          Your role does not currently hold HR onboarding permissions (hr.onboarding.view).
        </p>
        <Link
          href="/hr"
          className="mt-4 inline-flex rounded-lg bg-[#635BDB] px-4 py-2 text-xs font-semibold text-white hover:bg-[#5249C9]"
        >
          Back to HR Overview
        </Link>
      </div>
    );
  }

  return <HrOnboardingDashboardClient context={context} />;
}

export default function HrOnboardingPage() {
  return (
    <Suspense fallback={<HrLoading />}>
      <HrOnboardingContent />
    </Suspense>
  );
}
