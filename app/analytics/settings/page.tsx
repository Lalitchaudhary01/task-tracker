import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { RouteLoadingSkeleton } from '@/components/common/RouteLoadingSkeleton';
import {
  AnalyticsAccessDeniedCard,
  AnalyticsSettingsClient,
} from '@/features/business-analytics/components';
import { authorizeAnalyticsPageSection } from '@/features/business-analytics/lib';
import { loadAnalyticsSettingsFoundation } from '@/features/business-analytics/services';

async function AnalyticsSettingsInner() {
  const decision = await authorizeAnalyticsPageSection('analytics.settings.manage');

  if (decision.status === 'UNAUTHENTICATED') {
    redirect('/login?next=/analytics/settings');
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

  const settings = await loadAnalyticsSettingsFoundation(decision.context);
  return (
    <AnalyticsSettingsClient context={decision.context} settings={settings} />
  );
}

export default function AnalyticsSettingsPage() {
  return (
    <Suspense fallback={<RouteLoadingSkeleton />}>
      <AnalyticsSettingsInner />
    </Suspense>
  );
}
