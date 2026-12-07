'use server';

import { getActionErrorMessage } from '@/lib/rbac';
import {
  buildAnalyticsPortalAccessContext,
  recordAnalyticsAuditEvent,
  requireAnalyticsPortalPermission,
} from '../lib';
import { resolveAnalyticsWorkspaceName } from '../repositories/analytics.repository';
import {
  goalCancelSchema,
  goalCreateSchema,
  goalExportSchema,
  goalIdQuerySchema,
  goalsListQuerySchema,
  goalUpdateSchema,
} from '../schemas';
import {
  cancelAnalyticsGoal,
  createAnalyticsGoal,
  exportGoalsCsv,
  queryGoalDetail,
  queryGoalsDashboard,
  updateAnalyticsGoal,
} from '../services';
import type {
  GoalCategoryKey,
  GoalDetailDTO,
  GoalDirectionType,
  GoalFrequencyType,
  GoalProgressStatus,
  GoalsDashboardDTO,
  GoalUnitType,
  GoalVisibilityType,
  Phase8GoalExportDataset,
} from '../types';
import type { AnalyticsActionResult } from './analytics.actions';

export interface GoalsQueryInput {
  workspaceId?: string;
  category?: 'ALL' | GoalCategoryKey;
  status?: 'ALL' | GoalProgressStatus;
  departmentId?: string;
  ownerId?: string;
  fiscalYearStart?: number;
  quarter?: number;
  monthKey?: string;
}

export interface GoalCreateInput {
  workspaceId?: string;
  title: string;
  description?: string;
  category: GoalCategoryKey;
  metricKey: string;
  targetValue: number;
  unit: GoalUnitType;
  direction: GoalDirectionType;
  frequency?: GoalFrequencyType;
  startDate: string;
  endDate: string;
  departmentId?: string | null;
  ownerId?: string | null;
  clientId?: string | null;
  projectId?: string | null;
  visibility?: GoalVisibilityType;
}

export interface GoalUpdateInput {
  workspaceId?: string;
  goalId: string;
  title: string;
  description?: string;
  targetValue: number;
  direction: GoalDirectionType;
  frequency: GoalFrequencyType;
  startDate: string;
  endDate: string;
  departmentId?: string | null;
  ownerId?: string | null;
  visibility: GoalVisibilityType;
}

export interface GoalCancelInput {
  workspaceId?: string;
  goalId: string;
  reason: string;
}

export interface GoalExportInput {
  workspaceId?: string;
  dataset: Phase8GoalExportDataset;
  category?: 'ALL' | GoalCategoryKey;
  status?: 'ALL' | GoalProgressStatus;
  departmentId?: string;
  ownerId?: string;
}

export async function getGoalsDashboardAction(
  input?: GoalsQueryInput
): Promise<AnalyticsActionResult<GoalsDashboardDTO>> {
  try {
    const parsed = goalsListQuerySchema.safeParse(input ?? {});
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message || 'Invalid goals query.',
      };
    }

    const { user, grantedPermissions } = await requireAnalyticsPortalPermission(
      'analytics.goals.manage',
      parsed.data.workspaceId
    );
    const workspaceName = await resolveAnalyticsWorkspaceName(user.workspaceId);
    const context = buildAnalyticsPortalAccessContext(
      user,
      grantedPermissions,
      user.workspaceId,
      workspaceName
    );

    const data = await queryGoalsDashboard({
      user,
      context,
      filters: {
        category: parsed.data.category,
        status: parsed.data.status,
        departmentId: parsed.data.departmentId,
        ownerId: parsed.data.ownerId,
        fiscalYearStart: parsed.data.fiscalYearStart,
        quarter: parsed.data.quarter,
        monthKey: parsed.data.monthKey,
      },
    });

    await recordAnalyticsAuditEvent({
      actor: user,
      workspaceId: user.workspaceId,
      action: 'analytics.goals_dashboard.viewed',
      requiredPermission: 'analytics.goals.manage',
      details: {
        goalCount: data.goals.length,
        category: parsed.data.category,
        status: parsed.data.status,
      },
    });

    return { success: true, data };
  } catch (error) {
    return {
      success: false,
      error: getActionErrorMessage(error, 'Unable to load Goals & Targets.'),
    };
  }
}

export async function getGoalDetailAction(
  goalId: string,
  workspaceId?: string
): Promise<AnalyticsActionResult<GoalDetailDTO>> {
  try {
    const parsed = goalIdQuerySchema.safeParse({ goalId, workspaceId });
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message || 'Invalid goal identifier.',
      };
    }

    const { user, grantedPermissions } = await requireAnalyticsPortalPermission(
      'analytics.goals.manage',
      parsed.data.workspaceId
    );
    const workspaceName = await resolveAnalyticsWorkspaceName(user.workspaceId);
    const context = buildAnalyticsPortalAccessContext(
      user,
      grantedPermissions,
      user.workspaceId,
      workspaceName
    );

    const detail = await queryGoalDetail({
      user,
      context,
      goalId: parsed.data.goalId,
    });
    return { success: true, data: detail };
  } catch (error) {
    return {
      success: false,
      error: getActionErrorMessage(error, 'Unable to load goal details.'),
    };
  }
}

