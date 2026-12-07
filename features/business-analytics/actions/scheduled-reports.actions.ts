'use server';

import { getActionErrorMessage } from '@/lib/rbac';
import {
  buildAnalyticsPortalAccessContext,
  recordAnalyticsAuditEvent,
  requireAnalyticsPortalPermission,
} from '../lib';
import { resolveAnalyticsWorkspaceName } from '../repositories/analytics.repository';
import {
  scheduledExecutionRetrySchema,
  scheduledReportCreateSchema,
  scheduledReportStatusActionSchema,
  scheduledReportsListQuerySchema,
  scheduledReportUpdateSchema,
} from '../schemas';
import {
  cancelScheduledReport,
  createScheduledReport,
  getScheduledReportDetail,
  getScheduledReportsDashboard,
  pauseScheduledReport,
  resumeScheduledReport,
  retryScheduledExecution,
  runScheduledReportNow,
  updateScheduledReport,
} from '../services';
import type {
  AnalyticsDateRangePreset,
  AnalyticsScheduledReportDTO,
  ScheduledReportDeliveryChannel,
  ScheduledReportDetailDTO,
  ScheduledReportFormat,
  ScheduledReportFrequency,
  ScheduledReportMutationResult,
  ScheduledReportQuarterTiming,
  ScheduledReportRecipientType,
  ScheduledReportsDashboardDTO,
  ScheduledReportSourceType,
  ScheduledReportStatus,
} from '../types';
import type { AnalyticsActionResult } from './analytics.actions';

export interface ScheduledReportsListActionInput {
  workspaceId?: string;
  status?: 'ALL' | ScheduledReportStatus;
  frequency?: 'ALL' | ScheduledReportFrequency;
  deliveryChannel?: 'ALL' | ScheduledReportDeliveryChannel;
  search?: string;
  page?: number;
  pageSize?: number;
}

export interface ScheduledReportRecipientActionInput {
  recipientType: ScheduledReportRecipientType;
  userId?: string | null;
  email?: string | null;
  displayName?: string;
}

export interface ScheduledReportCreateActionInput {
  workspaceId?: string;
  name: string;
  description?: string;
  reportType: ScheduledReportSourceType;
  reportKey?: string | null;
  savedReportId?: string | null;
  frequency: ScheduledReportFrequency;
  timezone?: string;
  runTime: string;
  dayOfWeek?: number | null;
  dayOfMonth?: number | null;
  quarterTiming?: ScheduledReportQuarterTiming;
  dateRangePreset?: Extract<
    AnalyticsDateRangePreset,
    | 'LAST_7_DAYS'
    | 'LAST_30_DAYS'
    | 'THIS_MONTH'
    | 'LAST_MONTH'
    | 'THIS_QUARTER'
    | 'THIS_FY'
  >;
  startDate: string;
  endDate?: string | null;
  deliveryChannel: ScheduledReportDeliveryChannel;
  exportFormat: ScheduledReportFormat;
  recipients: ScheduledReportRecipientActionInput[];
}

export interface ScheduledReportUpdateActionInput {
  workspaceId?: string;
  scheduleId: string;
  name: string;
  description?: string;
  frequency: ScheduledReportFrequency;
  timezone?: string;
  runTime: string;
  dayOfWeek?: number | null;
  dayOfMonth?: number | null;
  quarterTiming?: ScheduledReportQuarterTiming;
  dateRangePreset?: Extract<
    AnalyticsDateRangePreset,
    | 'LAST_7_DAYS'
    | 'LAST_30_DAYS'
    | 'THIS_MONTH'
    | 'LAST_MONTH'
    | 'THIS_QUARTER'
    | 'THIS_FY'
  >;
  startDate: string;
  endDate?: string | null;
  deliveryChannel: ScheduledReportDeliveryChannel;
  exportFormat: ScheduledReportFormat;
  recipients: ScheduledReportRecipientActionInput[];
}

