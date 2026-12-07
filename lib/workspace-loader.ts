import { cache } from 'react';
import { measurePerf } from '@/lib/perf';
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
import { TASK_ATTACHMENT_METADATA_SELECT } from '@/features/tasks/lib/attachments';
import { buildAuditLogWorkspaceWhere } from '@/features/audit/repositories/audit.repository';
import type {
  ActivityLogItem,
  AuditLogEntry,
  DepartmentItem,
  PermissionDefinition,
  PermissionKey,
  RoleDefinition,
  TeamItem,
  WorkspaceBundle,
  WorkspaceSettings,
} from '@/types';

const DEFAULT_SETTINGS_DTO: WorkspaceSettings = {
  workspaceName: 'ArthoVista Workspace',
  workspaceSlug: 'arthovista-hq',
  workspacePlan: 'Enterprise',
  timezone: 'Asia/Kolkata (IST, UTC+05:30)',
  dateFormat: 'MMM D, YYYY',
  workingDays: 'Mon – Fri (09:30 – 18:30)',
  defaultTaskView: 'list',
  density: 'comfortable',
  emailNotifications: true,
  deadlineReminders: true,
  commentMentions: true,
};

export const loadWorkspaceSettingsForRequest = cache(
  async (workspaceId: string): Promise<WorkspaceSettings> => {
    const settingsRow =
      (await prisma.workspaceSettings.findUnique({
        where: { id: workspaceId },
      })) ??
      (workspaceId !== 'default'
        ? await prisma.workspaceSettings.findUnique({ where: { id: 'default' } })
        : null);

    return {
      workspaceName:
        settingsRow?.workspaceName ?? DEFAULT_SETTINGS_DTO.workspaceName,
      workspaceSlug:
        settingsRow?.workspaceSlug ?? DEFAULT_SETTINGS_DTO.workspaceSlug,
      workspacePlan:
        settingsRow?.workspacePlan ?? DEFAULT_SETTINGS_DTO.workspacePlan,
      timezone: settingsRow?.timezone ?? DEFAULT_SETTINGS_DTO.timezone,
      dateFormat: settingsRow?.dateFormat ?? DEFAULT_SETTINGS_DTO.dateFormat,
      workingDays: settingsRow?.workingDays ?? DEFAULT_SETTINGS_DTO.workingDays,
      defaultTaskView:
        settingsRow?.defaultTaskView === 'kanban' ? 'kanban' : 'list',
      density: settingsRow?.density === 'compact' ? 'compact' : 'comfortable',
      emailNotifications: settingsRow?.emailNotifications ?? true,
      deadlineReminders: settingsRow?.deadlineReminders ?? true,
      commentMentions: settingsRow?.commentMentions ?? true,
    };
  }
);

export const loadDepartmentsForRequest = cache(
  async (workspaceId: string): Promise<DepartmentItem[]> => {
    const rows = await prisma.department.findMany({
      where: { workspaceId },
      select: {
        id: true,
        workspaceId: true,
        name: true,
        description: true,
        isActive: true,
        headId: true,
        head: { select: { name: true } },
      },
      orderBy: { name: 'asc' },
    });
    return rows.map((d) => ({
      id: d.id,
      workspaceId: d.workspaceId,
      name: d.name,
      description: d.description,
      isActive: d.isActive,
      headId: d.headId,
      headName: d.head?.name ?? null,
    }));
  }
);

export const loadTeamsForRequest = cache(
  async (workspaceId: string): Promise<TeamItem[]> => {
    const rows = await prisma.team.findMany({
      where: { workspaceId },
      select: {
        id: true,
        workspaceId: true,
        name: true,
        description: true,
        isActive: true,
        departmentId: true,
        leadId: true,
        department: { select: { name: true } },
        lead: { select: { name: true } },
      },
      orderBy: { name: 'asc' },
    });
    return rows.map((t) => ({
      id: t.id,
      workspaceId: t.workspaceId,
      name: t.name,
      description: t.description,
      isActive: t.isActive,
      departmentId: t.departmentId,
      departmentName: t.department.name,
      leadId: t.leadId,
      leadName: t.lead?.name ?? null,
    }));
  }
);

export const loadRolesForRequest = cache(
  async (): Promise<RoleDefinition[]> => {
    const rows = await prisma.role.findMany({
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
    });
    return rows.map((r) => ({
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
    }));
  }
);

export const loadPermissionsForRequest = cache(
  async (): Promise<PermissionDefinition[]> => {
    const rows = await prisma.permission.findMany({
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
    });
    return rows.map((p) => ({
      id: p.id,
      key: p.key as PermissionKey,
      resource: p.resource as PermissionDefinition['resource'],
      action: p.action,
      label: p.label,
      description: p.description,
      isAdminOnly: p.isAdminOnly,
    }));
  }
);

const WORKSPACE_USER_SELECT = {
  id: true,
  workspaceId: true,
  name: true,
  email: true,
  loginRole: true,
  roleTitle: true,
  roleId: true,
  departmentId: true,
  teamId: true,
  managerId: true,
  teamLeadId: true,
  employeeCode: true,
  employmentType: true,
  phone: true,
  onboardingStatus: true,
  offboardedAt: true,
  deletedAt: true,
  tokenVersion: true,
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
} as const;

