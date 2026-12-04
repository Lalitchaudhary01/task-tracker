import React, { Suspense } from 'react';
import { RefundsClient } from '@/features/finance';
import { resolveOptionalFinanceContextForCurrentUser } from '@/features/finance/lib/authorization';
import { listRefundsQuerySchema } from '@/features/finance/schemas/refund.schema';
import { getOrInitializeFinanceProfile } from '@/features/finance/services/finance-profile.service';
import { listRefundsForWorkspace } from '@/features/finance/services/refund.service';
import FinanceLoading from '../loading';

async function FinanceRefundsContent() {
  const { context } = await resolveOptionalFinanceContextForCurrentUser();
  if (!context) {
    return null;
  }

  const profile = await getOrInitializeFinanceProfile(context.workspaceId);
  const initialData = await listRefundsForWorkspace(
    context,
    profile,
    listRefundsQuerySchema.parse({ workspaceId: context.workspaceId })
  );

  return <RefundsClient initialData={initialData} />;
}

export default function FinanceRefundsPage() {
  return (
    <Suspense fallback={<FinanceLoading />}>
      <FinanceRefundsContent />
    </Suspense>
  );
}
