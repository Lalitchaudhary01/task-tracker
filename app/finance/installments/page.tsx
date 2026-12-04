import React, { Suspense } from 'react';
import { InstallmentsClient } from '@/features/finance';
import { resolveOptionalFinanceContextForCurrentUser } from '@/features/finance/lib/authorization';
import { listInstallmentsQuerySchema } from '@/features/finance/schemas/installment.schema';
import { getOrInitializeFinanceProfile } from '@/features/finance/services/finance-profile.service';
import { listInstallmentsForWorkspace } from '@/features/finance/services/installment.service';
import FinanceLoading from '../loading';

async function FinanceInstallmentsContent() {
  const { context } = await resolveOptionalFinanceContextForCurrentUser();
  if (!context) {
    return null;
  }

  const profile = await getOrInitializeFinanceProfile(context.workspaceId);
  const initialData = await listInstallmentsForWorkspace(
    context,
    profile,
    listInstallmentsQuerySchema.parse({ workspaceId: context.workspaceId })
  );

  return <InstallmentsClient initialData={initialData} />;
}

export default function FinanceInstallmentsPage() {
  return (
    <Suspense fallback={<FinanceLoading />}>
      <FinanceInstallmentsContent />
    </Suspense>
  );
}
