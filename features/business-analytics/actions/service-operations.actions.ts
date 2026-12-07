'use server';

import { prisma } from '@/lib/prisma';
import { getActionErrorMessage } from '@/lib/rbac';
import {
  buildAnalyticsPortalAccessContext,
  recordAnalyticsAuditEvent,
  requireAnalyticsPortalPermission,
} from '../lib';
import {
  operationsAnalyticsQuerySchema,
  phase5ExportSchema,
  serviceAnalyticsQuerySchema,
} from '../schemas';
import {
  generatePhase5CsvExport,
  queryOperationsAnalytics,
  queryServiceDeliveryAnalytics,
  resolveAnalyticsDateRange,
  resolveAnalyticsWorkspaceDefaults,
} from '../services';
import type {
  AnalyticsDateRange,
  AnalyticsDateRangePreset,
  OperationsAnalyticsDTO,
  OperationsTrendGranularity,
  Phase5ExportDataset,
  ServiceAnalyticsDTO,
} from '../types';
import type { AnalyticsActionResult } from './analytics.actions';

export interface ServiceQueryInput {
  workspaceId?: string;
  dateRange?: {
    preset?: AnalyticsDateRangePreset;
    startDate?: string;
    endDate?: string;
    timezone?: string;
    comparePreviousPeriod?: boolean;
  };
  clientId?: string;
  departmentId?: string;
}

export interface OperationsQueryInput {
  workspaceId?: string;
  dateRange?: {
    preset?: AnalyticsDateRangePreset;
    startDate?: string;
    endDate?: string;
    timezone?: string;
    comparePreviousPeriod?: boolean;
  };
  granularity?: OperationsTrendGranularity;
  departmentId?: string;
  projectId?: string;
}

export interface Phase5ExportInput {
  workspaceId?: string;
  dataset: Phase5ExportDataset;
  dateRange?: {
    preset?: AnalyticsDateRangePreset;
    startDate?: string;
    endDate?: string;
    timezone?: string;
    comparePreviousPeriod?: boolean;
  };
  granularity?: OperationsTrendGranularity;
  departmentId?: string;
  projectId?: string;
  clientId?: string;
}

async function resolveWorkspaceAndRange(
  workspaceId: string,
  dateRangeInput?: ServiceQueryInput['dateRange'],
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

export async function getServiceAnalyticsAction(
  input?: ServiceQueryInput
): Promise<AnalyticsActionResult<ServiceAnalyticsDTO>> {
  try {
    const parsed = serviceAnalyticsQuerySchema.safeParse(input ?? {});
    if (!parsed.success) {
      return {
        success: false,
        error:
          parsed.error.issues[0]?.message || 'Invalid service analytics query.',
      };
    }

    const { user, grantedPermissions } = await requireAnalyticsPortalPermission(
      'analytics.service.view',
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

    const data = await queryServiceDeliveryAnalytics({
      user,
      context,
      dateRange,
      clientId: parsed.data.clientId,
      departmentId: parsed.data.departmentId,
    });

    await recordAnalyticsAuditEvent({
      actor: user,
      workspaceId: user.workspaceId,
      action: 'analytics.service_dashboard.viewed',
      requiredPermission: 'analytics.service.view',
      details: {
        startDate: dateRange.startDate,
        endDate: dateRange.endDate,
        clientId: parsed.data.clientId ?? null,
        departmentId: parsed.data.departmentId ?? null,
      },
    });

    return { success: true, data };
  } catch (error) {
    return {
      success: false,
      error: getActionErrorMessage(
        error,
        'Unable to load Service Delivery Analytics.'
      ),
    };
  }
}

export async function getOperationsAnalyticsAction(
  input?: OperationsQueryInput
): Promise<AnalyticsActionResult<OperationsAnalyticsDTO>> {
  try {
    const parsed = operationsAnalyticsQuerySchema.safeParse(input ?? {});
    if (!parsed.success) {
      return {
        success: false,
        error:
          parsed.error.issues[0]?.message ||
          'Invalid operations analytics query.',
      };
    }

    const { user, grantedPermissions } = await requireAnalyticsPortalPermission(
      'analytics.operations.view',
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

    const data = await queryOperationsAnalytics({
      user,
      context,
      dateRange,
      granularity: parsed.data.granularity,
      departmentId: parsed.data.departmentId,
      projectId: parsed.data.projectId,
    });

    await recordAnalyticsAuditEvent({
      actor: user,
      workspaceId: user.workspaceId,
      action: 'analytics.operations_dashboard.viewed',
      requiredPermission: 'analytics.operations.view',
      details: {
        granularity: parsed.data.granularity,
        startDate: dateRange.startDate,
        endDate: dateRange.endDate,
        departmentId: parsed.data.departmentId ?? null,
        projectId: parsed.data.projectId ?? null,
      },
    });

    return { success: true, data };
  } catch (error) {
    return {
      success: false,
      error: getActionErrorMessage(
        error,
        'Unable to load Operations Analytics.'
      ),
    };
  }
}

export async function exportServiceOperationsCsvAction(
  input: Phase5ExportInput
): Promise<
  AnalyticsActionResult<{
    fileName: string;
    csvContent: string;
    rowCount: number;
  }>
> {
  try {
    const parsed = phase5ExportSchema.safeParse(input);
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

    const exported = await generatePhase5CsvExport({
      user,
      context,
      dataset: parsed.data.dataset,
      dateRange,
      granularity: parsed.data.granularity,
      departmentId: parsed.data.departmentId,
      projectId: parsed.data.projectId,
      clientId: parsed.data.clientId,
    });

    await recordAnalyticsAuditEvent({
      actor: user,
      workspaceId: user.workspaceId,
      action: 'analytics.service_operations.exported',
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