export async function loadWorkspaceBundleForUser(
  user: AuthUser
): Promise<WorkspaceBundle> {
  return measurePerf(
    'workspace:loadBundle',
    async () => {
      const [
        allProjects,
        allTasks,
        allUsers,
        departments,
        teams,
        roles,
        permissionsCatalog,
        notifications,
        notes,
        serializedSettings,
        recentAuditLogs,
        recentActivityLogs,
        financeAccessRow,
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
            attachments: {
              select: TASK_ATTACHMENT_METADATA_SELECT,
            },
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
          where: { workspaceId: user.workspaceId },
          select: WORKSPACE_USER_SELECT,
          orderBy: { name: 'asc' },
        }),
        loadDepartmentsForRequest(user.workspaceId),
        loadTeamsForRequest(user.workspaceId),
        loadRolesForRequest(),
        loadPermissionsForRequest(),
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
        loadWorkspaceSettingsForRequest(user.workspaceId),
        user.isAdmin
          ? prisma.auditLog.findMany({
              where: buildAuditLogWorkspaceWhere(user.workspaceId),
              select: {
                id: true,
                actorId: true,
                actorName: true,
                actorEmail: true,
                actorRole: true,
                action: true,
                targetType: true,
                targetId: true,
                targetLabel: true,
                metadata: true,
                createdAt: true,
              },
              orderBy: { createdAt: 'desc' },
              take: 40,
            })
          : prisma.auditLog.findMany({
              where: {
                actorId: user.id,
                ...buildAuditLogWorkspaceWhere(user.workspaceId),
              },
              select: {
                id: true,
                actorId: true,
                actorName: true,
                actorEmail: true,
                actorRole: true,
                action: true,
                targetType: true,
                targetId: true,
                targetLabel: true,
                metadata: true,
                createdAt: true,
              },
              orderBy: { createdAt: 'desc' },
              take: 15,
            }),
        prisma.auditLog.findMany({
          where: {
            targetType: { not: 'AUTH' },
            action: { notIn: ['AUTH_LOGIN', 'AUTH_LOGOUT'] },
            ...buildAuditLogWorkspaceWhere(user.workspaceId),
            ...(user.isAdmin ? {} : { actorId: user.id }),
          },
          select: {
            id: true,
            actorId: true,
            actorName: true,
            actorEmail: true,
            actorRole: true,
            action: true,
            targetType: true,
            targetId: true,
            targetLabel: true,
            metadata: true,
            createdAt: true,
          },
          orderBy: { createdAt: 'desc' },
          take: user.isAdmin ? 25 : 15,
        }),
        user.isAdmin
          ? Promise.resolve(null)
          : prisma.financeModuleAccess.findUnique({
              where: {
                workspaceId_userId: {
                  workspaceId: user.workspaceId,
                  userId: user.id,
                },
              },
              select: { isActive: true },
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
        roles.map((r) => [r.id, r.permissions])
      );

      const activeDirectoryUsers = allUsers.filter(
        (u) => u.deletedAt === null || referencedUserIds.has(u.id)
      );

      const visibleUsers = (canViewAllUsers
        ? activeDirectoryUsers
        : activeDirectoryUsers.filter(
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

      const mapAuditLog = (
        log: (typeof recentAuditLogs)[number]
      ): AuditLogEntry => {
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
        hasFinanceAccess: user.isAdmin
          ? true
          : Boolean(financeAccessRow?.isActive),
        workspace: {
          id: serializedSettings.workspaceSlug,
          name: serializedSettings.workspaceName,
          plan: serializedSettings.workspacePlan,
          memberCount: allUsers.filter((u) => u.deletedAt === null).length,
        },
        settings: serializedSettings,
        projects: visibleProjects,
        tasks: visibleTasks,
        teamMembers: visibleUsers,
        departments,
        teams,
        roles,
        permissionsCatalog,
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
    },
    'dashboard'
  );
}

/**
 * Lightweight SSR reference bundle for HR & Admin access routes:
 * omits heavy task comments/attachments/history, notes, and audit logs.
 */
export async function loadHrWorkspaceReferenceBundle(
  user: AuthUser
): Promise<WorkspaceBundle> {
  return measurePerf(
    'workspace:loadHrReferenceBundle',
    async () => {
      const [
        allUsers,
        departments,
        teams,
        roles,
        permissionsCatalog,
        serializedSettings,
      ] = await Promise.all([
        prisma.user.findMany({
          where: { workspaceId: user.workspaceId, deletedAt: null },
          select: WORKSPACE_USER_SELECT,
          orderBy: { name: 'asc' },
        }),
        loadDepartmentsForRequest(user.workspaceId),
        loadTeamsForRequest(user.workspaceId),
        loadRolesForRequest(),
        loadPermissionsForRequest(),
        loadWorkspaceSettingsForRequest(user.workspaceId),
      ]);

      const rolePermsByRoleId = new Map<string, PermissionKey[]>(
        roles.map((r) => [r.id, r.permissions])
      );
      const visibleUsers = allUsers.map((u) => {
        const serialized = serializeUser(u);
        serialized.permissions = rolePermsByRoleId.get(u.roleId) ?? [];
        return serialized;
      });

      return {
        currentUser: serializeAuthUser(user),
        hasFinanceAccess: user.isAdmin,
        workspace: {
          id: serializedSettings.workspaceSlug,
          name: serializedSettings.workspaceName,
          plan: serializedSettings.workspacePlan,
          memberCount: allUsers.length,
        },
        settings: serializedSettings,
        projects: [],
        tasks: [],
        teamMembers: visibleUsers,
        departments,
        teams,
        roles,
        permissionsCatalog,
        notes: [],
        notifications: [],
        activities: [],
        auditLogs: [],
      };
    },
    'dashboard'
  );
}
