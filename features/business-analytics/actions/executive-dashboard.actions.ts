'use server';

import { getActionErrorMessage } from '@/lib/rbac';
import {
  buildAnalyticsPortalAccessContext,
  recordAnalyticsAuditEvent,
  requireAnalyticsPortalPermission,
} from '../lib';
import { analyticsExecutiveQuerySchema } from '../schemas';
import {
  ANALYTICS_DATA_SOURCE_CATALOG,
  enrichDataSourcesWithSafeWorkspaceCounts,
  loadAnalyticsOverviewFoundation,
  queryClientOverview,
  queryEmployeeOverview,
  queryExecutiveDashboardBundle,
  queryExecutiveKpiSummary,
  queryOperationalAlerts,
  queryProjectTaskOverview,
  queryRevenueTrend,
  resolveAnalyticsDateRange,
  resolveAnalyticsWorkspaceDefaults,
} from '../services';
import type {
  AnalyticsDateRange,
  AnalyticsOverviewFoundationDTO,
  AnalyticsPortalPermissionKey,
  ClientOverviewDTO,
  EmployeeOverviewDTO,
  ExecutiveDashboardBundleDTO,
  ExecutiveKpiSummaryDTO,
  OperationalAlertsDTO,
  ProjectTaskOverviewDTO,
  RevenueTrendDTO,
} from '../types';
import type { AnalyticsActionResult } from './analytics.actions';

export interface ExecutiveQueryInput {
  workspaceId?: string;
  dateRange?: {
    preset?:
      | 'LAST_7_DAYS'
      | 'LAST_30_DAYS'
      | 'THIS_MONTH'
      | 'LAST_MONTH'
      | 'THIS_QUARTER'
      | 'THIS_FY'
      | 'CUSTOM';
    startDate?: string;
    endDate?: string;
    timezone?: string;
    comparePreviousPeriod?: boolean;
  };
  upcomingDueDays?: number;
}

async function resolveVerifiedPortalContext(
  requiredPermission: AnalyticsPortalPermissionKey | AnalyticsPortalPermissionKey[],
  rawInput?: ExecutiveQueryInput
) {
  const parsed = analyticsExecutiveQuerySchema.safeParse(rawInput ?? {});
  if (!parsed.success) {
    throw new Error(
      parsed.error.issues[0]?.message || 'Invalid analytics query parameters.'
    );
  }

  const { user, grantedPermissions } = await requireAnalyticsPortalPermission(
    requiredPermission,
    parsed.data.workspaceId
  );

  const defaults = await resolveAnalyticsWorkspaceDefaults(user.workspaceId);

  const context = buildAnalyticsPortalAccessContext(
    user,
    grantedPermissions,
    user.workspaceId,
    defaults.workspaceName
  );

  const resolvedRange: AnalyticsDateRange = resolveAnalyticsDateRange({
    preset: parsed.data.dateRange?.preset ?? 'THIS_MONTH',
    startDate: parsed.data.dateRange?.startDate,
    endDate: parsed.data.dateRange?.endDate,
    timezone: defaults.timezone,
    comparePreviousPeriod:
      parsed.data.dateRange?.comparePreviousPeriod ?? true,
    fiscalYearStartMonth: defaults.fiscalYearStartMonth,
  });

  return {
    user,
    context,
    defaults,
    resolvedRange,
    upcomingDueDays: parsed.data.upcomingDueDays,
  };
}

export async function getExecutiveDashboardBundleAction(
  input?: ExecutiveQueryInput
): Promise<AnalyticsActionResult<ExecutiveDashboardBundleDTO>> {
  try {
    const { user, context, defaults, resolvedRange, upcomingDueDays } =
      await resolveVerifiedPortalContext('analytics.overview.view', input);

    const bundle = await queryExecutiveDashboardBundle(
      context,
      resolvedRange,
      upcomingDueDays,
      defaults
    );

    await recordAnalyticsAuditEvent({
      actor: user,
      workspaceId: user.workspaceId,
      action: 'analytics.executive_dashboard.viewed',
      requiredPermission: 'analytics.overview.view',
      details: {
        preset: resolvedRange.preset,
        startDate: resolvedRange.startDate,
        endDate: resolvedRange.endDate,
      },
    });

    return { success: true, data: bundle };
  } catch (error) {
    return {
      success: false,
      error: getActionErrorMessage(
        error,
        'Unable to load Executive Overview Dashboard.'
      ),
    };
  }
}

export async function getExecutiveKpiSummaryAction(
  input?: ExecutiveQueryInput
): Promise<AnalyticsActionResult<ExecutiveKpiSummaryDTO>> {
  try {
    const { user, context, defaults, resolvedRange } =
      await resolveVerifiedPortalContext('analytics.overview.view', input);

    const kpis = await queryExecutiveKpiSummary(context, resolvedRange, defaults);

    await recordAnalyticsAuditEvent({
      actor: user,
      workspaceId: user.workspaceId,
      action: 'analytics.executive_kpis.viewed',
      requiredPermission: 'analytics.overview.view',
    });

    return { success: true, data: kpis };
  } catch (error) {
    return {
      success: false,
      error: getActionErrorMessage(error, 'Unable to load Executive KPIs.'),
    };
  }
}

