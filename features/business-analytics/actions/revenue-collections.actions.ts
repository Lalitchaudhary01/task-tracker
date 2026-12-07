'use server';

import { prisma } from '@/lib/prisma';
import { getActionErrorMessage } from '@/lib/rbac';
import {
  buildAnalyticsPortalAccessContext,
  recordAnalyticsAuditEvent,
  requireAnalyticsPortalPermission,
} from '../lib';
import {
  collectionsAnalyticsQuerySchema,
  revenueAnalyticsQuerySchema,
  revenueCollectionsExportSchema,
} from '../schemas';
import {
  generateRevenueCollectionsCsvExport,
  queryCollectionsAnalytics,
  queryRevenueAnalytics,
  resolveAnalyticsDateRange,
  resolveAnalyticsWorkspaceDefaults,
} from '../services';
import type {
  AnalyticsDateRange,
  AnalyticsDateRangePreset,
  CollectionsAnalyticsDTO,
  RevenueAnalyticsDTO,
  RevenueCollectionsExportDataset,
  RevenueTrendGranularity,
} from '../types';
import type { AnalyticsActionResult } from './analytics.actions';

export interface RevenueQueryInput {
  workspaceId?: string;
  dateRange?: {
    preset?: AnalyticsDateRangePreset;
    startDate?: string;
    endDate?: string;
    timezone?: string;
    comparePreviousPeriod?: boolean;
  };
  granularity?: RevenueTrendGranularity;
}

export interface CollectionsQueryInput {
  workspaceId?: string;
  dateRange?: {
    preset?: AnalyticsDateRangePreset;
    startDate?: string;
    endDate?: string;
    timezone?: string;
    comparePreviousPeriod?: boolean;
  };
}

export interface RevenueCollectionsExportInput {
  workspaceId?: string;
  dataset: RevenueCollectionsExportDataset;
  dateRange?: {
    preset?: AnalyticsDateRangePreset;
    startDate?: string;
    endDate?: string;
    timezone?: string;
    comparePreviousPeriod?: boolean;
  };
  granularity?: RevenueTrendGranularity;
}

async function resolveContextAndRange(
  userWorkspaceId: string,
  dateRangeInput?: RevenueQueryInput['dateRange']
): Promise<{ workspaceName: string; dateRange: AnalyticsDateRange }> {
  const [ws, defaults] = await Promise.all([
    prisma.workspaceSettings.findUnique({
      where: { id: userWorkspaceId },
      select: { workspaceName: true },
    }),
    resolveAnalyticsWorkspaceDefaults(userWorkspaceId),
  ]);

  const dateRange = resolveAnalyticsDateRange({
    preset: dateRangeInput?.preset ?? 'THIS_FY',
    startDate: dateRangeInput?.startDate,
    endDate: dateRangeInput?.endDate,
    timezone: defaults.timezone,
    comparePreviousPeriod: dateRangeInput?.comparePreviousPeriod ?? true,
    fiscalYearStartMonth: defaults.fiscalYearStartMonth,
  });

  return {
    workspaceName: ws?.workspaceName || 'ArthoVista Workspace',
    dateRange,
  };
}

export async function getRevenueAnalyticsAction(
  input?: RevenueQueryInput
): Promise<AnalyticsActionResult<RevenueAnalyticsDTO>> {
  try {
    const parsed = revenueAnalyticsQuerySchema.safeParse(input ?? {});
    if (!parsed.success) {
      return {
        success: false,
        error:
          parsed.error.issues[0]?.message || 'Invalid revenue analytics query.',
      };
    }

    const { user, grantedPermissions } = await requireAnalyticsPortalPermission(
      'analytics.revenue.view',
      parsed.data.workspaceId
    );

    const { workspaceName, dateRange } = await resolveContextAndRange(
      user.workspaceId,
      parsed.data.dateRange
    );

    const context = buildAnalyticsPortalAccessContext(
      user,
      grantedPermissions,
      user.workspaceId,
      workspaceName
    );

    const data = await queryRevenueAnalytics({
      user,
      context,
      dateRange,
      granularity: parsed.data.granularity,
    });

    await recordAnalyticsAuditEvent({
      actor: user,
      workspaceId: user.workspaceId,
      action: 'analytics.revenue_dashboard.viewed',
      requiredPermission: 'analytics.revenue.view',
      details: {
        granularity: parsed.data.granularity,
        startDate: dateRange.startDate,
        endDate: dateRange.endDate,
      },
    });

    return { success: true, data };
  } catch (error) {
    return {
      success: false,
      error: getActionErrorMessage(
        error,
        'Unable to load Revenue Analytics.'
      ),
    };
  }
}

export async function getCollectionsAnalyticsAction(
  input?: CollectionsQueryInput
): Promise<AnalyticsActionResult<CollectionsAnalyticsDTO>> {
  try {
    const parsed = collectionsAnalyticsQuerySchema.safeParse(input ?? {});
    if (!parsed.success) {
      return {
        success: false,
        error:
          parsed.error.issues[0]?.message ||
          'Invalid collections analytics query.',
      };
    }

    const { user, grantedPermissions } = await requireAnalyticsPortalPermission(
      'analytics.collections.view',
      parsed.data.workspaceId
    );

    const { workspaceName, dateRange } = await resolveContextAndRange(
      user.workspaceId,
      parsed.data.dateRange
    );

    const context = buildAnalyticsPortalAccessContext(
      user,
      grantedPermissions,
      user.workspaceId,
      workspaceName
    );

    const data = await queryCollectionsAnalytics({
      user,
      context,
      dateRange,
    });

    await recordAnalyticsAuditEvent({
      actor: user,
      workspaceId: user.workspaceId,
      action: 'analytics.collections_dashboard.viewed',
      requiredPermission: 'analytics.collections.view',
      details: {
        startDate: dateRange.startDate,
        endDate: dateRange.endDate,
      },
    });

    return { success: true, data };
  } catch (error) {
    return {
      success: false,
      error: getActionErrorMessage(
        error,
        'Unable to load Collections Analytics.'
      ),
    };
  }
}

export async function exportRevenueCollectionsCsvAction(
  input: RevenueCollectionsExportInput
): Promise<
  AnalyticsActionResult<{
    fileName: string;
    csvContent: string;
    rowCount: number;
  }>
> {
  try {
    const parsed = revenueCollectionsExportSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message || 'Invalid export parameters.',
      };
    }

    const { user, grantedPermissions } = await requireAnalyticsPortalPermission(
      'analytics.reports.export',
      parsed.data.workspaceId
    );

    const { workspaceName, dateRange } = await resolveContextAndRange(
      user.workspaceId,
      parsed.data.dateRange
    );

    const context = buildAnalyticsPortalAccessContext(
      user,
      grantedPermissions,
      user.workspaceId,
      workspaceName
    );

    const exported = await generateRevenueCollectionsCsvExport({
      user,
      context,
      dataset: parsed.data.dataset,
      dateRange,
      granularity: parsed.data.granularity,
    });

    await recordAnalyticsAuditEvent({
      actor: user,
      workspaceId: user.workspaceId,
      action: 'analytics.revenue_collections.exported',
      requiredPermission: 'analytics.reports.export',
      details: {
        dataset: parsed.data.dataset,
        rowCount: exported.rowCount,
      },
    });

    return { success: true, data: exported };
  } catch (error) {
    return {
      success: false,
      error: getActionErrorMessage(
        error,
        'Unable to export revenue & collections CSV.'
      ),
    };
  }
}
