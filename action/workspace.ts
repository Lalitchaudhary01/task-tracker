'use server';

import { prisma } from '@/lib/prisma';
import {
  canAccessProject,
  canAccessTask,
  getActionErrorMessage,
  hasPermission,
  requireAdmin,
  requireAuth,
  requirePermission,
} from '@/lib/rbac';
import {
  serializeAuthUser,
  serializeProject,
  serializeTask,
  serializeUser,
} from '@/lib/serializers';
import { hashPassword, verifyPassword } from '@/lib/password';
import { recordAuditLog } from '@/lib/audit';
import { computeInitials } from '@/lib/domain-helpers';
import type {
  ActionResult,
  ActivityLogItem,
  AuditLogEntry,
  AvailabilityStatus,
  PermissionKey,
  TeamMember,
  WorkspaceBundle,
  WorkspaceSettings,
} from '@/types';

export async function getWorkspaceDataAction(): Promise<ActionResult<WorkspaceBundle>> {
  try {
    const user = await requireAuth();

    const [
      allProjects,
      allTasks,
      allUsers,
      departments,
      teams,
      roles,
      permissions,
      notifications,
      notes,
      settingsRow,
      recentAuditLogs,
    ] = await Promise.all([
      prisma.project.findMany({
        include: {
          department: true,
          members: { select: { userId: true, projectRole: true } },
        },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.task.findMany({
        include: {
          attachments: true,
          comments: {
            include: {
              author: { select: { name: true, loginRole: true, role: { select: { name: true } } } },
              replies: {
                include: {
                  author: { select: { name: true, loginRole: true, role: { select: { name: true } } } },
                },
                orderBy: { createdAt: 'asc' },
              },
            },
            orderBy: { createdAt: 'asc' },
          },
          history: { orderBy: { timestamp: 'asc' } },
        },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.user.findMany({
        select: {
          id: true,
          name: true,
          email: true,
          loginRole: true,
          roleTitle: true,
          roleId: true,
          departmentId: true,
          teamId: true,
          managerId: true,
          teamLeadId: true,
          status: true,
          availability: true,
          avatarColor: true,
          initials: true,
          location: true,
          joinedDate: true,
          bio: true,
          role: {
            select: {
              id: true,
              name: true,
              isAdmin: true,
            },
          },
          department: { select: { id: true, name: true } },
          team: { select: { id: true, name: true } },
          manager: { select: { id: true, name: true } },
          teamLead: { select: { id: true, name: true } },
        },
        orderBy: { name: 'asc' },
      }),
      prisma.department.findMany({ orderBy: { name: 'asc' } }),
      prisma.team.findMany({
        include: { department: { select: { name: true } } },
        orderBy: { name: 'asc' },
      }),
      prisma.role.findMany({
        include: {
          _count: { select: { users: true } },
          rolePermissions: {
            select: { permission: { select: { key: true } } },
          },
        },
        orderBy: [{ isSystem: 'desc' }, { name: 'asc' }],
      }),
      prisma.permission.findMany({
        orderBy: [{ resource: 'asc' }, { key: 'asc' }],
      }),
      prisma.notification.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: 'desc' },
        take: 40,
      }),
      prisma.workspaceNote.findMany({
        where: user.isAdmin
          ? {}
          : {
              OR: [
                { authorId: user.id },
                { mentionedUserId: user.id },
                { taskId: { not: null } },
              ],
            },
        include: {
          author: { select: { loginRole: true } },
        },
        orderBy: { updatedAt: 'desc' },
      }),
      prisma.workspaceSettings.findUnique({ where: { id: 'default' } }),
      user.isAdmin
        ? prisma.auditLog.findMany({ orderBy: { createdAt: 'desc' }, take: 40 })
        : prisma.auditLog.findMany({
            where: { actorId: user.id },
            orderBy: { createdAt: 'desc' },
            take: 15,
          }),
    ]);

    const serializedAllProjects = allProjects.map(serializeProject);
    const projectMap = new Map(serializedAllProjects.map((p) => [p.id, p]));

    const visibleProjects = serializedAllProjects.filter((p) =>
      canAccessProject(user, {
        id: p.id,
        ownerId: p.ownerId,
        departmentId: p.departmentId,
        memberIds: p.memberIds,
      })
    );

    const visibleTasks = allTasks
      .filter((t) => {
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
                memberIds: proj.memberIds,
              }
            : undefined
        );
      })
      .map(serializeTask);

    const visibleTaskIds = new Set(visibleTasks.map((t) => t.id));

    const visibleNotes = notes.filter((n) => {
      if (user.isAdmin) return true;
      if (n.authorId === user.id || n.mentionedUserId === user.id) return true;
      if (n.taskId && visibleTaskIds.has(n.taskId)) return true;
      return false;
    });

    const referencedUserIds = new Set<string>();
    for (const p of visibleProjects) {
      referencedUserIds.add(p.ownerId);
      for (const mId of p.memberIds) referencedUserIds.add(mId);
    }
    for (const t of visibleTasks) {
      referencedUserIds.add(t.assigneeId);
      referencedUserIds.add(t.assignedById);
      for (const c of t.comments) {
        referencedUserIds.add(c.authorId);
        for (const r of c.replies ?? []) {
          referencedUserIds.add(r.authorId);
        }
      }
    }
    for (const n of visibleNotes) {
      referencedUserIds.add(n.authorId);
      if (n.mentionedUserId) referencedUserIds.add(n.mentionedUserId);
    }

    const canViewAllUsers =
      user.isAdmin ||
      hasPermission(user, 'users.view') ||
      hasPermission(user, 'analytics.team_view');

    const rolePermsByRoleId = new Map<string, PermissionKey[]>(
      roles.map((r) => [
        r.id,
        r.rolePermissions.map((rp) => rp.permission.key as PermissionKey),
      ])
    );

    const visibleUsers = (canViewAllUsers
      ? allUsers
      : allUsers.filter(
          (u) =>
            u.id === user.id ||
            u.departmentId === user.departmentId ||
            referencedUserIds.has(u.id)
        )
    ).map((u) => {
      const serialized = serializeUser(u);
      serialized.permissions = rolePermsByRoleId.get(u.roleId) ?? [];
      return serialized;
    });

    const serializedSettings: WorkspaceSettings = {
      workspaceName: settingsRow?.workspaceName ?? 'ArthoVista Workspace',
      workspaceSlug: settingsRow?.workspaceSlug ?? 'arthovista-hq',
      workspacePlan: settingsRow?.workspacePlan ?? 'Enterprise',
      timezone: settingsRow?.timezone ?? 'Asia/Kolkata (IST, UTC+05:30)',
      dateFormat: settingsRow?.dateFormat ?? 'MMM D, YYYY',
      workingDays: settingsRow?.workingDays ?? 'Mon – Fri (09:30 – 18:30)',
      defaultTaskView:
        settingsRow?.defaultTaskView === 'kanban' ? 'kanban' : 'list',
      density: settingsRow?.density === 'compact' ? 'compact' : 'comfortable',
      emailNotifications: settingsRow?.emailNotifications ?? true,
      deadlineReminders: settingsRow?.deadlineReminders ?? true,
      commentMentions: settingsRow?.commentMentions ?? true,
    };

    const auditLogs: AuditLogEntry[] = recentAuditLogs.map((log) => {
      let metadata: Record<string, unknown> = {};
      if (log.metadata && log.metadata !== '{}') {
        try {
          metadata = JSON.parse(log.metadata) as Record<string, unknown>;
        } catch {
          metadata = {};
        }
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
    });

    const activities: ActivityLogItem[] = auditLogs.map((log) => ({
      id: log.id,
      type: log.action,
      actorId: log.actorId ?? user.id,
      actorName: log.actorName,
      actorRole: log.actorRole,
      targetId: log.targetId,
      targetType: log.targetType.toLowerCase(),
      targetLabel: log.targetLabel,
      message: `${log.actorName} performed ${log.action.toLowerCase().replace(/_/g, ' ')} on ${log.targetLabel}`,
      detail: log.targetType,
      metadata: log.metadata,
      timestamp: log.createdAt,
    }));

    return {
      ok: true,
      data: {
        currentUser: serializeAuthUser(user),
        workspace: {
          id: serializedSettings.workspaceSlug,
          name: serializedSettings.workspaceName,
          plan: serializedSettings.workspacePlan,
          memberCount: allUsers.length,
        },
        settings: serializedSettings,
        projects: visibleProjects,
        tasks: visibleTasks,
        teamMembers: visibleUsers,
        departments: departments.map((d) => ({
          id: d.id,
          name: d.name,
          description: d.description,
        })),
        teams: teams.map((t) => ({
          id: t.id,
          name: t.name,
          departmentId: t.departmentId,
          departmentName: t.department.name,
          leadId: t.leadId,
        })),
        roles: roles.map((r) => ({
          id: r.id,
          name: r.name,
          description: r.description,
          isSystem: r.isSystem,
          isAdmin: r.isAdmin,
          userCount: r._count.users,
          permissions: r.rolePermissions.map(
            (rp) => rp.permission.key as PermissionKey
          ),
          createdAt: r.createdAt.toISOString(),
        })),
        permissionsCatalog: permissions.map((p) => ({
          id: p.id,
          key: p.key as PermissionKey,
          resource: p.resource as 'users' | 'projects' | 'tasks' | 'analytics' | 'settings',
          action: p.action,
          label: p.label,
          description: p.description,
          isAdminOnly: p.isAdminOnly,
        })),
        notes: visibleNotes.map((n) => ({
          id: n.id,
          title: n.title,
          content: n.content,
          projectId: n.projectId ?? undefined,
          taskId: n.taskId ?? undefined,
          mentionedUserId: n.mentionedUserId ?? undefined,
          authorId: n.authorId,
          authorRole: n.author.loginRole,
          pinned: n.pinned,
          updatedAt: n.updatedAt,
        })),
        notifications: notifications.map((n) => ({
          id: n.id,
          title: n.title,
          message: n.message,
          timestamp: n.timestamp,
          read: n.read,
          link: n.link,
          targetId: n.targetId ?? undefined,
          targetType: n.targetType ?? undefined,
        })),
        activities,
        auditLogs,
      },
    };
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
