import React, { Suspense } from 'react';
import { HrOverviewClient } from '@/features/hr';
import { resolveOptionalHrContextForCurrentUser } from '@/features/hr/lib/authorization';
import { getHrOverviewMetrics } from '@/features/hr/services/hr-dashboard.service';
import HrLoading from './loading';

async function HrOverviewContent() {
  const { context } = await resolveOptionalHrContextForCurrentUser();
  if (!context) return null;

  const metrics = await getHrOverviewMetrics(context.workspaceId);
  return <HrOverviewClient context={context} metrics={metrics} />;
}

export default function HrOverviewPage() {
  return (
    <Suspense fallback={<HrLoading />}>
      <HrOverviewContent />
    </Suspense>
  );
}
