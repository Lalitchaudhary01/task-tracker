import React, { Suspense } from 'react';
import { FinanceReportsClient } from '@/features/finance';
import { resolveOptionalFinanceContextForCurrentUser } from '@/features/finance/lib/authorization';
import { financeReportsQuerySchema } from '@/features/finance/schemas/finance-report.schema';
import { getOrInitializeFinanceProfile } from '@/features/finance/services/finance-profile.service';
import { loadFinanceReportsData } from '@/features/finance/services/finance-report.service';
import FinanceLoading from '../loading';

async function FinanceReportsContent() {
  const { context } = await resolveOptionalFinanceContextForCurrentUser();
  if (!context) {
    return null;
  }

  const profile = await getOrInitializeFinanceProfile(context.workspaceId);
  const initialData = await loadFinanceReportsData(
    context,
    profile,
    financeReportsQuerySchema.parse({ workspaceId: context.workspaceId })
  );

  return <FinanceReportsClient initialData={initialData} />;
}

export default function FinanceReportsPage() {
  return (
    <Suspense fallback={<FinanceLoading />}>
      <FinanceReportsContent />
    </Suspense>
  );
}
