import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import {
  AnalyticsAccessDeniedCard,
  ExecutiveDashboardSkeleton,
  MisReportsClient,
  type MisFilterDropdownOptions,
} from '@/features/business-analytics/components';
import { authorizeAnalyticsPageSection } from '@/features/business-analytics/lib';
import {
  checkUserFinancePortalAccess,
  checkUserHrPortalReadAccess,
  executeMisReport,
  getAuthorizedMisReportCatalog,
  resolveAnalyticsDateRange,
  resolveAnalyticsWorkspaceDefaults,
} from '@/features/business-analytics/services';

async function MisReportsInner() {
  const decision = await authorizeAnalyticsPageSection(
    'analytics.reports.view'
  );

  if (decision.status === 'UNAUTHENTICATED') {
    redirect('/login?next=/analytics/reports');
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

  const workspaceId = decision.context.workspaceId;
  const [hasFinancePortalAccess, hasHrPortalAccess, defaults] =
    await Promise.all([
      checkUserFinancePortalAccess(decision.user),
      Promise.resolve(checkUserHrPortalReadAccess(decision.user)),
      resolveAnalyticsWorkspaceDefaults(workspaceId),
    ]);

  const catalog = getAuthorizedMisReportCatalog({
    context: decision.context,
    hasFinancePortalAccess,
    hasHrPortalAccess,
  });

  const permSet = new Set(decision.context.grantedPermissions);
  const canReadOrg =
    decision.context.isMainAdmin ||
    permSet.has('analytics.employee.view') ||
    permSet.has('analytics.operations.view') ||
    permSet.has('analytics.service.view');
  const canReadClients =
    decision.context.isMainAdmin ||
    hasFinancePortalAccess ||
    permSet.has('analytics.sales.view') ||
    permSet.has('analytics.service.view');

  const [departments, clients, projects, employees] = await Promise.all([
    canReadOrg
      ? prisma.department.findMany({
          where: { workspaceId, isActive: true },
          select: { id: true, name: true },
          orderBy: { name: 'asc' },
        })
      : Promise.resolve([]),
    canReadClients
      ? prisma.driveClient.findMany({
          where: { workspaceId, status: { not: 'ARCHIVED' } },
          select: { id: true, name: true, code: true },
          orderBy: { name: 'asc' },
        })
      : Promise.resolve([]),
    canReadOrg
      ? prisma.project.findMany({
          where: { department: { workspaceId } },
          select: { id: true, code: true, name: true },
          orderBy: { name: 'asc' },
        })
      : Promise.resolve([]),
    canReadOrg
      ? prisma.user.findMany({
          where: { workspaceId, deletedAt: null, status: 'ACTIVE' },
          select: { id: true, name: true },
          orderBy: { name: 'asc' },
        })
      : Promise.resolve([]),
  ]);

  const filterOptions: MisFilterDropdownOptions = {
    departments,
    clients,
    projects,
    employees,
  };

  const defaultReport = catalog.find(
    (c) => c.authorized && c.availability !== 'UNAVAILABLE'
  );
  const initialDateRange = resolveAnalyticsDateRange({
    preset: 'THIS_MONTH',
    timezone: defaults.timezone,
    fiscalYearStartMonth: defaults.fiscalYearStartMonth,
    comparePreviousPeriod: true,
  });

  const initialReport = defaultReport
    ? await executeMisReport({
        user: decision.user,
        context: decision.context,
        reportKey: defaultReport.reportKey,
        dateRange: initialDateRange,
      })
    : null;

  return (
    <MisReportsClient
      context={decision.context}
      catalog={catalog}
      filterOptions={filterOptions}
      initialReport={initialReport}
    />
  );
}

export default function ReportsAnalyticsPage() {
  return (
    <Suspense fallback={<ExecutiveDashboardSkeleton />}>
      <MisReportsInner />
    </Suspense>
  );
}
