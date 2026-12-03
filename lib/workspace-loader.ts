import { prisma } from '@/lib/prisma';
import {
  buildProjectScopeWhere,
  buildTaskScopeWhere,
  canAccessProject,
  canAccessTask,
  hasPermission,
  type AuthUser,
} from '@/lib/rbac';
import {
  serializeAuthUser,
  serializeProject,
  serializeTask,
  serializeUser,
} from '@/lib/serializers';
import type {
  ActivityLogItem,
  AuditLogEntry,
  PermissionKey,
  WorkspaceBundle,
  WorkspaceSettings,
} from '@/types';

export async function loadWorkspaceBundleForUser(
  user: AuthUser
): Promise<WorkspaceBundle> {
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
    recentActivityLogs,
  ] = await Promise.all([
    prisma.project.findMany({
      where: buildProjectScopeWhere(user),
      include: {
        department: true,
        members: { select: { userId: true, projectRole: true } },
      },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.task.findMany({
      where: buildTaskScopeWhere(user),
      include: {
        attachments: true,
        comments: {
          include: {
            author: {
              select: {
                name: true,
                loginRole: true,
                role: { select: { name: true } },
              },
            },
            replies: {
              include: {
                author: {
                  select: {
                    name: true,
                    loginRole: true,
                    role: { select: { name: true } },
                  },
                },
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
    prisma.department.findMany({
      select: { id: true, name: true, description: true, createdAt: true },
      orderBy: { name: 'asc' },
    }),
    prisma.team.findMany({
      select: {
        id: true,
        name: true,
        departmentId: true,
        leadId: true,
        department: { select: { name: true } },
      },
      orderBy: { name: 'asc' },
    }),
    prisma.role.findMany({
      select: {
        id: true,
        name: true,
        description: true,
        isSystem: true,
        isAdmin: true,
        createdAt: true,
        _count: { select: { users: true } },
        rolePermissions: {
          select: { permission: { select: { key: true } } },
        },
      },
      orderBy: [{ isSystem: 'desc' }, { name: 'asc' }],
    }),
    prisma.permission.findMany({
      select: {
        id: true,
        key: true,
        label: true,
        description: true,
        resource: true,
        action: true,
        isAdminOnly: true,
      },
      orderBy: [{ resource: 'asc' }, { key: 'asc' }],
    }),
    prisma.notification.findMany({
      where: { userId: user.id },
      select: {
        id: true,
        userId: true,
        title: true,
        message: true,
        timestamp: true,
        read: true,
        link: true,
        targetId: true,
        targetType: true,
      },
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
      take: 150,
    }),
    prisma.workspaceSettings.findUnique({ where: { id: 'default' } }),
    user.isAdmin
      ? prisma.auditLog.findMany({ orderBy: { createdAt: 'desc' }, take: 40 })
      : prisma.auditLog.findMany({
          where: { actorId: user.id },
          orderBy: { createdAt: 'desc' },
          take: 15,
        }),
    prisma.auditLog.findMany({
      where: {
        targetType: { not: 'AUTH' },
        action: { notIn: ['AUTH_LOGIN', 'AUTH_LOGOUT'] },
        ...(user.isAdmin ? {} : { actorId: user.id }),
      },
      orderBy: { createdAt: 'desc' },
      take: user.isAdmin ? 25 : 15,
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

  const mapAuditLog = (log: (typeof recentAuditLogs)[number]): AuditLogEntry => {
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
  };

  const auditLogs: AuditLogEntry[] = recentAuditLogs.map(mapAuditLog);

  const activities: ActivityLogItem[] = recentActivityLogs
    .map(mapAuditLog)
    .map((log) => ({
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
      resource: p.resource as
        | 'users'
        | 'projects'
        | 'tasks'
        | 'analytics'
        | 'settings',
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
  };
}

