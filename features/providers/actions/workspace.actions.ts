'use server';

import { cookies } from 'next/headers';
import { prisma } from '@/lib/prisma';
import {
  auditLogFilterSchema,
  notificationIdSchema,
  updateMyProfileSchema,
  updateWorkspaceSettingsSchema,
} from '../schemas/workspace.schemas';
import {
  buildProjectScopeWhere,
  buildTaskScopeWhere,
  canAccessProject,
  canAccessTask,
  getActionErrorMessage,
  invalidateAuthCache,
  requireAdmin,
  requireAuth,
  requirePermission,
} from '@/lib/rbac';
import { loadWorkspaceBundleForUser } from '@/lib/workspace-loader';
import { serializeUser } from '@/lib/serializers';
import { hashPassword, verifyPassword } from '@/lib/password';
import { recordAuditLog } from '@/lib/audit';
import { computeInitials } from '@/lib/domain-helpers';
import {
  createSessionToken,
  SESSION_COOKIE_NAME,
  SESSION_COOKIE_OPTIONS,
} from '@/lib/session';
import type {
  ActionResult,
  AuditLogEntry,
  AvailabilityStatus,
  TeamMember,
  WorkspaceBundle,
  WorkspaceSettings,
} from '@/types';

export async function getWorkspaceDataAction(): Promise<ActionResult<WorkspaceBundle>> {
  try {
    const user = await requireAuth();
    const data = await loadWorkspaceBundleForUser(user);
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to load workspace data.'),
    };
  }
}

export async function updateWorkspaceSettingsAction(
  updates: Partial<WorkspaceSettings>
): Promise<ActionResult<WorkspaceSettings>> {
  try {
    const user = await requirePermission('settings.manage');

    const parsed = updateWorkspaceSettingsSchema.safeParse(updates);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid workspace settings.',
      };
    }

    const safeUpdates = parsed.data;
    const row = await prisma.workspaceSettings.upsert({
      where: { id: user.workspaceId },
      update: {
        ...(safeUpdates.workspaceName !== undefined && {
          workspaceName: safeUpdates.workspaceName,
        }),
        ...(safeUpdates.workspaceSlug !== undefined && {
          workspaceSlug: safeUpdates.workspaceSlug,
        }),
        ...(safeUpdates.workspacePlan !== undefined && {
          workspacePlan: safeUpdates.workspacePlan,
        }),
        ...(safeUpdates.timezone !== undefined && { timezone: safeUpdates.timezone }),
        ...(safeUpdates.dateFormat !== undefined && {
          dateFormat: safeUpdates.dateFormat,
        }),
        ...(safeUpdates.workingDays !== undefined && {
          workingDays: safeUpdates.workingDays,
        }),
        ...(safeUpdates.defaultTaskView !== undefined && {
          defaultTaskView: safeUpdates.defaultTaskView,
        }),
        ...(safeUpdates.density !== undefined && { density: safeUpdates.density }),
        ...(safeUpdates.emailNotifications !== undefined && {
          emailNotifications: safeUpdates.emailNotifications,
        }),
        ...(safeUpdates.deadlineReminders !== undefined && {
          deadlineReminders: safeUpdates.deadlineReminders,
        }),
        ...(safeUpdates.commentMentions !== undefined && {
          commentMentions: safeUpdates.commentMentions,
        }),
      },
      create: {
        id: 'default',
        workspaceName: safeUpdates.workspaceName || 'ArthoVista Workspace',
        workspaceSlug: safeUpdates.workspaceSlug || 'arthovista-hq',
        workspacePlan: safeUpdates.workspacePlan || 'Enterprise',
      },
    });

    await recordAuditLog({
      actor: user,
      action: 'SETTINGS_UPDATED',
      targetType: 'SETTINGS',
      targetId: row.id,
      targetLabel: row.workspaceName,
      metadata: safeUpdates,
    });

    return {
      ok: true,
      data: {
        workspaceName: row.workspaceName,
        workspaceSlug: row.workspaceSlug,
        workspacePlan: row.workspacePlan,
        timezone: row.timezone,
        dateFormat: row.dateFormat,
        workingDays: row.workingDays,
        defaultTaskView: row.defaultTaskView === 'kanban' ? 'kanban' : 'list',
        density: row.density === 'compact' ? 'compact' : 'comfortable',
        emailNotifications: row.emailNotifications,
        deadlineReminders: row.deadlineReminders,
        commentMentions: row.commentMentions,
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to update settings.'),
    };
  }
}

export async function markNotificationReadAction(
  notificationId: string
): Promise<ActionResult> {
  try {
    const user = await requireAuth();
    const parsedId = notificationIdSchema.safeParse(notificationId);
    if (!parsedId.success) {
      return { ok: false, error: parsedId.error.issues[0]?.message ?? 'Invalid notification ID.' };
    }
    await prisma.notification.updateMany({
      where: { id: parsedId.data, userId: user.id },
      data: { read: true },
    });
    return { ok: true, data: undefined };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to update notification.'),
    };
  }
}

