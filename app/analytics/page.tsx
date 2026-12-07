import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import {
  AnalyticsAccessDeniedCard,
  AnalyticsOverviewClient,
  ExecutiveDashboardSkeleton,
} from '@/features/business-analytics/components';
import { authorizeAnalyticsPageSection } from '@/features/business-analytics/lib';
import {
  queryExecutiveDashboardBundle,
  resolveAnalyticsDateRange,
  resolveAnalyticsWorkspaceDefaults,
} from '@/features/business-analytics/services';

async function AnalyticsOverviewInner() {
  const decision = await authorizeAnalyticsPageSection('analytics.overview.view');

  if (decision.status === 'UNAUTHENTICATED') {
    redirect('/login?next=/analytics');
  }

  if (decision.status === 'FORBIDDEN_PORTAL') {
    return (
      <AnalyticsAccessDeniedCard
        message={decision.deniedReason}
        requiredPermission="analytics.portal.view"
        isMainAdmin={decision.isMainAdmin}
        backHref="/dashboard"
      />
    );
  }

  if (decision.status === 'FORBIDDEN_SECTION') {
    return (
      <AnalyticsAccessDeniedCard
        message={decision.message}
        requiredPermission={decision.requiredPermission}
        isMainAdmin={decision.context.isMainAdmin}
        backHref="/dashboard"
        backLabel="Return to Workspace"
      />
    );
  }

  const defaults = await resolveAnalyticsWorkspaceDefaults(
    decision.context.workspaceId
  );
  const initialDateRange = resolveAnalyticsDateRange({
    preset: 'THIS_MONTH',
    timezone: defaults.timezone,
    fiscalYearStartMonth: defaults.fiscalYearStartMonth,
    comparePreviousPeriod: true,
  });

  const initialBundle = await queryExecutiveDashboardBundle(
    decision.context,
    initialDateRange,
    7,
    defaults
  );

  return (
    <AnalyticsOverviewClient
      context={decision.context}
      initialBundle={initialBundle}
    />
  );
}

export default function AnalyticsOverviewPage() {
  return (
    <Suspense fallback={<ExecutiveDashboardSkeleton />}>
      <AnalyticsOverviewInner />
    </Suspense>
  );
}
