'use server';

import { prisma } from '@/lib/prisma';
import {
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

    const row = await prisma.workspaceSettings.upsert({
      where: { id: 'default' },
      update: {
        ...(updates.workspaceName !== undefined && {
          workspaceName: updates.workspaceName.trim(),
        }),
        ...(updates.workspaceSlug !== undefined && {
          workspaceSlug: updates.workspaceSlug.trim(),
        }),
        ...(updates.workspacePlan !== undefined && {
          workspacePlan: updates.workspacePlan.trim(),
        }),
        ...(updates.timezone !== undefined && { timezone: updates.timezone }),
        ...(updates.dateFormat !== undefined && { dateFormat: updates.dateFormat }),
        ...(updates.workingDays !== undefined && {
          workingDays: updates.workingDays,
        }),
        ...(updates.defaultTaskView !== undefined && {
          defaultTaskView: updates.defaultTaskView,
        }),
        ...(updates.density !== undefined && { density: updates.density }),
        ...(updates.emailNotifications !== undefined && {
          emailNotifications: updates.emailNotifications,
        }),
        ...(updates.deadlineReminders !== undefined && {
          deadlineReminders: updates.deadlineReminders,
        }),
        ...(updates.commentMentions !== undefined && {
          commentMentions: updates.commentMentions,
        }),
      },
      create: {
        id: 'default',
        workspaceName: updates.workspaceName?.trim() || 'ArthoVista Workspace',
        workspaceSlug: updates.workspaceSlug?.trim() || 'arthovista-hq',
        workspacePlan: updates.workspacePlan?.trim() || 'Enterprise',
      },
    });

    await recordAuditLog({
      actor: user,
      action: 'SETTINGS_UPDATED',
      targetType: 'SETTINGS',
      targetId: row.id,
      targetLabel: row.workspaceName,
      metadata: updates,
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
    await prisma.notification.updateMany({
      where: { id: notificationId, userId: user.id },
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

    let nextPasswordHash: string | undefined;
    if (input.newPassword) {
      if (!input.currentPassword) {
        return {
          ok: false,
          error: 'Current password is required to set a new password.',
        };
      }
      if (input.newPassword.length < 6) {
        return {
          ok: false,
          error: 'New password must be at least 6 characters.',
        };
      }
      const existing = await prisma.user.findUnique({ where: { id: user.id } });
      if (!existing || !verifyPassword(input.currentPassword, existing.passwordHash)) {
        return { ok: false, error: 'Current password is incorrect.' };
      }
      nextPasswordHash = hashPassword(input.newPassword);
    }

    const nextName = input.name?.trim();
    const updated = await prisma.user.update({
      where: { id: user.id },
      data: {
        ...(nextName && {
          name: nextName,
          initials: computeInitials(nextName),
        }),
        ...(input.availability !== undefined && { availability: input.availability }),
        ...(input.location !== undefined && { location: input.location.trim() }),
        ...(input.bio !== undefined && { bio: input.bio.trim() }),
        ...(nextPasswordHash && { passwordHash: nextPasswordHash }),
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

    const search = filters?.search?.trim();
    const targetType = filters?.targetType;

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
        include: {
          department: true,
          members: { select: { userId: true } },
        },
      }),
      prisma.task.findMany(),
      prisma.user.findMany({
        include: {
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
