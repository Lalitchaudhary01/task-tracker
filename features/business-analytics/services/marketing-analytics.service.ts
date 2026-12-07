import type { AuthUser } from '@/lib/rbac';
import type {
  AnalyticsDateRange,
  AnalyticsPortalContextDTO,
  MarketingAnalyticsDTO,
  OperationsTrendGranularity,
} from '../types';
import { resolveAnalyticsWorkspaceDefaults } from './analytics-workspace.service';
import { queryMarketingIntegrationReadiness } from './integration-readiness.service';
import { computeMarketingAnalytics } from './marketing-analytics-calculations.service';
import { checkUserFinancePortalAccess } from './revenue-collections-dataset.service';

/**
 * Workspace-isolated Marketing Analytics loader.
 * Current schema reality: ArthoVista Prisma schema does NOT yet implement
 * MarketingCampaign, MarketingAdSpend, CrmLead, or MarketingAttribution tables.
 * Consequently, this service enforces dataSourceImplemented = false without
 * fabricating campaign spend, lead counts, or inferred client attribution, while
 * returning real, sanitized platform integration readiness checks.
 */
export async function queryMarketingAnalytics(params: {
  user: AuthUser;
  context: AnalyticsPortalContextDTO;
  dateRange: AnalyticsDateRange;
  granularity: OperationsTrendGranularity;
}): Promise<MarketingAnalyticsDTO> {
  const { user, context, dateRange, granularity } = params;

  const [defaults, hasFinancePortalAccess, integrations] = await Promise.all([
    resolveAnalyticsWorkspaceDefaults(context.workspaceId),
    checkUserFinancePortalAccess(user),
    queryMarketingIntegrationReadiness(context.workspaceId),
  ]);

  return computeMarketingAnalytics({
    dataSourceImplemented: false,
    campaigns: [],
    spends: [],
    leads: [],
    attributions: [],
    integrations,
    dateRange,
    granularity,
    currency: defaults.defaultCurrency,
    hasFinancePortalAccess,
    canExportReports: context.confidentialBoundaries.canExportReports,
  });
}
