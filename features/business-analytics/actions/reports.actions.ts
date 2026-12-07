'use server';

import { prisma } from '@/lib/prisma';
import { getActionErrorMessage } from '@/lib/rbac';
import {
  buildAnalyticsPortalAccessContext,
  recordAnalyticsAuditEvent,
  requireAnalyticsPortalPermission,
} from '../lib';
import {
  analyticsWorkspaceQuerySchema,
  customReportDeleteSchema,
  customReportPreviewSchema,
  customReportSaveSchema,
  misReportRunSchema,
} from '../schemas';
import {
  checkUserFinancePortalAccess,
  checkUserHrPortalReadAccess,
  deleteSavedCustomReport,
  executeMisReport,
  exportCustomReportCsv,
  exportMisReportCsv,
  getAuthorizedCustomReportSources,
  getAuthorizedMisReportCatalog,
  listSavedCustomReports,
  resolveAnalyticsDateRange,
  resolveAnalyticsWorkspaceDefaults,
  runCustomReportPreview,
  saveCustomReportDefinition,
} from '../services';
import type {
  AnalyticsDateRange,
  AnalyticsDateRangePreset,
  CustomReportDataSourceSpecDTO,
  CustomReportDefinitionDTO,
  CustomReportPreviewResultDTO,
  MisReportCatalogItemDTO,
  MisReportExecutionResultDTO,
  MisReportKey,
  SavedCustomReportDTO,
} from '../types';
import type { AnalyticsActionResult } from './analytics.actions';

export interface MisReportRunInput {
  workspaceId?: string;
  reportKey: MisReportKey;
  dateRange?: {
    preset?: AnalyticsDateRangePreset;
    startDate?: string;
    endDate?: string;
    timezone?: string;
    comparePreviousPeriod?: boolean;
  };
  departmentId?: string;
  clientId?: string;
  projectId?: string;
  employeeId?: string;
  status?: string;
}

export interface CustomReportPreviewInput {
  workspaceId?: string;
  definition: CustomReportDefinitionDTO;
  page?: number;
  pageSize?: number;
}

export interface CustomReportSaveInput {
  workspaceId?: string;
  id?: string;
  name: string;
  description?: string;
  definition: CustomReportDefinitionDTO;
}

export interface CustomReportDeleteInput {
  workspaceId?: string;
  id: string;
}

export interface CustomReportBuilderContextDTO {
  sources: CustomReportDataSourceSpecDTO[];
  savedReports: SavedCustomReportDTO[];
  hasFinancePortalAccess: boolean;
  canExportReports: boolean;
}

async function resolveContextAndRange(
  userWorkspaceId: string,
  dateRangeInput?: MisReportRunInput['dateRange']
): Promise<{ workspaceName: string; dateRange: AnalyticsDateRange }> {
  const [ws, defaults] = await Promise.all([
    prisma.workspaceSettings.findUnique({
      where: { id: userWorkspaceId },
      select: { workspaceName: true },
    }),
    resolveAnalyticsWorkspaceDefaults(userWorkspaceId),
  ]);

  const dateRange = resolveAnalyticsDateRange({
    preset: dateRangeInput?.preset ?? 'THIS_MONTH',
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

export async function getMisReportCatalogAction(
  workspaceId?: string
): Promise<AnalyticsActionResult<MisReportCatalogItemDTO[]>> {
  try {
    const parsed = analyticsWorkspaceQuerySchema.safeParse({ workspaceId });
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message || 'Invalid workspace query.',
      };
    }
    const { user, grantedPermissions } = await requireAnalyticsPortalPermission(
      'analytics.reports.view',
      parsed.data.workspaceId
    );
    const { workspaceName } = await resolveContextAndRange(user.workspaceId);
    const context = buildAnalyticsPortalAccessContext(
      user,
      grantedPermissions,
      user.workspaceId,
      workspaceName
    );
    const [hasFinancePortalAccess, hasHrPortalAccess] = await Promise.all([
      checkUserFinancePortalAccess(user),
      Promise.resolve(checkUserHrPortalReadAccess(user)),
    ]);

    return {
      success: true,
      data: getAuthorizedMisReportCatalog({
        context,
        hasFinancePortalAccess,
        hasHrPortalAccess,
      }),
    };
  } catch (error) {
    return {
      success: false,
      error: getActionErrorMessage(error, 'Unable to load MIS report catalog.'),
    };
  }
}

export async function executeMisReportAction(
  input: MisReportRunInput
): Promise<AnalyticsActionResult<MisReportExecutionResultDTO>> {
  try {
    const parsed = misReportRunSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error:
          parsed.error.issues[0]?.message || 'Invalid MIS report query.',
      };
    }

    const { user, grantedPermissions } = await requireAnalyticsPortalPermission(
      'analytics.reports.view',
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

    const result = await executeMisReport({
      user,
      context,
      reportKey: parsed.data.reportKey,
      dateRange,
      filters: {
        departmentId: parsed.data.departmentId,
        clientId: parsed.data.clientId,
        projectId: parsed.data.projectId,
        employeeId: parsed.data.employeeId,
        status: parsed.data.status,
      },
    });

    await recordAnalyticsAuditEvent({
      actor: user,
      workspaceId: user.workspaceId,
      action: 'analytics.mis_report.executed',
      requiredPermission: result.requiredPermission,
      details: {
        reportKey: result.reportKey,
        rowCount: result.totalRows,
      },
    });

    return { success: true, data: result };
  } catch (error) {
    return {
      success: false,
      error: getActionErrorMessage(error, 'Unable to run MIS report.'),
    };
  }
}

