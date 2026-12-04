import React, { Suspense } from 'react';
import { ReminderSettingsClient } from '@/features/finance';
import { resolveOptionalFinanceContextForCurrentUser } from '@/features/finance/lib/authorization';
import { loadReminderSettingsPageData } from '@/features/finance/services/collection.service';
import { getOrInitializeFinanceProfile } from '@/features/finance/services/finance-profile.service';
import FinanceLoading from '../../loading';

async function ReminderSettingsContent() {
  const { context } = await resolveOptionalFinanceContextForCurrentUser();
  if (!context) {
    return null;
  }

  const profile = await getOrInitializeFinanceProfile(context.workspaceId);
  const initialData = await loadReminderSettingsPageData(context, profile);

  return <ReminderSettingsClient initialData={initialData} />;
}

export default function FinanceCollectionSettingsPage() {
  return (
    <Suspense fallback={<FinanceLoading />}>
      <ReminderSettingsContent />
    </Suspense>
  );
}
