import React, { Suspense } from 'react';
import { FinanceSettingsClient } from '@/features/finance';
import { resolveOptionalFinanceContextForCurrentUser } from '@/features/finance/lib/authorization';
import { listAuthorizedFinanceMembers } from '@/features/finance/services/finance-access.service';
import { getOrInitializeFinanceProfile } from '@/features/finance/services/finance-profile.service';
import { inspectRazorpayConfig } from '@/features/finance/services/razorpay.service';
import FinanceLoading from '../loading';

async function FinanceSettingsContent() {
  const { context } = await resolveOptionalFinanceContextForCurrentUser();
  if (!context) {
    return null;
  }

  const [profile, authorizedMembers] = await Promise.all([
    getOrInitializeFinanceProfile(context.workspaceId),
    context.capabilities.includes('finance.users.view')
      ? listAuthorizedFinanceMembers(context.workspaceId, true)
      : Promise.resolve([]),
  ]);

  return (
    <FinanceSettingsClient
      initialData={{
        context,
        profile,
        razorpayConfigStatus: inspectRazorpayConfig(),
        authorizedMembers,
      }}
    />
  );
}

export default function FinanceSettingsPage() {
  return (
    <Suspense fallback={<FinanceLoading />}>
      <FinanceSettingsContent />
    </Suspense>
  );
}
