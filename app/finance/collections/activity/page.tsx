import React, { Suspense } from 'react';
import { CollectionActivityClient } from '@/features/finance';
import { resolveOptionalFinanceContextForCurrentUser } from '@/features/finance/lib/authorization';
import { listCollectionActivityQuerySchema } from '@/features/finance/schemas/collection.schema';
import { listCollectionActivities } from '@/features/finance/services/collection-activity.service';
import { getOrInitializeFinanceProfile } from '@/features/finance/services/finance-profile.service';
import FinanceLoading from '../../loading';

async function CollectionActivityContent() {
  const { context } = await resolveOptionalFinanceContextForCurrentUser();
  if (!context) {
    return null;
  }

  const profile = await getOrInitializeFinanceProfile(context.workspaceId);
  const initialData = await listCollectionActivities(
    context,
    profile,
    listCollectionActivityQuerySchema.parse({ workspaceId: context.workspaceId })
  );

  return <CollectionActivityClient initialData={initialData} />;
}

export default function FinanceCollectionActivityPage() {
  return (
    <Suspense fallback={<FinanceLoading />}>
      <CollectionActivityContent />
    </Suspense>
  );
}