export async function getScheduledReportsDashboardAction(
  input?: ScheduledReportsListActionInput
): Promise<AnalyticsActionResult<ScheduledReportsDashboardDTO>> {
  try {
    const parsed = scheduledReportsListQuerySchema.safeParse(input ?? {});
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid schedule filter query.',
      };
    }

    const { user, grantedPermissions } = await requireAnalyticsPortalPermission(
      'analytics.schedules.view',
      parsed.data.workspaceId
    );
    const workspaceName = await resolveAnalyticsWorkspaceName(user.workspaceId);
    const context = buildAnalyticsPortalAccessContext(
      user,
      grantedPermissions,
      user.workspaceId,
      workspaceName
    );
    const data = await getScheduledReportsDashboard({
      user,
      context,
      query: parsed.data,
    });

    await recordAnalyticsAuditEvent({
      actor: user,
      workspaceId: context.workspaceId,
      action: 'analytics.scheduled_reports.viewed',
      requiredPermission: 'analytics.schedules.view',
      details: {
        statusFilter: parsed.data.status,
        page: parsed.data.page,
        totalSchedules: data.summary.totalSchedules,
      },
    });

    return { success: true, data };
  } catch (err) {
    return {
      success: false,
      error: getActionErrorMessage(err, 'Failed to load scheduled reports.'),
    };
  }
}

export async function getScheduledReportDetailAction(input: {
  scheduleId: string;
  workspaceId?: string;
}): Promise<AnalyticsActionResult<ScheduledReportDetailDTO>> {
  try {
    const parsed = scheduledReportStatusActionSchema.safeParse({
      scheduleId: input.scheduleId,
      workspaceId: input.workspaceId,
    });
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid schedule identifier.',
      };
    }

    const { user, grantedPermissions } = await requireAnalyticsPortalPermission(
      'analytics.schedules.view',
      parsed.data.workspaceId
    );
    const workspaceName = await resolveAnalyticsWorkspaceName(user.workspaceId);
    const context = buildAnalyticsPortalAccessContext(
      user,
      grantedPermissions,
      user.workspaceId,
      workspaceName
    );
    const detail = await getScheduledReportDetail({
      context,
      scheduleId: parsed.data.scheduleId,
    });

    return { success: true, data: detail };
  } catch (err) {
    return {
      success: false,
      error: getActionErrorMessage(err, 'Failed to load schedule details.'),
    };
  }
}

export async function createScheduledReportAction(
  input: ScheduledReportCreateActionInput
): Promise<AnalyticsActionResult<AnalyticsScheduledReportDTO>> {
  try {
    const parsed = scheduledReportCreateSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid scheduled report input.',
      };
    }

    const { user, grantedPermissions } = await requireAnalyticsPortalPermission(
      'analytics.schedules.manage',
      parsed.data.workspaceId
    );
    const workspaceName = await resolveAnalyticsWorkspaceName(user.workspaceId);
    const context = buildAnalyticsPortalAccessContext(
      user,
      grantedPermissions,
      user.workspaceId,
      workspaceName
    );
    const schedule = await createScheduledReport({
      user,
      context,
      input: parsed.data,
    });

    await recordAnalyticsAuditEvent({
      actor: user,
      workspaceId: context.workspaceId,
      action: 'analytics.scheduled_report.created',
      targetId: schedule.id,
      targetLabel: schedule.name,
      requiredPermission: 'analytics.schedules.manage',
      details: {
        reportType: schedule.reportType,
        reportKey: schedule.reportKey,
        savedReportId: schedule.savedReportId,
        frequency: schedule.frequency,
        deliveryChannel: schedule.deliveryChannel,
        exportFormat: schedule.exportFormat,
        recipientCount: schedule.recipients.length,
      },
    });

    return { success: true, data: schedule };
  } catch (err) {
    return {
      success: false,
      error: getActionErrorMessage(err, 'Failed to create scheduled report.'),
    };
  }
}

