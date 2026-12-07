'use server';

import { getActionErrorMessage } from '@/lib/rbac';
import {
  buildAnalyticsPortalAccessContext,
  recordAnalyticsAuditEvent,
  requireAnalyticsPortalPermission,
} from '../lib';
import { resolveAnalyticsWorkspaceName } from '../repositories/analytics.repository';
import {
  analyticsDateRangeSchema,
  analyticsWorkspaceQuerySchema,
  dataSourceInventoryQuerySchema,
} from '../schemas';
import {
  ANALYTICS_DATA_SOURCE_CATALOG,
  enrichDataSourcesWithSafeWorkspaceCounts,
  filterDataSources,
  loadAnalyticsOverviewFoundation,
  loadAnalyticsSettingsFoundation,
  resolveAnalyticsDateRange,
  resolveAnalyticsWorkspaceDefaults,
} from '../services';
import type {
  AnalyticsDataSourceDefinition,
  AnalyticsDateRange,
  AnalyticsOverviewFoundationDTO,
  AnalyticsPortalAccessContextDTO,
  AnalyticsSettingsFoundationDTO,
} from '../types';

export type AnalyticsActionResult<T> =
  | { success: true; data: T }
  | { success: false; error: string };

export async function getAnalyticsPortalContextAction(input?: {
  workspaceId?: string;
}): Promise<AnalyticsActionResult<AnalyticsPortalAccessContextDTO>> {
  try {
    const parsed = analyticsWorkspaceQuerySchema.safeParse(input ?? {});
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message || 'Invalid workspace query.',
      };
    }

    const { user, grantedPermissions } = await requireAnalyticsPortalPermission(
      'analytics.portal.view',
      parsed.data.workspaceId
    );
    const workspaceName = await resolveAnalyticsWorkspaceName(user.workspaceId);
    const context = buildAnalyticsPortalAccessContext(
      user,
      grantedPermissions,
      user.workspaceId,
      workspaceName
    );

    await recordAnalyticsAuditEvent({
      actor: user,
      workspaceId: user.workspaceId,
      action: 'analytics.portal.context_viewed',
      requiredPermission: 'analytics.portal.view',
    });

    return { success: true, data: context };
  } catch (error) {
    return {
      success: false,
      error: getActionErrorMessage(
        error,
        'Unable to resolve Business Analytics portal context.'
      ),
    };
  }
}

export async function getAnalyticsOverviewFoundationAction(input?: {
  workspaceId?: string;
}): Promise<AnalyticsActionResult<AnalyticsOverviewFoundationDTO>> {
  try {
    const parsed = analyticsWorkspaceQuerySchema.safeParse(input ?? {});
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message || 'Invalid workspace query.',
      };
    }

    const { user, grantedPermissions } = await requireAnalyticsPortalPermission(
      'analytics.overview.view',
      parsed.data.workspaceId
    );
    const workspaceName = await resolveAnalyticsWorkspaceName(user.workspaceId);
    const context = buildAnalyticsPortalAccessContext(
      user,
      grantedPermissions,
      user.workspaceId,
      workspaceName
    );

    const overview = await loadAnalyticsOverviewFoundation(context);

    await recordAnalyticsAuditEvent({
      actor: user,
      workspaceId: user.workspaceId,
      action: 'analytics.overview.foundation_viewed',
      requiredPermission: 'analytics.overview.view',
    });

    return { success: true, data: overview };
  } catch (error) {
    return {
      success: false,
      error: getActionErrorMessage(
        error,
        'Unable to load Business Analytics overview.'
      ),
    };
  }
}

