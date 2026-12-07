'use server';

import { prisma } from '@/lib/prisma';
import { getActionErrorMessage } from '@/lib/rbac';
import {
  buildAnalyticsPortalAccessContext,
  recordAnalyticsAuditEvent,
  requireAnalyticsPortalPermission,
} from '../lib';
import {
  employeeAnalyticsQuerySchema,
  employeeDetailQuerySchema,
  phase4ExportSchema,
  salesAnalyticsQuerySchema,
} from '../schemas';
import {
  generatePhase4CsvExport,
  queryEmployeeAnalytics,
  queryEmployeeDetailAnalytics,
  querySalesAnalytics,
  resolveAnalyticsDateRange,
  resolveAnalyticsWorkspaceDefaults,
} from '../services';
import type {
  AnalyticsDateRange,
  AnalyticsDateRangePreset,
  EmployeeAnalyticsDTO,
  EmployeeDetailAnalyticsDTO,
  Phase4ExportDataset,
  SalesAnalyticsDTO,
} from '../types';
import type { AnalyticsActionResult } from './analytics.actions';

export interface SalesQueryInput {
  workspaceId?: string;
  dateRange?: {
    preset?: AnalyticsDateRangePreset;
    startDate?: string;
    endDate?: string;
    timezone?: string;
    comparePreviousPeriod?: boolean;
  };
}

export interface EmployeeQueryInput {
  workspaceId?: string;
  dateRange?: {
    preset?: AnalyticsDateRangePreset;
    startDate?: string;
    endDate?: string;
    timezone?: string;
    comparePreviousPeriod?: boolean;
  };
  departmentId?: string;
  teamId?: string;
}

export interface EmployeeDetailQueryInput {
  workspaceId?: string;
  employeeId: string;
  dateRange?: {
    preset?: AnalyticsDateRangePreset;
    startDate?: string;
    endDate?: string;
    timezone?: string;
    comparePreviousPeriod?: boolean;
  };
}

export interface Phase4ExportInput {
  workspaceId?: string;
  dataset: Phase4ExportDataset;
  dateRange?: {
    preset?: AnalyticsDateRangePreset;
    startDate?: string;
    endDate?: string;
    timezone?: string;
    comparePreviousPeriod?: boolean;
  };
  departmentId?: string;
  teamId?: string;
}

async function resolveWorkspaceAndRange(
  workspaceId: string,
  dateRangeInput?: SalesQueryInput['dateRange'],
  defaultPreset: AnalyticsDateRangePreset = 'THIS_FY'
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

export async function getSalesAnalyticsAction(
  input?: SalesQueryInput
): Promise<AnalyticsActionResult<SalesAnalyticsDTO>> {
  try {
    const parsed = salesAnalyticsQuerySchema.safeParse(input ?? {});
    if (!parsed.success) {
      return {
        success: false,
        error:
          parsed.error.issues[0]?.message || 'Invalid sales analytics query.',
      };
    }

    const { user, grantedPermissions } = await requireAnalyticsPortalPermission(
      'analytics.sales.view',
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

    const data = await querySalesAnalytics({ user, context, dateRange });

    await recordAnalyticsAuditEvent({
      actor: user,
      workspaceId: user.workspaceId,
      action: 'analytics.sales_dashboard.viewed',
      requiredPermission: 'analytics.sales.view',
      details: {
        startDate: dateRange.startDate,
        endDate: dateRange.endDate,
      },
    });

    return { success: true, data };
  } catch (error) {
    return {
      success: false,
      error: getActionErrorMessage(error, 'Unable to load Sales Analytics.'),
    };
  }
}

export async function getEmployeeAnalyticsAction(
  input?: EmployeeQueryInput
): Promise<AnalyticsActionResult<EmployeeAnalyticsDTO>> {
  try {
    const parsed = employeeAnalyticsQuerySchema.safeParse(input ?? {});
    if (!parsed.success) {
      return {
        success: false,
        error:
          parsed.error.issues[0]?.message ||
          'Invalid employee analytics query.',
      };
    }

    const { user, grantedPermissions } = await requireAnalyticsPortalPermission(
      ['analytics.employee.view', 'analytics.operations.view'],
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

    const data = await queryEmployeeAnalytics({
      user,
      context,
      dateRange,
      departmentId: parsed.data.departmentId,
      teamId: parsed.data.teamId,
    });

    await recordAnalyticsAuditEvent({
      actor: user,
      workspaceId: user.workspaceId,
      action: 'analytics.employee_dashboard.viewed',
      requiredPermission: 'analytics.employee.view',
      details: {
        departmentId: parsed.data.departmentId ?? null,
        teamId: parsed.data.teamId ?? null,
      },
    });

    return { success: true, data };
  } catch (error) {
    return {
      success: false,
      error: getActionErrorMessage(
        error,
        'Unable to load Employee Performance Analytics.'
      ),
    };
  }
}

export async function getEmployeeDetailAnalyticsAction(
  input: EmployeeDetailQueryInput
): Promise<AnalyticsActionResult<EmployeeDetailAnalyticsDTO>> {
  try {
    const parsed = employeeDetailQuerySchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error:
          parsed.error.issues[0]?.message ||
          'Invalid employee detail request.',
      };
    }

    const { user, grantedPermissions } = await requireAnalyticsPortalPermission(
      ['analytics.employee.view', 'analytics.operations.view'],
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

    const data = await queryEmployeeDetailAnalytics({
      user,
      context,
      employeeId: parsed.data.employeeId,
      dateRange,
    });

    await recordAnalyticsAuditEvent({
      actor: user,
      workspaceId: user.workspaceId,
      action: 'analytics.employee_detail.viewed',
      targetId: parsed.data.employeeId,
      requiredPermission: 'analytics.employee.view',
    });

    return { success: true, data };
  } catch (error) {
    return {
      success: false,
      error: getActionErrorMessage(
        error,
        'Unable to load employee task breakdown.'
      ),
    };
  }
}

export async function exportSalesEmployeeCsvAction(
  input: Phase4ExportInput
): Promise<
  AnalyticsActionResult<{
    fileName: string;
    csvContent: string;
    rowCount: number;
  }>
> {
  try {
    const parsed = phase4ExportSchema.safeParse(input);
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
      'THIS_FY'
    );
    const context = buildAnalyticsPortalAccessContext(
      user,
      grantedPermissions,
      user.workspaceId,
      workspaceName
    );

    const exported = await generatePhase4CsvExport({
      user,
      context,
      dataset: parsed.data.dataset,
      dateRange,
      departmentId: parsed.data.departmentId,
      teamId: parsed.data.teamId,
    });

    await recordAnalyticsAuditEvent({
      actor: user,
      workspaceId: user.workspaceId,
      action: 'analytics.sales_employee.exported',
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
