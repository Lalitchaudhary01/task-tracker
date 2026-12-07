'use server';

import { prisma } from '@/lib/prisma';
import { getActionErrorMessage } from '@/lib/rbac';
import {
  buildAnalyticsPortalAccessContext,
  recordAnalyticsAuditEvent,
  requireAnalyticsPortalPermission,
} from '../lib';
import {
  marketingAnalyticsQuerySchema,
  partnerAnalyticsQuerySchema,
  phase6ExportSchema,
} from '../schemas';
import {
  generatePhase6CsvExport,
  queryMarketingAnalytics,
  queryPartnerAnalytics,
  resolveAnalyticsDateRange,
  resolveAnalyticsWorkspaceDefaults,
} from '../services';
import type {
  AnalyticsDateRange,
  AnalyticsDateRangePreset,
  MarketingAnalyticsDTO,
  OperationsTrendGranularity,
  PartnerAnalyticsDTO,
  Phase6ExportDataset,
} from '../types';
import type { AnalyticsActionResult } from './analytics.actions';

export interface MarketingQueryInput {
  workspaceId?: string;
  dateRange?: {
    preset?: AnalyticsDateRangePreset;
    startDate?: string;
    endDate?: string;
    timezone?: string;
    comparePreviousPeriod?: boolean;
  };
  granularity?: OperationsTrendGranularity;
}

export interface PartnerQueryInput {
  workspaceId?: string;
  dateRange?: {
    preset?: AnalyticsDateRangePreset;
    startDate?: string;
    endDate?: string;
    timezone?: string;
    comparePreviousPeriod?: boolean;
  };
}

export interface Phase6ExportInput {
  workspaceId?: string;
  dataset: Phase6ExportDataset;
  dateRange?: {
    preset?: AnalyticsDateRangePreset;
    startDate?: string;
    endDate?: string;
    timezone?: string;
    comparePreviousPeriod?: boolean;
  };
  granularity?: OperationsTrendGranularity;
}

async function resolveWorkspaceAndRange(
  workspaceId: string,
  dateRangeInput?: MarketingQueryInput['dateRange'],
  defaultPreset: AnalyticsDateRangePreset = 'THIS_MONTH'
): Promise<{ workspaceName: string; dateRange: AnalyticsDateRange }> {
  const [ws, defaults] = await Promise.all([
    prisma.workspaceSettings.findUnique({
      where: { id: workspaceId },
      select: { workspaceName: true },
    }),
    resolveAnalyticsWorkspaceDefaults(workspaceId),
  ]);

  const dateRange = resolveAnalyticsDateRange({
    preset: dateRangeInput?.preset ?? defaultPreset,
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

export async function getMarketingAnalyticsAction(
  input?: MarketingQueryInput
): Promise<AnalyticsActionResult<MarketingAnalyticsDTO>> {
  try {
    const parsed = marketingAnalyticsQuerySchema.safeParse(input ?? {});
    if (!parsed.success) {
      return {
        success: false,
        error:
          parsed.error.issues[0]?.message ||
          'Invalid marketing analytics query.',
      };
    }

    const { user, grantedPermissions } = await requireAnalyticsPortalPermission(
      'analytics.marketing.view',
      parsed.data.workspaceId
    );
    const { workspaceName, dateRange } = await resolveWorkspaceAndRange(
      user.workspaceId,
      parsed.data.dateRange,
      'THIS_MONTH'
    );
    const context = buildAnalyticsPortalAccessContext(
      user,
      grantedPermissions,
      user.workspaceId,
      workspaceName
    );

    const data = await queryMarketingAnalytics({
      user,
      context,
      dateRange,
      granularity: parsed.data.granularity,
    });

    await recordAnalyticsAuditEvent({
      actor: user,
      workspaceId: user.workspaceId,
      action: 'analytics.marketing_dashboard.viewed',
      requiredPermission: 'analytics.marketing.view',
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
        'Unable to load Marketing Analytics.'
      ),
    };
  }
}

export async function getPartnerAnalyticsAction(
  input?: PartnerQueryInput
): Promise<AnalyticsActionResult<PartnerAnalyticsDTO>> {
  try {
    const parsed = partnerAnalyticsQuerySchema.safeParse(input ?? {});
    if (!parsed.success) {
      return {
        success: false,
        error:
          parsed.error.issues[0]?.message ||
          'Invalid partner analytics query.',
      };
    }

    const { user, grantedPermissions } = await requireAnalyticsPortalPermission(
      'analytics.partner.view',
      parsed.data.workspaceId
    );
    const { workspaceName, dateRange } = await resolveWorkspaceAndRange(
      user.workspaceId,
      parsed.data.dateRange,
      'THIS_FY'
    );
    const context = buildAnalyticsPortalAccessContext(
      user,
      grantedPermissions,
      user.workspaceId,
      workspaceName
    );

    const data = await queryPartnerAnalytics({
      user,
      context,
      dateRange,
    });

    await recordAnalyticsAuditEvent({
      actor: user,
      workspaceId: user.workspaceId,
      action: 'analytics.partner_dashboard.viewed',
      requiredPermission: 'analytics.partner.view',
      details: {
        startDate: dateRange.startDate,
        endDate: dateRange.endDate,
      },
    });

    return { success: true, data };
  } catch (error) {
    return {
      success: false,
      error: getActionErrorMessage(error, 'Unable to load Partner Analytics.'),
    };
  }
}

export async function exportMarketingPartnerCsvAction(
  input: Phase6ExportInput
): Promise<
  AnalyticsActionResult<{
    fileName: string;
    csvContent: string;
    rowCount: number;
  }>
> {
  try {
    const parsed = phase6ExportSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message || 'Invalid CSV export query.',
      };
    }

    const { user, grantedPermissions } = await requireAnalyticsPortalPermission(
      'analytics.reports.export',
      parsed.data.workspaceId
    );
    const { workspaceName, dateRange } = await resolveWorkspaceAndRange(
      user.workspaceId,
      parsed.data.dateRange,
      'THIS_MONTH'
    );
    const context = buildAnalyticsPortalAccessContext(
      user,
      grantedPermissions,
      user.workspaceId,
      workspaceName
    );

    const exported = await generatePhase6CsvExport({
      user,
      context,
      dataset: parsed.data.dataset,
      dateRange,
      granularity: parsed.data.granularity,
    });

    await recordAnalyticsAuditEvent({
      actor: user,
      workspaceId: user.workspaceId,
      action: 'analytics.marketing_partner.exported',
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
      error: getActionErrorMessage(error, 'Unable to export CSV report.'),
    };
  }
}