export async function createGoalAction(
  input: GoalCreateInput
): Promise<AnalyticsActionResult<{ id: string }>> {
  try {
    const parsed = goalCreateSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error:
          parsed.error.issues[0]?.message || 'Invalid goal configuration.',
      };
    }

    const { user, grantedPermissions } = await requireAnalyticsPortalPermission(
      'analytics.goals.manage',
      parsed.data.workspaceId
    );
    const workspaceName = await resolveAnalyticsWorkspaceName(user.workspaceId);
    const context = buildAnalyticsPortalAccessContext(
      user,
      grantedPermissions,
      user.workspaceId,
      workspaceName
    );

    const created = await createAnalyticsGoal({
      user,
      context,
      input: parsed.data,
    });

    await recordAnalyticsAuditEvent({
      actor: user,
      workspaceId: user.workspaceId,
      action: 'analytics.goal.created',
      targetId: created.id,
      targetLabel: parsed.data.title,
      requiredPermission: 'analytics.goals.manage',
      details: {
        category: parsed.data.category,
        metricKey: parsed.data.metricKey,
        targetValue: parsed.data.targetValue,
      },
    });

    return { success: true, data: created };
  } catch (error) {
    return {
      success: false,
      error: getActionErrorMessage(error, 'Unable to create goal.'),
    };
  }
}

export async function updateGoalAction(
  input: GoalUpdateInput
): Promise<AnalyticsActionResult<{ updated: boolean }>> {
  try {
    const parsed = goalUpdateSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message || 'Invalid goal update payload.',
      };
    }

    const { user, grantedPermissions } = await requireAnalyticsPortalPermission(
      'analytics.goals.manage',
      parsed.data.workspaceId
    );
    const workspaceName = await resolveAnalyticsWorkspaceName(user.workspaceId);
    const context = buildAnalyticsPortalAccessContext(
      user,
      grantedPermissions,
      user.workspaceId,
      workspaceName
    );

    await updateAnalyticsGoal({
      user,
      context,
      input: parsed.data,
    });

    await recordAnalyticsAuditEvent({
      actor: user,
      workspaceId: user.workspaceId,
      action: 'analytics.goal.updated',
      targetId: parsed.data.goalId,
      targetLabel: parsed.data.title,
      requiredPermission: 'analytics.goals.manage',
    });

    return { success: true, data: { updated: true } };
  } catch (error) {
    return {
      success: false,
      error: getActionErrorMessage(error, 'Unable to update goal.'),
    };
  }
}

export async function cancelGoalAction(
  input: GoalCancelInput
): Promise<AnalyticsActionResult<{ cancelled: boolean }>> {
  try {
    const parsed = goalCancelSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error:
          parsed.error.issues[0]?.message || 'Invalid goal cancellation input.',
      };
    }

    const { user, grantedPermissions } = await requireAnalyticsPortalPermission(
      'analytics.goals.manage',
      parsed.data.workspaceId
    );
    const workspaceName = await resolveAnalyticsWorkspaceName(user.workspaceId);
    const context = buildAnalyticsPortalAccessContext(
      user,
      grantedPermissions,
      user.workspaceId,
      workspaceName
    );

    await cancelAnalyticsGoal({
      user,
      context,
      goalId: parsed.data.goalId,
      reason: parsed.data.reason,
    });

    await recordAnalyticsAuditEvent({
      actor: user,
      workspaceId: user.workspaceId,
      action: 'analytics.goal.cancelled',
      targetId: parsed.data.goalId,
      requiredPermission: 'analytics.goals.manage',
      details: { reason: parsed.data.reason },
    });

    return { success: true, data: { cancelled: true } };
  } catch (error) {
    return {
      success: false,
      error: getActionErrorMessage(error, 'Unable to cancel goal.'),
    };
  }
}

export async function exportGoalsCsvAction(
  input: GoalExportInput
): Promise<
  AnalyticsActionResult<{ fileName: string; csvContent: string; rowCount: number }>
> {
  try {
    const parsed = goalExportSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message || 'Invalid export parameters.',
      };
    }

    const { user, grantedPermissions } = await requireAnalyticsPortalPermission(
      ['analytics.reports.export', 'analytics.goals.manage'],
      parsed.data.workspaceId
    );
    const workspaceName = await resolveAnalyticsWorkspaceName(user.workspaceId);
    const context = buildAnalyticsPortalAccessContext(
      user,
      grantedPermissions,
      user.workspaceId,
      workspaceName
    );

    const exported = await exportGoalsCsv({
      user,
      context,
      dataset: parsed.data.dataset,
      filters: {
        category: parsed.data.category,
        status: parsed.data.status,
        departmentId: parsed.data.departmentId,
        ownerId: parsed.data.ownerId,
      },
    });

    await recordAnalyticsAuditEvent({
      actor: user,
      workspaceId: user.workspaceId,
      action: 'analytics.goals.exported',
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
      error: getActionErrorMessage(error, 'Unable to export Goals CSV.'),
    };
  }
}
