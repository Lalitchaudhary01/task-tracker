import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import {
  AnalyticsAccessDeniedCard,
  ExecutiveDashboardSkeleton,
  MarketingAnalyticsClient,
} from '@/features/business-analytics/components';
import { authorizeAnalyticsPageSection } from '@/features/business-analytics/lib';
import {
  queryMarketingAnalytics,
  resolveAnalyticsDateRange,
  resolveAnalyticsWorkspaceDefaults,
} from '@/features/business-analytics/services';

async function MarketingAnalyticsInner() {
  const decision = await authorizeAnalyticsPageSection(
    'analytics.marketing.view'
  );

  if (decision.status === 'UNAUTHENTICATED') {
    redirect('/login?next=/analytics/marketing');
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
    preset: 'THIS_MONTH',
    timezone: defaults.timezone,
    fiscalYearStartMonth: defaults.fiscalYearStartMonth,
    comparePreviousPeriod: true,
  });

  const initialData = await queryMarketingAnalytics({
    user: decision.user,
    context: decision.context,
    dateRange: initialDateRange,
    granularity: 'MONTHLY',
  });

  return (
    <MarketingAnalyticsClient
      context={decision.context}
      initialData={initialData}
    />
  );
}

export default function MarketingAnalyticsPage() {
  return (
    <Suspense fallback={<ExecutiveDashboardSkeleton />}>
      <MarketingAnalyticsInner />
    </Suspense>
  );
}
