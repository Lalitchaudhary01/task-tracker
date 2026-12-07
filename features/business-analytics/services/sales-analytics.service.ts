import { prisma } from '@/lib/prisma';
import type { AuthUser } from '@/lib/rbac';
import type {
  AnalyticsDateRange,
  AnalyticsPortalContextDTO,
  SalesAnalyticsDTO,
} from '../types';
import { resolveAnalyticsWorkspaceDefaults } from './analytics-workspace.service';
import { toIsoDateInTimezone } from './executive-calculations.service';
import {
  checkUserFinancePortalAccess,
  loadPhase3FinanceDataset,
} from './revenue-collections-dataset.service';
import { createEmptyPhase3FinanceDataset } from '../repositories/analytics.repository';
import { computeSalesAnalytics } from './sales-analytics-calculations.service';

export async function querySalesAnalytics(params: {
  user: AuthUser;
  context: AnalyticsPortalContextDTO;
  dateRange: AnalyticsDateRange;
}): Promise<SalesAnalyticsDTO> {
  const { user, context, dateRange } = params;
  const [defaults, hasFinancePortalAccess, clients] = await Promise.all([
    resolveAnalyticsWorkspaceDefaults(context.workspaceId),
    checkUserFinancePortalAccess(user),
    prisma.driveClient.findMany({
      where: { workspaceId: context.workspaceId },
      select: {
        id: true,
        name: true,
        code: true,
        status: true,
        industry: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'desc' },
    }),
  ]);

  const financeDataset = hasFinancePortalAccess
    ? await loadPhase3FinanceDataset(context.workspaceId, defaults.timezone)
    : createEmptyPhase3FinanceDataset();

  const hasDriveClientsAccess = Boolean(
    user.isAdmin ||
      user.roleName === 'ADMIN' ||
      (user.permissions.includes('drive.portal.view') &&
        user.permissions.includes('drive.clients.manage'))
  );

  const todayIso = toIsoDateInTimezone(new Date(), defaults.timezone);

  return computeSalesAnalytics({
    clients: clients.map((c) => ({
      id: c.id,
      name: c.name,
      code: c.code,
      status: c.status,
      industry: c.industry,
      createdIsoDate: toIsoDateInTimezone(c.createdAt, defaults.timezone),
    })),
    financeDataset,
    dateRange,
    todayIso,
    currency: defaults.defaultCurrency,
    hasFinancePortalAccess,
    hasDriveClientsAccess,
    canExportReports: context.confidentialBoundaries.canExportReports,
  });
}