export async function updateScheduledReportAction(
  input: ScheduledReportUpdateActionInput
): Promise<AnalyticsActionResult<AnalyticsScheduledReportDTO>> {
  try {
    const parsed = scheduledReportUpdateSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid schedule update input.',
      };
    }

    const { user, grantedPermissions } = await requireAnalyticsPortalPermission(
      'analytics.schedules.manage',
      parsed.data.workspaceId
    );
    const workspaceName = await resolveAnalyticsWorkspaceName(user.workspaceId);
    const context = buildAnalyticsPortalAccessContext(
      user,
      grantedPermissions,
      user.workspaceId,
      workspaceName
    );
    const schedule = await updateScheduledReport({
      user,
      context,
      input: parsed.data,
    });

    await recordAnalyticsAuditEvent({
      actor: user,
      workspaceId: context.workspaceId,
      action: 'analytics.scheduled_report.updated',
      targetId: schedule.id,
      targetLabel: schedule.name,
      requiredPermission: 'analytics.schedules.manage',
      details: {
        frequency: schedule.frequency,
        deliveryChannel: schedule.deliveryChannel,
        exportFormat: schedule.exportFormat,
        recipientCount: schedule.recipients.length,
      },
    });

    return { success: true, data: schedule };
  } catch (err) {
    return {
      success: false,
      error: getActionErrorMessage(err, 'Failed to update scheduled report.'),
    };
  }
}

export async function pauseScheduledReportAction(input: {
  scheduleId: string;
  workspaceId?: string;
}): Promise<AnalyticsActionResult<AnalyticsScheduledReportDTO>> {
  try {
    const parsed = scheduledReportStatusActionSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid schedule ID.',
      };
    }

    const { user, grantedPermissions } = await requireAnalyticsPortalPermission(
      'analytics.schedules.manage',
      parsed.data.workspaceId
    );
    const workspaceName = await resolveAnalyticsWorkspaceName(user.workspaceId);
    const context = buildAnalyticsPortalAccessContext(
      user,
      grantedPermissions,
      user.workspaceId,
      workspaceName
    );
    const schedule = await pauseScheduledReport({
      user,
      context,
      scheduleId: parsed.data.scheduleId,
    });

    await recordAnalyticsAuditEvent({
      actor: user,
      workspaceId: context.workspaceId,
      action: 'analytics.scheduled_report.paused',
      targetId: schedule.id,
      targetLabel: schedule.name,
      requiredPermission: 'analytics.schedules.manage',
    });

    return { success: true, data: schedule };
  } catch (err) {
    return {
      success: false,
      error: getActionErrorMessage(err, 'Failed to pause schedule.'),
    };
  }
}

export async function resumeScheduledReportAction(input: {
  scheduleId: string;
  workspaceId?: string;
}): Promise<AnalyticsActionResult<AnalyticsScheduledReportDTO>> {
  try {
    const parsed = scheduledReportStatusActionSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid schedule ID.',
      };
    }

    const { user, grantedPermissions } = await requireAnalyticsPortalPermission(
      'analytics.schedules.manage',
      parsed.data.workspaceId
    );
    const workspaceName = await resolveAnalyticsWorkspaceName(user.workspaceId);
    const context = buildAnalyticsPortalAccessContext(
      user,
      grantedPermissions,
      user.workspaceId,
      workspaceName
    );
    const schedule = await resumeScheduledReport({
      user,
      context,
      scheduleId: parsed.data.scheduleId,
    });

    await recordAnalyticsAuditEvent({
      actor: user,
      workspaceId: context.workspaceId,
      action: 'analytics.scheduled_report.resumed',
      targetId: schedule.id,
      targetLabel: schedule.name,
      requiredPermission: 'analytics.schedules.manage',
    });

    return { success: true, data: schedule };
  } catch (err) {
    return {
      success: false,
      error: getActionErrorMessage(err, 'Failed to resume schedule.'),
    };
  }
}

