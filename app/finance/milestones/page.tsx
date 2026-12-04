import React, { Suspense } from 'react';
import { MilestonesClient } from '@/features/finance';
import { resolveOptionalFinanceContextForCurrentUser } from '@/features/finance/lib/authorization';
import { listMilestonesQuerySchema } from '@/features/finance/schemas/milestone.schema';
import { getOrInitializeFinanceProfile } from '@/features/finance/services/finance-profile.service';
import { listMilestonesForWorkspace } from '@/features/finance/services/milestone.service';
import FinanceLoading from '../loading';

async function FinanceMilestonesContent() {
  const { context } = await resolveOptionalFinanceContextForCurrentUser();
  if (!context) {
    return null;
  }

  const profile = await getOrInitializeFinanceProfile(context.workspaceId);
  const initialData = await listMilestonesForWorkspace(
    context,
    profile,
    listMilestonesQuerySchema.parse({ workspaceId: context.workspaceId })
  );

  return <MilestonesClient initialData={initialData} />;
}

export default function FinanceMilestonesPage() {
  return (
    <Suspense fallback={<FinanceLoading />}>
      <FinanceMilestonesContent />
    </Suspense>
  );
}