export async function getRevenueTrendAction(
  input?: ExecutiveQueryInput
): Promise<AnalyticsActionResult<RevenueTrendDTO>> {
  try {
    const { user, context, defaults, resolvedRange } =
      await resolveVerifiedPortalContext('analytics.revenue.view', input);

    const trend = await queryRevenueTrend(context, resolvedRange, defaults);

    await recordAnalyticsAuditEvent({
      actor: user,
      workspaceId: user.workspaceId,
      action: 'analytics.revenue_trend.viewed',
      requiredPermission: 'analytics.revenue.view',
    });

    return { success: true, data: trend };
  } catch (error) {
    return {
      success: false,
      error: getActionErrorMessage(error, 'Unable to load revenue trend.'),
    };
  }
}

export async function getClientOverviewAction(
  input?: ExecutiveQueryInput
): Promise<AnalyticsActionResult<ClientOverviewDTO>> {
  try {
    const { user, context, resolvedRange } = await resolveVerifiedPortalContext(
      [
        'analytics.service.view',
        'analytics.operations.view',
        'analytics.revenue.view',
      ],
      input
    );

    const clients = await queryClientOverview(context, resolvedRange);

    await recordAnalyticsAuditEvent({
      actor: user,
      workspaceId: user.workspaceId,
      action: 'analytics.client_overview.viewed',
    });

    return { success: true, data: clients };
  } catch (error) {
    return {
      success: false,
      error: getActionErrorMessage(error, 'Unable to load client overview.'),
    };
  }
}

export async function getProjectTaskOverviewAction(
  input?: ExecutiveQueryInput
): Promise<AnalyticsActionResult<ProjectTaskOverviewDTO>> {
  try {
    const { user, context, resolvedRange } = await resolveVerifiedPortalContext(
      ['analytics.operations.view', 'analytics.employee.view'],
      input
    );

    const overview = await queryProjectTaskOverview(context, resolvedRange);

    await recordAnalyticsAuditEvent({
      actor: user,
      workspaceId: user.workspaceId,
      action: 'analytics.project_task_overview.viewed',
    });

    return { success: true, data: overview };
  } catch (error) {
    return {
      success: false,
      error: getActionErrorMessage(
        error,
        'Unable to load project and task overview.'
      ),
    };
  }
}

export async function getEmployeeOverviewAction(
  input?: ExecutiveQueryInput
): Promise<AnalyticsActionResult<EmployeeOverviewDTO>> {
  try {
    const { user, context } = await resolveVerifiedPortalContext(
      ['analytics.employee.view', 'analytics.operations.view'],
      input
    );

    const overview = await queryEmployeeOverview(context);

    await recordAnalyticsAuditEvent({
      actor: user,
      workspaceId: user.workspaceId,
      action: 'analytics.employee_overview.viewed',
    });

    return { success: true, data: overview };
  } catch (error) {
    return {
      success: false,
      error: getActionErrorMessage(error, 'Unable to load employee overview.'),
    };
  }
}

export async function getOperationalAlertsAction(
  input?: ExecutiveQueryInput
): Promise<AnalyticsActionResult<OperationalAlertsDTO>> {
  try {
    const { user, context, defaults, resolvedRange, upcomingDueDays } =
      await resolveVerifiedPortalContext('analytics.overview.view', input);

    const alerts = await queryOperationalAlerts(
      context,
      resolvedRange,
      upcomingDueDays,
      defaults
    );

    await recordAnalyticsAuditEvent({
      actor: user,
      workspaceId: user.workspaceId,
      action: 'analytics.operational_alerts.viewed',
      requiredPermission: 'analytics.overview.view',
    });

    return { success: true, data: alerts };
  } catch (error) {
    return {
      success: false,
      error: getActionErrorMessage(error, 'Unable to load operational alerts.'),
    };
  }
}

export async function getDataSourceReadinessAction(
  input?: ExecutiveQueryInput
): Promise<AnalyticsActionResult<AnalyticsOverviewFoundationDTO>> {
  try {
    const { user, context } = await resolveVerifiedPortalContext(
      'analytics.portal.view',
      input
    );

    const foundation = await loadAnalyticsOverviewFoundation(context);
    const enriched = await enrichDataSourcesWithSafeWorkspaceCounts(
      user.workspaceId,
      context.grantedPermissions,
      ANALYTICS_DATA_SOURCE_CATALOG
    );

    return {
      success: true,
      data: {
        ...foundation,
        sources: enriched,
      },
    };
  } catch (error) {
    return {
      success: false,
      error: getActionErrorMessage(
        error,
        'Unable to load data source readiness.'
      ),
    };
  }
}
