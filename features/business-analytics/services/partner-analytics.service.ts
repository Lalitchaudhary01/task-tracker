import type { AuthUser } from '@/lib/rbac';
import type {
  AnalyticsDateRange,
  AnalyticsPortalContextDTO,
  PartnerAnalyticsDTO,
} from '../types';
import { resolveAnalyticsWorkspaceDefaults } from './analytics-workspace.service';
import { computePartnerAnalytics } from './partner-analytics-calculations.service';
import { checkUserFinancePortalAccess } from './revenue-collections-dataset.service';

/**
 * Workspace-isolated Partner Analytics loader.
 * Current schema reality: ArthoVista Prisma schema does NOT yet implement
 * Partner, PartnerReferral, or PartnerCommission models.
 * Returns unavailable status honestly without fabricating partner records,
 * referrals, revenue attribution, or commission payouts.
 */
export async function queryPartnerAnalytics(params: {
  user: AuthUser;
  context: AnalyticsPortalContextDTO;
  dateRange: AnalyticsDateRange;
}): Promise<PartnerAnalyticsDTO> {
  const { user, context, dateRange } = params;

  const [defaults, hasFinancePortalAccess] = await Promise.all([
    resolveAnalyticsWorkspaceDefaults(context.workspaceId),
    checkUserFinancePortalAccess(user),
  ]);

  return computePartnerAnalytics({
    dataSourceImplemented: false,
    partners: [],
    referrals: [],
    revenueLinks: [],
    commissions: [],
    dateRange,
    currency: defaults.defaultCurrency,
    hasFinancePortalAccess,
    canExportReports: context.confidentialBoundaries.canExportReports,
  });
}
