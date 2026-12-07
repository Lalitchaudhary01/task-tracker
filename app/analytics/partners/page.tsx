import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import {
  AnalyticsAccessDeniedCard,
  ExecutiveDashboardSkeleton,
  PartnerAnalyticsClient,
} from '@/features/business-analytics/components';
import { authorizeAnalyticsPageSection } from '@/features/business-analytics/lib';
import {
  queryPartnerAnalytics,
  resolveAnalyticsDateRange,
  resolveAnalyticsWorkspaceDefaults,
} from '@/features/business-analytics/services';

async function PartnersAnalyticsInner() {
  const decision = await authorizeAnalyticsPageSection(
    'analytics.partner.view'
  );

  if (decision.status === 'UNAUTHENTICATED') {
    redirect('/login?next=/analytics/partners');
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
    comparePreviousPeriod: true,
  });

  const initialData = await queryPartnerAnalytics({
    user: decision.user,
    context: decision.context,
    dateRange: initialDateRange,
  });

  return (
    <PartnerAnalyticsClient
      context={decision.context}
      initialData={initialData}
    />
  );
}

export default function PartnersAnalyticsPage() {
  return (
    <Suspense fallback={<ExecutiveDashboardSkeleton />}>
      <PartnersAnalyticsInner />
    </Suspense>
  );
}
