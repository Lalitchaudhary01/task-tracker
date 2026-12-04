import React, { Suspense } from 'react';
import { CollectionsDashboardClient } from '@/features/finance';
import { resolveOptionalFinanceContextForCurrentUser } from '@/features/finance/lib/authorization';
import { listCollectionsQuerySchema } from '@/features/finance/schemas/collection.schema';
import { loadCollectionsDashboard } from '@/features/finance/services/collection.service';
import { getOrInitializeFinanceProfile } from '@/features/finance/services/finance-profile.service';
import FinanceLoading from '../loading';

async function CollectionsContent() {
  const { context } = await resolveOptionalFinanceContextForCurrentUser();
  if (!context) {
    return null;
  }

  const profile = await getOrInitializeFinanceProfile(context.workspaceId);
  const initialData = await loadCollectionsDashboard(
    context,
    profile,
    listCollectionsQuerySchema.parse({ workspaceId: context.workspaceId })
  );

  return <CollectionsDashboardClient initialData={initialData} />;
}

export default function FinanceCollectionsPage() {
  return (
    <Suspense fallback={<FinanceLoading />}>
      <CollectionsContent />
    </Suspense>
  );
}
