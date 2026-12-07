import type { AuthUser } from '@/lib/rbac';
import type {
  AnalyticsDateRange,
  AnalyticsPortalContextDTO,
  RevenueAnalyticsDTO,
  RevenueTrendGranularity,
} from '../types';
import { resolveAnalyticsWorkspaceDefaults } from './analytics-workspace.service';
import { toIsoDateInTimezone } from './executive-calculations.service';
import { computeRevenueAnalytics } from './revenue-collections-calculations.service';
import {
  checkUserFinancePortalAccess,
  loadPhase3FinanceDataset,
} from './revenue-collections-dataset.service';

export async function queryRevenueAnalytics(params: {
  user: AuthUser;
  context: AnalyticsPortalContextDTO;
  dateRange: AnalyticsDateRange;
  granularity: RevenueTrendGranularity;
}): Promise<RevenueAnalyticsDTO> {
  const { user, context, dateRange, granularity } = params;
  const defaults = await resolveAnalyticsWorkspaceDefaults(context.workspaceId);
  const [dataset, hasFinancePortalAccess] = await Promise.all([
    loadPhase3FinanceDataset(context.workspaceId, defaults.timezone),
    checkUserFinancePortalAccess(user),
  ]);

  const todayIso = toIsoDateInTimezone(new Date(), defaults.timezone);

  return computeRevenueAnalytics({
    dataset,
    dateRange,
    granularity,
    todayIso,
    currency: defaults.defaultCurrency,
    hasFinancePortalAccess,
    canExportReports: context.confidentialBoundaries.canExportReports,
  });
}
