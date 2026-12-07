import type { AuthUser } from '@/lib/rbac';
import type {
  AnalyticsDateRange,
  AnalyticsPortalContextDTO,
  CollectionsAnalyticsDTO,
} from '../types';
import { resolveAnalyticsWorkspaceDefaults } from './analytics-workspace.service';
import { toIsoDateInTimezone } from './executive-calculations.service';
import { computeCollectionsAnalytics } from './revenue-collections-calculations.service';
import {
  checkUserFinancePortalAccess,
  loadPhase3FinanceDataset,
} from './revenue-collections-dataset.service';

export async function queryCollectionsAnalytics(params: {
  user: AuthUser;
  context: AnalyticsPortalContextDTO;
  dateRange: AnalyticsDateRange;
}): Promise<CollectionsAnalyticsDTO> {
  const { user, context, dateRange } = params;
  const defaults = await resolveAnalyticsWorkspaceDefaults(context.workspaceId);
  const [dataset, hasFinancePortalAccess] = await Promise.all([
    loadPhase3FinanceDataset(context.workspaceId, defaults.timezone),
    checkUserFinancePortalAccess(user),
  ]);

  const todayIso = toIsoDateInTimezone(new Date(), defaults.timezone);

  return computeCollectionsAnalytics({
    dataset,
    dateRange,
    todayIso,
    currency: defaults.defaultCurrency,
    hasFinancePortalAccess,
    canExportReports: context.confidentialBoundaries.canExportReports,
  });
}