export async function markAllNotificationsReadAction(): Promise<ActionResult> {
  try {
    const user = await requireAuth();
    await prisma.notification.updateMany({
      where: { userId: user.id, read: false },
      data: { read: true },
    });
    return { ok: true, data: undefined };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to mark notifications read.'),
    };
  }
}

export async function updateMyProfileAction(input: {
  name?: string;
  availability?: AvailabilityStatus;
  location?: string;
  bio?: string;
  currentPassword?: string;
  newPassword?: string;
}): Promise<ActionResult<TeamMember>> {
  try {
    const user = await requireAuth();
    const parsedProfile = updateMyProfileSchema.safeParse(input);
    if (!parsedProfile.success) {
      return {
        ok: false,
        error: parsedProfile.error.issues[0]?.message ?? 'Invalid profile update.',
      };
    }

    const safeInput = parsedProfile.data;
    let nextPasswordHash: string | undefined;
    if (safeInput.newPassword) {
      if (!safeInput.currentPassword) {
        return {
          ok: false,
          error: 'Current password is required to set a new password.',
        };
      }
      const existing = await prisma.user.findUnique({ where: { id: user.id } });
      if (!existing || !verifyPassword(safeInput.currentPassword, existing.passwordHash)) {
        return { ok: false, error: 'Current password is incorrect.' };
      }
      nextPasswordHash = hashPassword(safeInput.newPassword);
    }

    const nextName = safeInput.name;
    const updated = await prisma.user.update({
      where: { id: user.id },
      data: {
        ...(nextName && {
          name: nextName,
          initials: computeInitials(nextName),
        }),
        ...(safeInput.availability !== undefined && { availability: safeInput.availability }),
        ...(safeInput.location !== undefined && { location: safeInput.location }),
        ...(safeInput.bio !== undefined && { bio: safeInput.bio }),
        ...(nextPasswordHash && {
          passwordHash: nextPasswordHash,
          tokenVersion: { increment: 1 },
        }),
      },
      include: {
        role: {
          select: {
            id: true,
            name: true,
            isAdmin: true,
            rolePermissions: { include: { permission: true } },
          },
        },
        department: { select: { id: true, name: true } },
        team: { select: { id: true, name: true } },
        manager: { select: { id: true, name: true } },
        teamLead: { select: { id: true, name: true } },
      },
    });

    await recordAuditLog({
      actor: user,
      action: 'PROFILE_UPDATED',
      targetType: 'USER',
      targetId: updated.id,
      targetLabel: updated.name,
    });

    invalidateAuthCache(user.id);
    if (nextPasswordHash) {
      const nextToken = await createSessionToken(updated.id, updated.tokenVersion);
      const cookieStore = await cookies();
      cookieStore.set(SESSION_COOKIE_NAME, nextToken, SESSION_COOKIE_OPTIONS);
    }
    return { ok: true, data: serializeUser(updated) };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to update profile.'),
    };
  }
}

