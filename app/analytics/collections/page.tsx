import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import {
  AnalyticsAccessDeniedCard,
  CollectionsAnalyticsClient,
  ExecutiveDashboardSkeleton,
} from '@/features/business-analytics/components';
import { authorizeAnalyticsPageSection } from '@/features/business-analytics/lib';
import {
  queryCollectionsAnalytics,
  resolveAnalyticsDateRange,
  resolveAnalyticsWorkspaceDefaults,
} from '@/features/business-analytics/services';

async function CollectionsAnalyticsInner() {
  const decision = await authorizeAnalyticsPageSection(
    'analytics.collections.view'
  );

  if (decision.status === 'UNAUTHENTICATED') {
    redirect('/login?next=/analytics/collections');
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
        backHref="/analytics"
        backLabel="Back to Analytics Portal"
      />
    );
  }

  const defaults = await resolveAnalyticsWorkspaceDefaults(
    decision.context.workspaceId
  );
  const initialDateRange = resolveAnalyticsDateRange({
    preset: 'THIS_FY',
    timezone: defaults.timezone,
    fiscalYearStartMonth: defaults.fiscalYearStartMonth,
    comparePreviousPeriod: false,
  });

  const initialData = await queryCollectionsAnalytics({
    user: decision.user,
    context: decision.context,
    dateRange: initialDateRange,
  });

  return (
    <CollectionsAnalyticsClient
      context={decision.context}
      initialData={initialData}
    />
  );
}

export default function CollectionsAnalyticsPage() {
  return (
    <Suspense fallback={<ExecutiveDashboardSkeleton />}>
      <CollectionsAnalyticsInner />
    </Suspense>
  );
}
