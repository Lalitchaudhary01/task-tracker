import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import {
  AnalyticsAccessDeniedCard,
  ExecutiveDashboardSkeleton,
  ScheduledReportsClient,
} from '@/features/business-analytics/components';
import { authorizeAnalyticsPageSection } from '@/features/business-analytics/lib';
import { getScheduledReportsDashboard } from '@/features/business-analytics/services';

async function ScheduledReportsInner() {
  const decision = await authorizeAnalyticsPageSection(
    'analytics.schedules.view'
  );

  if (decision.status === 'UNAUTHENTICATED') {
    redirect('/login?next=/analytics/scheduled-reports');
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

  const initialData = await getScheduledReportsDashboard({
    user: decision.user,
    context: decision.context,
    query: {
      workspaceId: decision.context.workspaceId,
      status: 'ALL',
      frequency: 'ALL',
      deliveryChannel: 'ALL',
      page: 1,
      pageSize: 15,
    },
  });

  return (
    <ScheduledReportsClient
      context={decision.context}
      initialData={initialData}
    />
  );
}

export default function ScheduledReportsAnalyticsPage() {
  return (
    <Suspense fallback={<ExecutiveDashboardSkeleton />}>
      <ScheduledReportsInner />
    </Suspense>
  );
}