export async function exportMisReportCsvAction(
  input: MisReportRunInput
): Promise<
  AnalyticsActionResult<{ fileName: string; csvContent: string; rowCount: number }>
> {
  try {
    const parsed = misReportRunSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message || 'Invalid MIS export query.',
      };
    }

    const { user, grantedPermissions } = await requireAnalyticsPortalPermission(
      ['analytics.reports.export', 'analytics.reports.view'],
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

    const exported = await exportMisReportCsv({
      user,
      context,
      reportKey: parsed.data.reportKey,
      dateRange,
      filters: {
        departmentId: parsed.data.departmentId,
        clientId: parsed.data.clientId,
        projectId: parsed.data.projectId,
        employeeId: parsed.data.employeeId,
        status: parsed.data.status,
      },
    });

    await recordAnalyticsAuditEvent({
      actor: user,
      workspaceId: user.workspaceId,
      action: 'analytics.mis_report.exported',
      requiredPermission: 'analytics.reports.export',
      details: {
        reportKey: parsed.data.reportKey,
        rowCount: exported.rowCount,
      },
    });

    return { success: true, data: exported };
  } catch (error) {
    return {
      success: false,
      error: getActionErrorMessage(error, 'Unable to export MIS report CSV.'),
    };
  }
}

export async function getCustomReportBuilderContextAction(
  workspaceId?: string
): Promise<AnalyticsActionResult<CustomReportBuilderContextDTO>> {
  try {
    const parsed = analyticsWorkspaceQuerySchema.safeParse({ workspaceId });
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message || 'Invalid workspace query.',
      };
    }
    const { user, grantedPermissions } = await requireAnalyticsPortalPermission(
      'analytics.reports.manage',
      parsed.data.workspaceId
    );
    const { workspaceName } = await resolveContextAndRange(user.workspaceId);
    const context = buildAnalyticsPortalAccessContext(
      user,
      grantedPermissions,
      user.workspaceId,
      workspaceName
    );
    const [hasFinancePortalAccess, savedReports] = await Promise.all([
      checkUserFinancePortalAccess(user),
      listSavedCustomReports(context),
    ]);

    return {
      success: true,
      data: {
        sources: getAuthorizedCustomReportSources({
          context,
          hasFinancePortalAccess,
        }),
        savedReports,
        hasFinancePortalAccess,
        canExportReports: context.confidentialBoundaries.canExportReports,
      },
    };
  } catch (error) {
    return {
      success: false,
      error: getActionErrorMessage(
        error,
        'Unable to load Custom Report Builder.'
      ),
    };
  }
}

export async function previewCustomReportAction(
  input: CustomReportPreviewInput
): Promise<AnalyticsActionResult<CustomReportPreviewResultDTO>> {
  try {
    const parsed = customReportPreviewSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error:
          parsed.error.issues[0]?.message ||
          'Invalid custom report definition.',
      };
    }

    const { user, grantedPermissions } = await requireAnalyticsPortalPermission(
      'analytics.reports.manage',
      parsed.data.workspaceId
    );
    const { workspaceName } = await resolveContextAndRange(user.workspaceId);
    const context = buildAnalyticsPortalAccessContext(
      user,
      grantedPermissions,
      user.workspaceId,
      workspaceName
    );

    const preview = await runCustomReportPreview({
      user,
      context,
      definition: parsed.data.definition,
      page: parsed.data.page,
      pageSize: parsed.data.pageSize,
    });

    await recordAnalyticsAuditEvent({
      actor: user,
      workspaceId: user.workspaceId,
      action: 'analytics.custom_report.previewed',
      requiredPermission: 'analytics.reports.manage',
      details: {
        dataSource: parsed.data.definition.dataSource,
        columnsCount: parsed.data.definition.columns.length,
        totalCount: preview.totalCount,
      },
    });

    return { success: true, data: preview };
  } catch (error) {
    return {
      success: false,
      error: getActionErrorMessage(
        error,
        'Unable to preview custom report.'
      ),
    };
  }
}

