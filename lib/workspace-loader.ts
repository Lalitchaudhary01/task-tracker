import { cache } from 'react';
import { measurePerf, recordPerfMetric } from '@/lib/perf';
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
  serializeSlimTask,
  serializeUser,
} from '@/lib/serializers';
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

interface ConsolidatedWorkspaceMetaRow {
  departments: DepartmentItem[];
  teams: TeamItem[];
  roles: Array<Omit<RoleDefinition, 'createdAt'> & { createdAt?: string | Date }>;
  permissionsCatalog: PermissionDefinition[];
  settingsRow: {
    workspaceName: string;
    workspaceSlug: string;
    workspacePlan: string;
    timezone: string;
    dateFormat: string;
    workingDays: string;
    defaultTaskView: string;
    density: string;
    emailNotifications: boolean;
    deadlineReminders: boolean;
    commentMentions: boolean;
  } | null;
  financeActive: boolean;
}

const loadWorkspaceCatalogAndMeta = cache(
  async (
    workspaceId: string,
    userId: string,
    isAdmin: boolean
  ): Promise<{
    departments: DepartmentItem[];
    teams: TeamItem[];
    roles: RoleDefinition[];
    permissionsCatalog: PermissionDefinition[];
    settings: WorkspaceSettings;
    hasFinanceAccess: boolean;
  }> => {
    const [row] = await prisma.$queryRaw<ConsolidatedWorkspaceMetaRow[]>`
      SELECT
        COALESCE((
          SELECT json_agg(row_to_json(d_row))
          FROM (
            SELECT
              d."id",
              d."workspaceId",
              d."name",
              d."description",
              d."isActive",
              d."headId",
              h."name" AS "headName"
            FROM "Department" d
            LEFT JOIN "User" h ON h."id" = d."headId"
            WHERE d."workspaceId" = ${workspaceId}
            ORDER BY d."name" ASC
          ) d_row
        ), '[]'::json) AS "departments",
        COALESCE((
          SELECT json_agg(row_to_json(t_row))
          FROM (
            SELECT
              t."id",
              t."workspaceId",
              t."name",
              t."description",
              t."isActive",
              t."departmentId",
              d."name" AS "departmentName",
              t."leadId",
              l."name" AS "leadName"
            FROM "Team" t
            JOIN "Department" d ON d."id" = t."departmentId"
            LEFT JOIN "User" l ON l."id" = t."leadId"
            WHERE t."workspaceId" = ${workspaceId}
            ORDER BY t."name" ASC
          ) t_row
        ), '[]'::json) AS "teams",
        COALESCE((
          SELECT json_agg(row_to_json(r_row))
          FROM (
            SELECT
              r."id",
              r."name",
              r."description",
              r."isSystem",
              r."isAdmin",
              r."createdAt",
              (SELECT COUNT(*)::int FROM "User" u WHERE u."roleId" = r."id") AS "userCount",
              COALESCE((
                SELECT array_agg(p."key")
                FROM "RolePermission" rp
                JOIN "Permission" p ON p."id" = rp."permissionId"
                WHERE rp."roleId" = r."id"
              ), ARRAY[]::text[]) AS "permissions"
            FROM "Role" r
            ORDER BY r."isSystem" DESC, r."name" ASC
          ) r_row
        ), '[]'::json) AS "roles",
        COALESCE((
          SELECT json_agg(row_to_json(p_row))
          FROM (
            SELECT
              p."id",
              p."key",
              p."label",
              p."description",
              p."resource",
              p."action",
              p."isAdminOnly"
            FROM "Permission" p
            ORDER BY p."resource" ASC, p."key" ASC
          ) p_row
        ), '[]'::json) AS "permissionsCatalog",
        (
          SELECT row_to_json(s_row)
          FROM (
            SELECT
              ws."workspaceName",
              ws."workspaceSlug",
              ws."workspacePlan",
              ws."timezone",
              ws."dateFormat",
              ws."workingDays",
              ws."defaultTaskView",
              ws."density",
              ws."emailNotifications",
              ws."deadlineReminders",
              ws."commentMentions"
            FROM "WorkspaceSettings" ws
            WHERE ws."id" IN (${workspaceId}, 'default')
            ORDER BY (ws."id" = ${workspaceId}) DESC
            LIMIT 1
          ) s_row
        ) AS "settingsRow",
        CASE
          WHEN ${isAdmin} THEN true
          ELSE EXISTS(
            SELECT 1 FROM "FinanceModuleAccess" fma
            WHERE fma."workspaceId" = ${workspaceId}
              AND fma."userId" = ${userId}
              AND fma."isActive" = true
          )
        END AS "financeActive"
    `;

    const s = row?.settingsRow;
    const settings: WorkspaceSettings = {
      workspaceName: s?.workspaceName ?? DEFAULT_SETTINGS_DTO.workspaceName,
      workspaceSlug: s?.workspaceSlug ?? DEFAULT_SETTINGS_DTO.workspaceSlug,
      workspacePlan: s?.workspacePlan ?? DEFAULT_SETTINGS_DTO.workspacePlan,
      timezone: s?.timezone ?? DEFAULT_SETTINGS_DTO.timezone,
      dateFormat: s?.dateFormat ?? DEFAULT_SETTINGS_DTO.dateFormat,
      workingDays: s?.workingDays ?? DEFAULT_SETTINGS_DTO.workingDays,
      defaultTaskView: s?.defaultTaskView === 'kanban' ? 'kanban' : 'list',
      density: s?.density === 'compact' ? 'compact' : 'comfortable',
      emailNotifications: s?.emailNotifications ?? true,
      deadlineReminders: s?.deadlineReminders ?? true,
      commentMentions: s?.commentMentions ?? true,
    };

    const roles: RoleDefinition[] = (row?.roles ?? []).map((r) => ({
      id: r.id,
      name: r.name,
      description: r.description,
      isSystem: r.isSystem,
      isAdmin: r.isAdmin,
      userCount: Number(r.userCount ?? 0),
      permissions: (r.permissions ?? []) as PermissionKey[],
      createdAt:
        r.createdAt instanceof Date
          ? r.createdAt.toISOString()
          : typeof r.createdAt === 'string'
            ? r.createdAt
            : new Date().toISOString(),
    }));

    return {
      departments: row?.departments ?? [],
      teams: row?.teams ?? [],
      roles,
      permissionsCatalog: row?.permissionsCatalog ?? [],
      settings,
      hasFinanceAccess: Boolean(row?.financeActive),
    };
  }
);

