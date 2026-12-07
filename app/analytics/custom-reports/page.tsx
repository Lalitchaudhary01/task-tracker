import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import {
  AnalyticsAccessDeniedCard,
  CustomReportBuilderClient,
  ExecutiveDashboardSkeleton,
} from '@/features/business-analytics/components';
import { authorizeAnalyticsPageSection } from '@/features/business-analytics/lib';
import {
  checkUserFinancePortalAccess,
  getAuthorizedCustomReportSources,
  listSavedCustomReports,
} from '@/features/business-analytics/services';

async function CustomReportsInner() {
  const decision = await authorizeAnalyticsPageSection(
    'analytics.reports.manage'
  );

  if (decision.status === 'UNAUTHENTICATED') {
    redirect('/login?next=/analytics/custom-reports');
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

  const [hasFinancePortalAccess, savedReports] = await Promise.all([
    checkUserFinancePortalAccess(decision.user),
    listSavedCustomReports(decision.context),
  ]);

  const sources = getAuthorizedCustomReportSources({
    context: decision.context,
    hasFinancePortalAccess,
  });

  return (
    <CustomReportBuilderClient
      context={decision.context}
      sources={sources}
      initialSavedReports={savedReports}
      canExportReports={decision.context.confidentialBoundaries.canExportReports}
    />
  );
}

export default function CustomReportsAnalyticsPage() {
  return (
    <Suspense fallback={<ExecutiveDashboardSkeleton />}>
      <CustomReportsInner />
    </Suspense>
  );
}
