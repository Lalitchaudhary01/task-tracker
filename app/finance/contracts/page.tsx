import React, { Suspense } from 'react';
import { ContractsClient } from '@/features/finance';
import { resolveOptionalFinanceContextForCurrentUser } from '@/features/finance/lib/authorization';
import { listContractsQuerySchema } from '@/features/finance/schemas/contract.schema';
import { listContractsForWorkspace } from '@/features/finance/services/contract.service';
import { getOrInitializeFinanceProfile } from '@/features/finance/services/finance-profile.service';
import FinanceLoading from '../loading';

async function FinanceContractsContent() {
  const { context } = await resolveOptionalFinanceContextForCurrentUser();
  if (!context) {
    return null;
  }

  const profile = await getOrInitializeFinanceProfile(context.workspaceId);
  const initialData = await listContractsForWorkspace(
    context,
    profile,
    listContractsQuerySchema.parse({ workspaceId: context.workspaceId })
  );

  return <ContractsClient initialData={initialData} />;
}

export default function FinanceContractsPage() {
  return (
    <Suspense fallback={<FinanceLoading />}>
      <FinanceContractsContent />
    </Suspense>
  );
}