export async function getAnalyticsDataSourceInventoryAction(input?: {
  workspaceId?: string;
  status?:
    | 'ALL'
    | 'AVAILABLE'
    | 'PARTIALLY_AVAILABLE'
    | 'NOT_IMPLEMENTED'
    | 'EXTERNAL_INTEGRATION_REQUIRED';
  domain?: string;
  search?: string;
}): Promise<AnalyticsActionResult<AnalyticsDataSourceDefinition[]>> {
  try {
    const parsed = dataSourceInventoryQuerySchema.safeParse(input ?? {});
    if (!parsed.success) {
      return {
        success: false,
        error:
          parsed.error.issues[0]?.message || 'Invalid data source filter query.',
      };
    }

    const { user, grantedPermissions } = await requireAnalyticsPortalPermission(
      'analytics.portal.view',
      parsed.data.workspaceId
    );

    const filtered = filterDataSources(ANALYTICS_DATA_SOURCE_CATALOG, {
      status: parsed.data.status,
      domain: parsed.data.domain,
      search: parsed.data.search,
    });

    const enriched = await enrichDataSourcesWithSafeWorkspaceCounts(
      user.workspaceId,
      grantedPermissions,
      filtered
    );

    await recordAnalyticsAuditEvent({
      actor: user,
      workspaceId: user.workspaceId,
      action: 'analytics.data_sources.inventoried',
      requiredPermission: 'analytics.portal.view',
      details: {
        statusFilter: parsed.data.status,
        domainFilter: parsed.data.domain,
        count: enriched.length,
      },
    });

    return { success: true, data: enriched };
  } catch (error) {
    return {
      success: false,
      error: getActionErrorMessage(
        error,
        'Unable to load analytics data source inventory.'
      ),
    };
  }
}

export async function getAnalyticsSettingsFoundationAction(input?: {
  workspaceId?: string;
}): Promise<AnalyticsActionResult<AnalyticsSettingsFoundationDTO>> {
  try {
    const parsed = analyticsWorkspaceQuerySchema.safeParse(input ?? {});
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message || 'Invalid workspace query.',
      };
    }

    const { user, grantedPermissions } = await requireAnalyticsPortalPermission(
      'analytics.settings.manage',
      parsed.data.workspaceId
    );
    const workspaceName = await resolveAnalyticsWorkspaceName(user.workspaceId);
    const context = buildAnalyticsPortalAccessContext(
      user,
      grantedPermissions,
      user.workspaceId,
      workspaceName
    );

    const settings = await loadAnalyticsSettingsFoundation(context);

    await recordAnalyticsAuditEvent({
      actor: user,
      workspaceId: user.workspaceId,
      action: 'analytics.settings.foundation_viewed',
      requiredPermission: 'analytics.settings.manage',
    });

    return { success: true, data: settings };
  } catch (error) {
    return {
      success: false,
      error: getActionErrorMessage(
        error,
        'Unable to load Business Analytics settings.'
      ),
    };
  }
}

export async function resolveAnalyticsDateRangeAction(input?: {
  workspaceId?: string;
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
}): Promise<AnalyticsActionResult<AnalyticsDateRange>> {
  try {
    const parsedWs = analyticsWorkspaceQuerySchema.safeParse({
      workspaceId: input?.workspaceId,
    });
    if (!parsedWs.success) {
      return {
        success: false,
        error: parsedWs.error.issues[0]?.message || 'Invalid workspace query.',
      };
    }

    const parsed = analyticsDateRangeSchema.safeParse(input ?? {});
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message || 'Invalid date range parameters.',
      };
    }

    const { user } = await requireAnalyticsPortalPermission(
      'analytics.portal.view',
      parsedWs.data.workspaceId
    );
    const defaults = await resolveAnalyticsWorkspaceDefaults(user.workspaceId);

    const resolved = resolveAnalyticsDateRange({
      preset: parsed.data.preset,
      startDate: parsed.data.startDate,
      endDate: parsed.data.endDate,
      timezone: parsed.data.timezone ?? defaults.timezone,
      comparePreviousPeriod: parsed.data.comparePreviousPeriod,
      fiscalYearStartMonth: defaults.fiscalYearStartMonth,
    });

    await recordAnalyticsAuditEvent({
      actor: user,
      workspaceId: user.workspaceId,
      action: 'analytics.date_range.resolved',
      requiredPermission: 'analytics.portal.view',
      details: {
        preset: resolved.preset,
        startDate: resolved.startDate,
        endDate: resolved.endDate,
      },
    });

    return { success: true, data: resolved };
  } catch (error) {
    return {
      success: false,
      error: getActionErrorMessage(error, 'Unable to resolve analytics date range.'),
    };
  }
}
