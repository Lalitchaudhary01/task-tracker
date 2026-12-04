import React, { Suspense } from 'react';
import { RemindersManagementClient } from '@/features/finance';
import { resolveOptionalFinanceContextForCurrentUser } from '@/features/finance/lib/authorization';
import { listRemindersQuerySchema } from '@/features/finance/schemas/reminder.schema';
import { getOrInitializeFinanceProfile } from '@/features/finance/services/finance-profile.service';
import { listRemindersData } from '@/features/finance/services/reminder-scheduler.service';
import FinanceLoading from '../../loading';

async function RemindersContent() {
  const { context } = await resolveOptionalFinanceContextForCurrentUser();
  if (!context) {
    return null;
  }

  const profile = await getOrInitializeFinanceProfile(context.workspaceId);
  const initialData = await listRemindersData(
    context,
    profile,
    listRemindersQuerySchema.parse({ workspaceId: context.workspaceId })
  );

  return <RemindersManagementClient initialData={initialData} />;
}

export default function FinanceCollectionRemindersPage() {
  return (
    <Suspense fallback={<FinanceLoading />}>
      <RemindersContent />
    </Suspense>
  );
}