export async function getAuditLogsAction(filters?: {
  search?: string;
  targetType?: string;
}): Promise<{ ok: true; data: AuditLogEntry[] } | { ok: false; status: number; error: string }> {
  try {
    await requireAdmin();

    const parsedFilter = auditLogFilterSchema.safeParse(filters ?? {});
    const search = parsedFilter.success ? parsedFilter.data.search : undefined;
    const targetType = parsedFilter.success ? parsedFilter.data.targetType : undefined;

    const logs = await prisma.auditLog.findMany({
      where: {
        ...(targetType && targetType !== 'all' ? { targetType } : {}),
        ...(search
          ? {
              OR: [
                { actorName: { contains: search, mode: 'insensitive' } },
                { actorEmail: { contains: search, mode: 'insensitive' } },
                { action: { contains: search, mode: 'insensitive' } },
                { targetLabel: { contains: search, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: 150,
    });

    return {
      ok: true,
      data: logs.map((log) => {
        let metadata: Record<string, unknown> = {};
        try {
          metadata = JSON.parse(log.metadata) as Record<string, unknown>;
        } catch {
          metadata = {};
        }
        return {
          id: log.id,
          actorId: log.actorId,
          actorName: log.actorName,
          actorEmail: log.actorEmail,
          actorRole: log.actorRole,
          action: log.action,
          targetType: log.targetType,
          targetId: log.targetId,
          targetLabel: log.targetLabel,
          metadata,
          createdAt: log.createdAt.toISOString(),
        };
      }),
    };
  } catch (err) {
    return {
      ok: false,
      status: 403,
      error: getActionErrorMessage(err, 'Audit logs access denied.'),
    };
  }
}

export interface AnalyticsActionPayload {
  summary: {
    totalProjects: number;
    totalTasks: number;
    completedTasks: number;
    inProgressTasks: number;
    blockedTasks: number;
    overdueTasks: number;
    completionRate: number;
  };
  statusBreakdown: Array<{ status: string; count: number }>;
  priorityBreakdown: Array<{ priority: string; count: number }>;
  projectHealth: Array<{
    id: string;
    code: string;
    name: string;
    department: string;
    status: string;
    deadline: string;
    totalTasks: number;
    completedTasks: number;
    overdueTasks: number;
    completionRate: number;
  }>;
  teamPerformance: Array<{
    userId: string;
    name: string;
    roleName: string;
    department: string;
    total: number;
    completed: number;
    overdue: number;
    completionRate: number;
  }>;
}

export async function getAnalyticsAction(): Promise<
  { ok: true; data: AnalyticsActionPayload } | { ok: false; status: number; error: string }
> {
  try {
    const user = await requirePermission(['analytics.view', 'analytics.team_view']);

    const [allProjects, allTasks, allUsers] = await Promise.all([
      prisma.project.findMany({
        where: buildProjectScopeWhere(user),
        select: {
          id: true,
          code: true,
          name: true,
          ownerId: true,
          departmentId: true,
          status: true,
          deadline: true,
          department: { select: { name: true } },
          members: { select: { userId: true } },
        },
      }),
      prisma.task.findMany({
        where: buildTaskScopeWhere(user),
        select: {
          id: true,
          projectId: true,
          assigneeId: true,
          assignedById: true,
          status: true,
          priority: true,
          dueDate: true,
        },
      }),
      prisma.user.findMany({
        select: {
          id: true,
          name: true,
          status: true,
          role: { select: { name: true } },
          department: { select: { name: true } },
        },
      }),
    ]);

    const visibleProjects = allProjects.filter((p) =>
      canAccessProject(user, {
        id: p.id,
        ownerId: p.ownerId,
        departmentId: p.departmentId,
        memberIds: p.members.map((m) => m.userId),
      })
    );
    const projectMap = new Map(visibleProjects.map((p) => [p.id, p]));

    const visibleTasks = allTasks.filter((t) => {
      const proj = projectMap.get(t.projectId);
      return canAccessTask(
        user,
        {
          id: t.id,
          projectId: t.projectId,
          assigneeId: t.assigneeId,
          assignedById: t.assignedById,
        },
        proj
          ? {
              id: proj.id,
              ownerId: proj.ownerId,
              departmentId: proj.departmentId,
              memberIds: proj.members.map((m) => m.userId),
            }
          : undefined
      );
    });

    const today = new Date().toISOString().slice(0, 10);
    const completedTasks = visibleTasks.filter((t) => t.status === 'Completed').length;
    const inProgressTasks = visibleTasks.filter((t) => t.status === 'In Progress').length;
    const blockedTasks = visibleTasks.filter((t) => t.status === 'Blocked').length;
    const overdueTasks = visibleTasks.filter(
      (t) => t.status !== 'Completed' && t.dueDate < today
    ).length;

    const statuses = ['Todo', 'In Progress', 'In Review', 'Completed', 'Blocked'];
    const priorities = ['Urgent', 'High', 'Medium', 'Low'];

    const projectHealth = visibleProjects.map((p) => {
      const pTasks = visibleTasks.filter((t) => t.projectId === p.id);
      const pDone = pTasks.filter((t) => t.status === 'Completed').length;
      const pOverdue = pTasks.filter((t) => t.status !== 'Completed' && t.dueDate < today).length;
      return {
        id: p.id,
        code: p.code,
        name: p.name,
        department: p.department.name,
        status: p.status,
        deadline: p.deadline,
        totalTasks: pTasks.length,
        completedTasks: pDone,
        overdueTasks: pOverdue,
        completionRate: pTasks.length > 0 ? Math.round((pDone / pTasks.length) * 100) : 0,
      };
    });

    const teamPerformance = allUsers
      .map((u) => {
        const uTasks = visibleTasks.filter((t) => t.assigneeId === u.id);
        const uDone = uTasks.filter((t) => t.status === 'Completed').length;
        const uOverdue = uTasks.filter((t) => t.status !== 'Completed' && t.dueDate < today).length;
        return {
          userId: u.id,
          name: u.name,
          roleName: u.role.name,
          department: u.department.name,
          total: uTasks.length,
          completed: uDone,
          overdue: uOverdue,
          completionRate: uTasks.length > 0 ? Math.round((uDone / uTasks.length) * 100) : 0,
        };
      })
      .filter((row) => row.total > 0);

    return {
      ok: true,
      data: {
        summary: {
          totalProjects: visibleProjects.length,
          totalTasks: visibleTasks.length,
          completedTasks,
          inProgressTasks,
          blockedTasks,
          overdueTasks,
          completionRate:
            visibleTasks.length > 0
              ? Math.round((completedTasks / visibleTasks.length) * 100)
              : 0,
        },
        statusBreakdown: statuses.map((s) => ({
          status: s,
          count: visibleTasks.filter((t) => t.status === s).length,
        })),
        priorityBreakdown: priorities.map((p) => ({
          priority: p,
          count: visibleTasks.filter((t) => t.priority === p).length,
        })),
        projectHealth,
        teamPerformance,
      },
    };
  } catch (err) {
    return {
      ok: false,
      status: 403,
      error: getActionErrorMessage(err, 'Analytics access denied.'),
    };
  }
}