export async function cancelScheduledReportAction(input: {
  scheduleId: string;
  reason?: string;
  workspaceId?: string;
}): Promise<AnalyticsActionResult<AnalyticsScheduledReportDTO>> {
  try {
    const parsed = scheduledReportStatusActionSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid schedule ID.',
      };
    }

    const { user, grantedPermissions } = await requireAnalyticsPortalPermission(
      'analytics.schedules.manage',
      parsed.data.workspaceId
    );
    const workspaceName = await resolveAnalyticsWorkspaceName(user.workspaceId);
    const context = buildAnalyticsPortalAccessContext(
      user,
      grantedPermissions,
      user.workspaceId,
      workspaceName
    );
    const schedule = await cancelScheduledReport({
      user,
      context,
      scheduleId: parsed.data.scheduleId,
      reason: parsed.data.reason,
    });

    await recordAnalyticsAuditEvent({
      actor: user,
      workspaceId: context.workspaceId,
      action: 'analytics.scheduled_report.cancelled',
      targetId: schedule.id,
      targetLabel: schedule.name,
      requiredPermission: 'analytics.schedules.manage',
      details: { reason: parsed.data.reason ?? '' },
    });

    return { success: true, data: schedule };
  } catch (err) {
    return {
      success: false,
      error: getActionErrorMessage(err, 'Failed to cancel schedule.'),
    };
  }
}

export async function runScheduledReportNowAction(input: {
  scheduleId: string;
  workspaceId?: string;
}): Promise<AnalyticsActionResult<ScheduledReportMutationResult>> {
  try {
    const parsed = scheduledReportStatusActionSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid schedule ID.',
      };
    }

    const { user, grantedPermissions } = await requireAnalyticsPortalPermission(
      'analytics.schedules.execute',
      parsed.data.workspaceId
    );
    const workspaceName = await resolveAnalyticsWorkspaceName(user.workspaceId);
    const context = buildAnalyticsPortalAccessContext(
      user,
      grantedPermissions,
      user.workspaceId,
      workspaceName
    );
    const result = await runScheduledReportNow({
      user,
      context,
      scheduleId: parsed.data.scheduleId,
    });

    await recordAnalyticsAuditEvent({
      actor: user,
      workspaceId: context.workspaceId,
      action: 'analytics.scheduled_report.executed',
      targetId: result.schedule.id,
      targetLabel: result.schedule.name,
      requiredPermission: 'analytics.schedules.execute',
      details: {
        triggerType: 'MANUAL',
        executionStatus: result.execution?.status ?? 'UNKNOWN',
        deliveredCount: result.execution?.deliveredCount ?? 0,
        failedCount: result.execution?.failedCount ?? 0,
      },
    });

    return { success: true, data: result };
  } catch (err) {
    return {
      success: false,
      error: getActionErrorMessage(err, 'Failed to execute scheduled report.'),
    };
  }
}

export async function retryScheduledExecutionAction(input: {
  executionId: string;
  workspaceId?: string;
}): Promise<AnalyticsActionResult<ScheduledReportMutationResult>> {
  try {
    const parsed = scheduledExecutionRetrySchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message || 'executionId is required.',
      };
    }

    const { user, grantedPermissions } = await requireAnalyticsPortalPermission(
      'analytics.schedules.execute',
      parsed.data.workspaceId
    );
    const workspaceName = await resolveAnalyticsWorkspaceName(user.workspaceId);
    const context = buildAnalyticsPortalAccessContext(
      user,
      grantedPermissions,
      user.workspaceId,
      workspaceName
    );
    const result = await retryScheduledExecution({
      user,
      context,
      executionId: parsed.data.executionId,
    });

    await recordAnalyticsAuditEvent({
      actor: user,
      workspaceId: context.workspaceId,
      action: 'analytics.scheduled_report.retried',
      targetId: result.schedule.id,
      targetLabel: result.schedule.name,
      requiredPermission: 'analytics.schedules.execute',
      details: {
        executionId: parsed.data.executionId,
        retryExecutionStatus: result.execution?.status ?? 'UNKNOWN',
        retryCount: result.execution?.retryCount ?? 0,
      },
    });

    return { success: true, data: result };
  } catch (err) {
    return {
      success: false,
      error: getActionErrorMessage(err, 'Failed to retry failed execution.'),
    };
  }
}