export async function exportCustomReportCsvAction(input: {
  workspaceId?: string;
  definition: CustomReportDefinitionDTO;
}): Promise<
  AnalyticsActionResult<{ fileName: string; csvContent: string; rowCount: number }>
> {
  try {
    const parsed = customReportPreviewSchema.safeParse({
      workspaceId: input.workspaceId,
      definition: input.definition,
      page: 1,
      pageSize: 50,
    });
    if (!parsed.success) {
      return {
        success: false,
        error:
          parsed.error.issues[0]?.message ||
          'Invalid custom report export definition.',
      };
    }

    const { user, grantedPermissions } = await requireAnalyticsPortalPermission(
      ['analytics.reports.export', 'analytics.reports.manage'],
      parsed.data.workspaceId
    );
    const { workspaceName } = await resolveContextAndRange(user.workspaceId);
    const context = buildAnalyticsPortalAccessContext(
      user,
      grantedPermissions,
      user.workspaceId,
      workspaceName
    );

    const exported = await exportCustomReportCsv({
      user,
      context,
      definition: parsed.data.definition,
    });

    await recordAnalyticsAuditEvent({
      actor: user,
      workspaceId: user.workspaceId,
      action: 'analytics.custom_report.exported',
      requiredPermission: 'analytics.reports.export',
      details: {
        dataSource: parsed.data.definition.dataSource,
        rowCount: exported.rowCount,
      },
    });

    return { success: true, data: exported };
  } catch (error) {
    return {
      success: false,
      error: getActionErrorMessage(
        error,
        'Unable to export custom report CSV.'
      ),
    };
  }
}

export async function saveCustomReportAction(
  input: CustomReportSaveInput
): Promise<AnalyticsActionResult<SavedCustomReportDTO>> {
  try {
    const parsed = customReportSaveSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error:
          parsed.error.issues[0]?.message ||
          'Invalid saved report definition.',
      };
    }

    const { user, grantedPermissions } = await requireAnalyticsPortalPermission(
      'analytics.reports.manage',
      parsed.data.workspaceId
    );
    const { workspaceName } = await resolveContextAndRange(user.workspaceId);
    const context = buildAnalyticsPortalAccessContext(
      user,
      grantedPermissions,
      user.workspaceId,
      workspaceName
    );

    const saved = await saveCustomReportDefinition({
      user,
      context,
      id: parsed.data.id,
      name: parsed.data.name,
      description: parsed.data.description,
      definition: parsed.data.definition,
    });

    await recordAnalyticsAuditEvent({
      actor: user,
      workspaceId: user.workspaceId,
      action: 'analytics.custom_report.saved',
      targetId: saved.id,
      targetLabel: saved.name,
      requiredPermission: 'analytics.reports.manage',
      details: {
        dataSource: saved.dataSource,
        schemaVersion: saved.schemaVersion,
      },
    });

    return { success: true, data: saved };
  } catch (error) {
    return {
      success: false,
      error: getActionErrorMessage(error, 'Unable to save custom report.'),
    };
  }
}

export async function deleteSavedCustomReportAction(
  input: CustomReportDeleteInput
): Promise<AnalyticsActionResult<{ deletedId: string }>> {
  try {
    const parsed = customReportDeleteSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message || 'Invalid delete request.',
      };
    }

    const { user, grantedPermissions } = await requireAnalyticsPortalPermission(
      'analytics.reports.manage',
      parsed.data.workspaceId
    );
    const { workspaceName } = await resolveContextAndRange(user.workspaceId);
    const context = buildAnalyticsPortalAccessContext(
      user,
      grantedPermissions,
      user.workspaceId,
      workspaceName
    );

    await deleteSavedCustomReport({ context, id: parsed.data.id });

    await recordAnalyticsAuditEvent({
      actor: user,
      workspaceId: user.workspaceId,
      action: 'analytics.custom_report.deleted',
      targetId: parsed.data.id,
      requiredPermission: 'analytics.reports.manage',
    });

    return { success: true, data: { deletedId: parsed.data.id } };
  } catch (error) {
    return {
      success: false,
      error: getActionErrorMessage(error, 'Unable to delete saved report.'),
    };
  }
}