export async function loadWorkspaceBundleForUser(
  user: AuthUser
): Promise<WorkspaceBundle> {
  const start = performance.now();
  let queryDurationMs = 0;
  let serializationDurationMs = 0;
  try {
    const qStart = performance.now();
    // Batch 1 (4 lightweight queries: metadata CTE + projects + slim tasks + workspace users)
    const [meta, allProjects, allTasks, allUsers] = await Promise.all([
      loadWorkspaceCatalogAndMeta(user.workspaceId, user.id, user.isAdmin),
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
        select: {
          id: true,
          code: true,
          title: true,
          description: true,
          projectId: true,
          assignedById: true,
          assigneeId: true,
          priority: true,
          status: true,
          startDate: true,
          dueDate: true,
          plannedDate: true,
          taskSource: true,
          completedAt: true,
          carriedForwardFromId: true,
          estimatedMinutes: true,
          plannerNotes: true,
          createdAt: true,
          _count: {
            select: {
              attachments: true,
              comments: true,
              history: true,
            },
          },
        },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.user.findMany({
        where: { workspaceId: user.workspaceId },
        select: WORKSPACE_USER_SELECT,
        orderBy: { name: 'asc' },
      }),
    ]);

    // Batch 2 (3 secondary feed queries: notifications, notes, activity logs)
    const [notifications, notes, recentActivityLogs] = await Promise.all([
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
    ]);
    queryDurationMs = performance.now() - qStart;

    const serStart = performance.now();
    const {
      departments,
      teams,
      roles,
      permissionsCatalog,
      settings: serializedSettings,
      hasFinanceAccess,
    } = meta;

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
      .map(serializeSlimTask);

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
      log: (typeof recentActivityLogs)[number]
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

    const auditLogs: AuditLogEntry[] = [];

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

    serializationDurationMs = performance.now() - serStart;

    recordPerfMetric('workspace:loadBundle', performance.now() - start, {
      category: 'dashboard',
      ok: true,
      breakdown: {
        queryCount: 7,
        queryDurationMs,
        serializationDurationMs,
      },
    });

    return {
      currentUser: serializeAuthUser(user),
      hasFinanceAccess,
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
  } catch (err) {
    recordPerfMetric('workspace:loadBundle', performance.now() - start, {
      category: 'dashboard',
      ok: false,
      breakdown: {
        queryCount: 7,
        queryDurationMs,
        serializationDurationMs,
      },
    });
    throw err;
  }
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
