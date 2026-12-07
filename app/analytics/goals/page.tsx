import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import {
  AnalyticsAccessDeniedCard,
  ExecutiveDashboardSkeleton,
  GoalsDashboardClient,
} from '@/features/business-analytics/components';
import { authorizeAnalyticsPageSection } from '@/features/business-analytics/lib';
import { queryGoalsDashboard } from '@/features/business-analytics/services';

async function GoalsAnalyticsInner() {
  const decision = await authorizeAnalyticsPageSection(
    'analytics.goals.manage'
  );

  if (decision.status === 'UNAUTHENTICATED') {
    redirect('/login?next=/analytics/goals');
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

  const initialData = await queryGoalsDashboard({
    user: decision.user,
    context: decision.context,
  });

  return (
    <GoalsDashboardClient
      context={decision.context}
      initialData={initialData}
    />
  );
}

export default function GoalsAnalyticsPage() {
  return (
    <Suspense fallback={<ExecutiveDashboardSkeleton />}>
      <GoalsAnalyticsInner />
    </Suspense>
  );
}
