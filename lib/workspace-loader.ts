import { cache } from 'react';
import { recordPerfMetric } from '@/lib/perf';
import { prisma } from '@/lib/prisma';
import {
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
  type DbProjectWithMembers,
  type DbSlimTaskRow,
  type DbUserWithRelations,
} from '@/lib/serializers';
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

function hydrateCatalogAndMeta(row: ConsolidatedWorkspaceMetaRow | undefined): {
  departments: DepartmentItem[];
  teams: TeamItem[];
  roles: RoleDefinition[];
  permissionsCatalog: PermissionDefinition[];
  settings: WorkspaceSettings;
  hasFinanceAccess: boolean;
} {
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

    return hydrateCatalogAndMeta(row);
  }
);

interface ConsolidatedUserFeedsRow {
  notifications: Array<{
    id: string;
    workspaceId: string;
    userId: string;
    actorId: string | null;
    category: string;
    eventType: string;
    severity: string;
    title: string;
    message: string;
    timestamp: string;
    read: boolean;
    readAt: string | Date | null;
    archivedAt: string | Date | null;
    link: string;
    targetId: string | null;
    targetType: string | null;
  }>;
  notificationUnreadCount: number;
  notes: Array<{
    id: string;
    title: string;
    content: string;
    projectId: string | null;
    taskId: string | null;
    mentionedUserId: string | null;
    authorId: string;
    authorLoginRole: string;
    pinned: boolean;
    updatedAt: string;
  }>;
  recentActivityLogs: Array<{
    id: string;
    actorId: string | null;
    actorName: string;
    actorEmail: string;
    actorRole: string;
    action: string;
    targetType: string;
    targetId: string;
    targetLabel: string;
    metadata: string;
    createdAt: string | Date;
  }>;
}

export const loadWorkspaceUserFeeds = cache(
  async (
    workspaceId: string,
    userId: string,
    isAdmin: boolean
  ): Promise<ConsolidatedUserFeedsRow> => {
    const isDefaultWs = workspaceId === 'default';
    const activityLimit = isAdmin ? 25 : 15;
    const [row] = await prisma.$queryRaw<ConsolidatedUserFeedsRow[]>`
      SELECT
        COALESCE((
          SELECT json_agg(row_to_json(n_row))
          FROM (
            SELECT
              n."id",
              n."workspaceId",
              n."userId",
              n."actorId",
              n."category",
              n."eventType",
              n."severity",
              n."title",
              n."message",
              n."timestamp",
              n."read",
              n."readAt",
              n."archivedAt",
              n."link",
              n."targetId",
              n."targetType"
            FROM "Notification" n
            WHERE n."userId" = ${userId}
              AND n."workspaceId" = ${workspaceId}
              AND n."archivedAt" IS NULL
            ORDER BY n."createdAt" DESC, n."id" DESC
            LIMIT 40
          ) n_row
        ), '[]'::json) AS "notifications",
        COALESCE((
          SELECT COUNT(*)::int
          FROM "Notification" nu
          WHERE nu."userId" = ${userId}
            AND nu."workspaceId" = ${workspaceId}
            AND nu."read" = false
            AND nu."archivedAt" IS NULL
        ), 0) AS "notificationUnreadCount",
        COALESCE((
          SELECT json_agg(row_to_json(wn_row))
          FROM (
            SELECT
              wn."id",
              wn."title",
              wn."content",
              wn."projectId",
              wn."taskId",
              wn."mentionedUserId",
              wn."authorId",
              u."loginRole" AS "authorLoginRole",
              wn."pinned",
              wn."updatedAt"
            FROM "WorkspaceNote" wn
            JOIN "User" u ON u."id" = wn."authorId"
            WHERE (
              ${isAdmin}
              OR wn."authorId" = ${userId}
              OR wn."mentionedUserId" = ${userId}
              OR wn."taskId" IS NOT NULL
            )
            ORDER BY wn."updatedAt" DESC
            LIMIT 150
          ) wn_row
        ), '[]'::json) AS "notes",
        COALESCE((
          SELECT json_agg(row_to_json(al_row))
          FROM (
            SELECT
              al."id",
              al."actorId",
              al."actorName",
              al."actorEmail",
              al."actorRole",
              al."action",
              al."targetType",
              al."targetId",
              al."targetLabel",
              al."metadata",
              al."createdAt"
            FROM "AuditLog" al
            LEFT JOIN "User" au ON au."id" = al."actorId"
            WHERE al."targetType" <> 'AUTH'
              AND al."action" NOT IN ('AUTH_LOGIN', 'AUTH_LOGOUT')
              AND (
                au."workspaceId" = ${workspaceId}
                OR (${isDefaultWs} AND al."actorId" IS NULL)
              )
              AND (${isAdmin} OR al."actorId" = ${userId})
            ORDER BY al."createdAt" DESC
            LIMIT ${activityLimit}
          ) al_row
        ), '[]'::json) AS "recentActivityLogs"
    `;
    return {
      notifications: row?.notifications ?? [],
      notificationUnreadCount: Number(row?.notificationUnreadCount ?? 0),
      notes: row?.notes ?? [],
      recentActivityLogs: row?.recentActivityLogs ?? [],
    };
  }
);

interface RawWorkspaceUserRow {
  id: string;
  workspaceId: string;
  name: string;
  email: string;
  loginRole: string | null;
  roleTitle: string;
  roleId: string;
  role: { id: string; name: string; isAdmin: boolean };
  departmentId: string;
  department: { id: string; name: string };
  teamId: string | null;
  team: { id: string; name: string } | null;
  managerId: string | null;
  manager: { id: string; name: string } | null;
  teamLeadId: string | null;
  teamLead: { id: string; name: string } | null;
  employeeCode: string | null;
  employmentType: string | null;
  phone: string | null;
  onboardingStatus: string | null;
  offboardedAt: string | Date | null;
  deletedAt: string | Date | null;
  tokenVersion: number;
  status: string;
  availability: string;
  avatarColor: string;
  initials: string;
  location: string;
  joinedDate: string;
  bio: string;
}

interface RawWorkspaceSlimTaskRow extends Omit<DbSlimTaskRow, 'completedAt'> {
  completedAt: string | Date | null;
}

interface ConsolidatedWorkspaceEntitiesRow {
  projects: DbProjectWithMembers[];
  tasks: RawWorkspaceSlimTaskRow[];
  users: RawWorkspaceUserRow[];
}

function hydrateRawUsers(rows: RawWorkspaceUserRow[]): DbUserWithRelations[] {
  return rows.map((u) => ({
    ...u,
    offboardedAt:
      u.offboardedAt instanceof Date
        ? u.offboardedAt
        : u.offboardedAt
          ? new Date(u.offboardedAt)
          : null,
    deletedAt:
      u.deletedAt instanceof Date
        ? u.deletedAt
        : u.deletedAt
          ? new Date(u.deletedAt)
          : null,
  }));
}

export async function loadWorkspaceCoreEntities(user: AuthUser): Promise<{
  projects: DbProjectWithMembers[];
  tasks: DbSlimTaskRow[];
  users: DbUserWithRelations[];
}> {
  const isAdmin = user.isAdmin || user.roleName === 'ADMIN';
  const canViewTasks = isAdmin || hasPermission(user, 'tasks.view');
  const isViewer = user.roleName === 'VIEWER';
  const isManager = user.roleName === 'MANAGER';
  const isEmployee = user.roleName === 'EMPLOYEE';
  const isTeamLead = user.roleName === 'TEAM_LEAD';
  const assignedProjArr = Array.from(user.assignedTaskProjectIds);
  const leadReportsArr = Array.from(user.directLeadReportIds);
  const mgrReportsArr = Array.from(user.directManagerReportIds);

  const [row] = await prisma.$queryRaw<ConsolidatedWorkspaceEntitiesRow[]>`
    SELECT
      COALESCE((
        SELECT json_agg(row_to_json(p_row))
        FROM (
          SELECT
            pr."id",
            pr."code",
            pr."name",
            pr."description",
            pr."ownerId",
            pr."departmentId",
            json_build_object('name', d."name") AS "department",
            pr."status",
            pr."startDate",
            pr."deadline",
            COALESCE((
              SELECT json_agg(json_build_object('userId', pm."userId", 'projectRole', pm."projectRole"))
              FROM "ProjectMember" pm
              WHERE pm."projectId" = pr."id"
            ), '[]'::json) AS "members"
          FROM "Project" pr
          JOIN "Department" d ON d."id" = pr."departmentId"
          WHERE d."workspaceId" = ${user.workspaceId}
            AND (
              ${isAdmin}
              OR pr."ownerId" = ${user.id}
              OR EXISTS(SELECT 1 FROM "ProjectMember" pm WHERE pm."projectId" = pr."id" AND pm."userId" = ${user.id})
              OR (${isManager} AND pr."departmentId" = ${user.departmentId})
              OR (${isEmployee && assignedProjArr.length > 0} AND pr."id" = ANY(${assignedProjArr}::text[]))
            )
          ORDER BY pr."createdAt" DESC
        ) p_row
      ), '[]'::json) AS "projects",
      COALESCE((
        SELECT json_agg(row_to_json(t_row))
        FROM (
          SELECT
            t."id",
            t."code",
            t."title",
            t."description",
            t."projectId",
            t."assignedById",
            t."assigneeId",
            t."priority",
            t."status",
            t."startDate",
            t."dueDate",
            t."plannedDate",
            t."taskSource",
            t."completedAt",
            t."carriedForwardFromId",
            t."estimatedMinutes",
            t."plannerNotes",
            t."createdAt",
            json_build_object(
              'attachments', (SELECT COUNT(*)::int FROM "TaskAttachment" ta WHERE ta."taskId" = t."id"),
              'comments', (SELECT COUNT(*)::int FROM "TaskComment" tc WHERE tc."taskId" = t."id"),
              'history', (SELECT COUNT(*)::int FROM "TaskHistory" th WHERE th."taskId" = t."id")
            ) AS "_count"
          FROM "Task" t
          JOIN "Project" pr ON pr."id" = t."projectId"
          WHERE ${canViewTasks}
            AND (
              ${isAdmin}
              OR (
                ${isViewer}
                AND EXISTS(SELECT 1 FROM "ProjectMember" pm WHERE pm."projectId" = t."projectId" AND pm."userId" = ${user.id})
              )
              OR (
                ${isEmployee}
                AND (t."assigneeId" = ${user.id} OR t."assignedById" = ${user.id})
              )
              OR (
                NOT ${isViewer}
                AND NOT ${isEmployee}
                AND (
                  t."assigneeId" = ${user.id}
                  OR t."assignedById" = ${user.id}
                  OR pr."ownerId" = ${user.id}
                  OR EXISTS(SELECT 1 FROM "ProjectMember" pm WHERE pm."projectId" = t."projectId" AND pm."userId" = ${user.id})
                  OR (${isTeamLead && leadReportsArr.length > 0} AND t."assigneeId" = ANY(${leadReportsArr}::text[]))
                  OR (${isManager && mgrReportsArr.length > 0} AND t."assigneeId" = ANY(${mgrReportsArr}::text[]))
                  OR (${isManager} AND pr."departmentId" = ${user.departmentId})
                )
              )
            )
          ORDER BY t."createdAt" DESC
        ) t_row
      ), '[]'::json) AS "tasks",
      COALESCE((
        SELECT json_agg(row_to_json(u_row))
        FROM (
          SELECT
            u."id",
            u."workspaceId",
            u."name",
            u."email",
            u."loginRole",
            u."roleTitle",
            u."roleId",
            json_build_object('id', r."id", 'name', r."name", 'isAdmin', r."isAdmin") AS "role",
            u."departmentId",
            json_build_object('id', d."id", 'name', d."name") AS "department",
            u."teamId",
            CASE WHEN tm."id" IS NULL THEN NULL ELSE json_build_object('id', tm."id", 'name', tm."name") END AS "team",
            u."managerId",
            CASE WHEN mgr."id" IS NULL THEN NULL ELSE json_build_object('id', mgr."id", 'name', mgr."name") END AS "manager",
            u."teamLeadId",
            CASE WHEN tl."id" IS NULL THEN NULL ELSE json_build_object('id', tl."id", 'name', tl."name") END AS "teamLead",
            u."employeeCode",
            u."employmentType",
            u."phone",
            u."onboardingStatus",
            u."offboardedAt",
            u."deletedAt",
            u."tokenVersion",
            u."status",
            u."availability",
            u."avatarColor",
            u."initials",
            u."location",
            u."joinedDate",
            u."bio"
          FROM "User" u
          JOIN "Role" r ON r."id" = u."roleId"
          JOIN "Department" d ON d."id" = u."departmentId"
          LEFT JOIN "Team" tm ON tm."id" = u."teamId"
          LEFT JOIN "User" mgr ON mgr."id" = u."managerId"
          LEFT JOIN "User" tl ON tl."id" = u."teamLeadId"
          WHERE u."workspaceId" = ${user.workspaceId}
          ORDER BY u."name" ASC
        ) u_row
      ), '[]'::json) AS "users"
  `;

  return {
    projects: row?.projects ?? [],
    tasks: (row?.tasks ?? []).map((t) => ({
      ...t,
      completedAt:
        t.completedAt instanceof Date
          ? t.completedAt
          : t.completedAt
            ? new Date(t.completedAt)
            : null,
    })),
    users: hydrateRawUsers(row?.users ?? []),
  };
}

async function loadWorkspaceUsersSingleQuery(
  workspaceId: string
): Promise<DbUserWithRelations[]> {
  const [row] = await prisma.$queryRaw<Array<{ users: RawWorkspaceUserRow[] }>>`
    SELECT COALESCE((
      SELECT json_agg(row_to_json(u_row))
      FROM (
        SELECT
          u."id",
          u."workspaceId",
          u."name",
          u."email",
          u."loginRole",
          u."roleTitle",
          u."roleId",
          json_build_object('id', r."id", 'name', r."name", 'isAdmin', r."isAdmin") AS "role",
          u."departmentId",
          json_build_object('id', d."id", 'name', d."name") AS "department",
          u."teamId",
          CASE WHEN tm."id" IS NULL THEN NULL ELSE json_build_object('id', tm."id", 'name', tm."name") END AS "team",
          u."managerId",
          CASE WHEN mgr."id" IS NULL THEN NULL ELSE json_build_object('id', mgr."id", 'name', mgr."name") END AS "manager",
          u."teamLeadId",
          CASE WHEN tl."id" IS NULL THEN NULL ELSE json_build_object('id', tl."id", 'name', tl."name") END AS "teamLead",
          u."employeeCode",
          u."employmentType",
          u."phone",
          u."onboardingStatus",
          u."offboardedAt",
          u."deletedAt",
          u."tokenVersion",
          u."status",
          u."availability",
          u."avatarColor",
          u."initials",
          u."location",
          u."joinedDate",
          u."bio"
        FROM "User" u
        JOIN "Role" r ON r."id" = u."roleId"
        JOIN "Department" d ON d."id" = u."departmentId"
        LEFT JOIN "Team" tm ON tm."id" = u."teamId"
        LEFT JOIN "User" mgr ON mgr."id" = u."managerId"
        LEFT JOIN "User" tl ON tl."id" = u."teamLeadId"
        WHERE u."workspaceId" = ${workspaceId}
          AND u."deletedAt" IS NULL
        ORDER BY u."name" ASC
      ) u_row
    ), '[]'::json) AS "users"
  `;
  return hydrateRawUsers(row?.users ?? []);
}

type ConsolidatedFullWorkspaceRow = ConsolidatedWorkspaceMetaRow &
  ConsolidatedWorkspaceEntitiesRow &
  ConsolidatedUserFeedsRow;

function hydrateRawTasks(tasks: RawWorkspaceSlimTaskRow[]): DbSlimTaskRow[] {
  return tasks.map((t) => ({
    ...t,
    completedAt:
      t.completedAt instanceof Date
        ? t.completedAt
        : t.completedAt
          ? new Date(t.completedAt)
          : null,
  }));
}

async function loadWorkspaceBundleSingleQuery(user: AuthUser): Promise<{
  meta: ReturnType<typeof hydrateCatalogAndMeta>;
  entities: {
    projects: DbProjectWithMembers[];
    tasks: DbSlimTaskRow[];
    users: DbUserWithRelations[];
  };
  feeds: ConsolidatedUserFeedsRow;
}> {
  const workspaceId = user.workspaceId;
  const userId = user.id;
  const isAdmin = user.isAdmin || user.roleName === 'ADMIN';
  const canViewTasks = isAdmin || hasPermission(user, 'tasks.view');
  const isViewer = user.roleName === 'VIEWER';
  const isManager = user.roleName === 'MANAGER';
  const isEmployee = user.roleName === 'EMPLOYEE';
  const isTeamLead = user.roleName === 'TEAM_LEAD';
  const assignedProjArr = Array.from(user.assignedTaskProjectIds);
  const leadReportsArr = Array.from(user.directLeadReportIds);
  const mgrReportsArr = Array.from(user.directManagerReportIds);
  const isDefaultWs = workspaceId === 'default';
  const activityLimit = isAdmin ? 25 : 15;

  const [row] = await prisma.$queryRaw<ConsolidatedFullWorkspaceRow[]>`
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
      END AS "financeActive",
      COALESCE((
        SELECT json_agg(row_to_json(p_row))
        FROM (
          SELECT
            pr."id",
            pr."code",
            pr."name",
            pr."description",
            pr."ownerId",
            pr."departmentId",
            json_build_object('name', d."name") AS "department",
            pr."status",
            pr."startDate",
            pr."deadline",
            COALESCE((
              SELECT json_agg(json_build_object('userId', pm."userId", 'projectRole', pm."projectRole"))
              FROM "ProjectMember" pm
              WHERE pm."projectId" = pr."id"
            ), '[]'::json) AS "members"
          FROM "Project" pr
          JOIN "Department" d ON d."id" = pr."departmentId"
          WHERE d."workspaceId" = ${workspaceId}
            AND (
              ${isAdmin}
              OR pr."ownerId" = ${userId}
              OR EXISTS(SELECT 1 FROM "ProjectMember" pm WHERE pm."projectId" = pr."id" AND pm."userId" = ${userId})
              OR (${isManager} AND pr."departmentId" = ${user.departmentId})
              OR (${isEmployee && assignedProjArr.length > 0} AND pr."id" = ANY(${assignedProjArr}::text[]))
            )
          ORDER BY pr."createdAt" DESC
        ) p_row
      ), '[]'::json) AS "projects",
      COALESCE((
        SELECT json_agg(row_to_json(t_row))
        FROM (
          SELECT
            t."id",
            t."code",
            t."title",
            t."description",
            t."projectId",
            t."assignedById",
            t."assigneeId",
            t."priority",
            t."status",
            t."startDate",
            t."dueDate",
            t."plannedDate",
            t."taskSource",
            t."completedAt",
            t."carriedForwardFromId",
            t."estimatedMinutes",
            t."plannerNotes",
            t."createdAt",
            json_build_object(
              'attachments', (SELECT COUNT(*)::int FROM "TaskAttachment" ta WHERE ta."taskId" = t."id"),
              'comments', (SELECT COUNT(*)::int FROM "TaskComment" tc WHERE tc."taskId" = t."id"),
              'history', (SELECT COUNT(*)::int FROM "TaskHistory" th WHERE th."taskId" = t."id")
            ) AS "_count"
          FROM "Task" t
          JOIN "Project" pr ON pr."id" = t."projectId"
          WHERE ${canViewTasks}
            AND (
              ${isAdmin}
              OR (
                ${isViewer}
                AND EXISTS(SELECT 1 FROM "ProjectMember" pm WHERE pm."projectId" = t."projectId" AND pm."userId" = ${userId})
              )
              OR (
                ${isEmployee}
                AND (t."assigneeId" = ${userId} OR t."assignedById" = ${userId})
              )
              OR (
                NOT ${isViewer}
                AND NOT ${isEmployee}
                AND (
                  t."assigneeId" = ${userId}
                  OR t."assignedById" = ${userId}
                  OR pr."ownerId" = ${userId}
                  OR EXISTS(SELECT 1 FROM "ProjectMember" pm WHERE pm."projectId" = t."projectId" AND pm."userId" = ${userId})
                  OR (${isTeamLead && leadReportsArr.length > 0} AND t."assigneeId" = ANY(${leadReportsArr}::text[]))
                  OR (${isManager && mgrReportsArr.length > 0} AND t."assigneeId" = ANY(${mgrReportsArr}::text[]))
                  OR (${isManager} AND pr."departmentId" = ${user.departmentId})
                )
              )
            )
          ORDER BY t."createdAt" DESC
        ) t_row
      ), '[]'::json) AS "tasks",
      COALESCE((
        SELECT json_agg(row_to_json(u_row))
        FROM (
          SELECT
            u."id",
            u."workspaceId",
            u."name",
            u."email",
            u."loginRole",
            u."roleTitle",
            u."roleId",
            json_build_object('id', r."id", 'name', r."name", 'isAdmin', r."isAdmin") AS "role",
            u."departmentId",
            json_build_object('id', d."id", 'name', d."name") AS "department",
            u."teamId",
            CASE WHEN tm."id" IS NULL THEN NULL ELSE json_build_object('id', tm."id", 'name', tm."name") END AS "team",
            u."managerId",
            CASE WHEN mgr."id" IS NULL THEN NULL ELSE json_build_object('id', mgr."id", 'name', mgr."name") END AS "manager",
            u."teamLeadId",
            CASE WHEN tl."id" IS NULL THEN NULL ELSE json_build_object('id', tl."id", 'name', tl."name") END AS "teamLead",
            u."employeeCode",
            u."employmentType",
            u."phone",
            u."onboardingStatus",
            u."offboardedAt",
            u."deletedAt",
            u."tokenVersion",
            u."status",
            u."availability",
            u."avatarColor",
            u."initials",
            u."location",
            u."joinedDate",
            u."bio"
          FROM "User" u
          JOIN "Role" r ON r."id" = u."roleId"
          JOIN "Department" d ON d."id" = u."departmentId"
          LEFT JOIN "Team" tm ON tm."id" = u."teamId"
          LEFT JOIN "User" mgr ON mgr."id" = u."managerId"
          LEFT JOIN "User" tl ON tl."id" = u."teamLeadId"
          WHERE u."workspaceId" = ${workspaceId}
          ORDER BY u."name" ASC
        ) u_row
      ), '[]'::json) AS "users",
      COALESCE((
        SELECT json_agg(row_to_json(n_row))
        FROM (
          SELECT
            n."id",
            n."workspaceId",
            n."userId",
            n."actorId",
            n."category",
            n."eventType",
            n."severity",
            n."title",
            n."message",
            n."timestamp",
            n."read",
            n."readAt",
            n."archivedAt",
            n."link",
            n."targetId",
            n."targetType"
          FROM "Notification" n
          WHERE n."userId" = ${userId}
            AND n."workspaceId" = ${workspaceId}
            AND n."archivedAt" IS NULL
          ORDER BY n."createdAt" DESC, n."id" DESC
          LIMIT 40
        ) n_row
      ), '[]'::json) AS "notifications",
      COALESCE((
        SELECT COUNT(*)::int
        FROM "Notification" nu
        WHERE nu."userId" = ${userId}
          AND nu."workspaceId" = ${workspaceId}
          AND nu."read" = false
          AND nu."archivedAt" IS NULL
      ), 0) AS "notificationUnreadCount",
      COALESCE((
        SELECT json_agg(row_to_json(wn_row))
        FROM (
          SELECT
            wn."id",
            wn."title",
            wn."content",
            wn."projectId",
            wn."taskId",
            wn."mentionedUserId",
            wn."authorId",
            u."loginRole" AS "authorLoginRole",
            wn."pinned",
            wn."updatedAt"
          FROM "WorkspaceNote" wn
          JOIN "User" u ON u."id" = wn."authorId"
          WHERE (
            ${isAdmin}
            OR wn."authorId" = ${userId}
            OR wn."mentionedUserId" = ${userId}
            OR wn."taskId" IS NOT NULL
          )
          ORDER BY wn."updatedAt" DESC
          LIMIT 150
        ) wn_row
      ), '[]'::json) AS "notes",
      COALESCE((
        SELECT json_agg(row_to_json(al_row))
        FROM (
          SELECT
            al."id",
            al."actorId",
            al."actorName",
            al."actorEmail",
            al."actorRole",
            al."action",
            al."targetType",
            al."targetId",
            al."targetLabel",
            al."metadata",
            al."createdAt"
          FROM "AuditLog" al
          LEFT JOIN "User" au ON au."id" = al."actorId"
          WHERE al."targetType" <> 'AUTH'
            AND al."action" NOT IN ('AUTH_LOGIN', 'AUTH_LOGOUT')
            AND (
              au."workspaceId" = ${workspaceId}
              OR (${isDefaultWs} AND al."actorId" IS NULL)
            )
            AND (${isAdmin} OR al."actorId" = ${userId})
          ORDER BY al."createdAt" DESC
          LIMIT ${activityLimit}
        ) al_row
      ), '[]'::json) AS "recentActivityLogs"
  `;

  return {
    meta: hydrateCatalogAndMeta(row),
    entities: {
      projects: row?.projects ?? [],
      tasks: hydrateRawTasks(row?.tasks ?? []),
      users: hydrateRawUsers(row?.users ?? []),
    },
    feeds: {
      notifications: row?.notifications ?? [],
      notificationUnreadCount: Number(row?.notificationUnreadCount ?? 0),
      notes: row?.notes ?? [],
      recentActivityLogs: row?.recentActivityLogs ?? [],
    },
  };
}

export async function loadWorkspaceBundleForUser(
  user: AuthUser
): Promise<WorkspaceBundle> {
  const start = performance.now();
  let queryDurationMs = 0;
  let serializationDurationMs = 0;
  try {
    const qStart = performance.now();
    // Single consolidated SQL CTE round-trip (eliminates 3x connection_limit=1 serialization)
    const { meta, entities, feeds } = await loadWorkspaceBundleSingleQuery(user);
    const { projects: allProjects, tasks: allTasks, users: allUsers } = entities;
    const {
      notifications,
      notificationUnreadCount,
      notes,
      recentActivityLogs,
    } = feeds;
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
        createdAt:
          log.createdAt instanceof Date
            ? log.createdAt.toISOString()
            : typeof log.createdAt === 'string'
              ? log.createdAt
              : new Date().toISOString(),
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
        queryCount: 1,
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
        authorRole: n.authorLoginRole,
        pinned: n.pinned,
        updatedAt: n.updatedAt,
      })),
      notifications: notifications.map((n) => ({
        id: n.id,
        workspaceId: n.workspaceId,
        title: n.title,
        message: n.message,
        timestamp: n.timestamp,
        read: n.read,
        link: n.link,
        targetId: n.targetId ?? undefined,
        targetType: n.targetType ?? undefined,
        category: n.category as import('@/types').NotificationCategoryKey,
        eventType: n.eventType,
        severity: n.severity as import('@/types').NotificationSeverityKey,
        actorId: n.actorId ?? null,
        readAt:
          n.readAt instanceof Date
            ? n.readAt.toISOString()
            : n.readAt ?? null,
        archivedAt:
          n.archivedAt instanceof Date
            ? n.archivedAt.toISOString()
            : n.archivedAt ?? null,
      })),
      notificationUnreadCount,
      activities,
      auditLogs,
    };
  } catch (err) {
    recordPerfMetric('workspace:loadBundle', performance.now() - start, {
      category: 'dashboard',
      ok: false,
      breakdown: {
        queryCount: 1,
        queryDurationMs,
        serializationDurationMs,
      },
    });
    throw err;
  }
}

/**
 * Lightweight SSR reference bundle for HR & Admin access routes:
 * consolidates metadata via loadWorkspaceCatalogAndMeta (2 queries total).
 */
export async function loadHrWorkspaceReferenceBundle(
  user: AuthUser
): Promise<WorkspaceBundle> {
  const start = performance.now();
  let queryDurationMs = 0;
  let serializationDurationMs = 0;
  try {
    const qStart = performance.now();
    const [allUsers, meta, feeds] = await Promise.all([
      loadWorkspaceUsersSingleQuery(user.workspaceId),
      loadWorkspaceCatalogAndMeta(user.workspaceId, user.id, user.isAdmin),
      loadWorkspaceUserFeeds(user.workspaceId, user.id, user.isAdmin),
    ]);
    queryDurationMs = performance.now() - qStart;

    const serStart = performance.now();
    const {
      departments,
      teams,
      roles,
      permissionsCatalog,
      settings: serializedSettings,
    } = meta;

    const rolePermsByRoleId = new Map<string, PermissionKey[]>(
      roles.map((r) => [r.id, r.permissions])
    );
    const visibleUsers = allUsers.map((u) => {
      const serialized = serializeUser(u);
      serialized.permissions = rolePermsByRoleId.get(u.roleId) ?? [];
      return serialized;
    });
    serializationDurationMs = performance.now() - serStart;

    recordPerfMetric('workspace:loadHrReferenceBundle', performance.now() - start, {
      category: 'dashboard',
      ok: true,
      breakdown: {
        queryCount: 2,
        queryDurationMs,
        serializationDurationMs,
      },
    });

    return {
      currentUser: serializeAuthUser(user),
      hasFinanceAccess: meta.hasFinanceAccess,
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
      notifications: feeds.notifications.map((n) => ({
        id: n.id,
        workspaceId: n.workspaceId,
        title: n.title,
        message: n.message,
        timestamp: n.timestamp,
        read: n.read,
        link: n.link,
        targetId: n.targetId ?? undefined,
        targetType: n.targetType ?? undefined,
        category: n.category as import('@/types').NotificationCategoryKey,
        eventType: n.eventType,
        severity: n.severity as import('@/types').NotificationSeverityKey,
        actorId: n.actorId ?? null,
        readAt:
          n.readAt instanceof Date
            ? n.readAt.toISOString()
            : n.readAt ?? null,
        archivedAt:
          n.archivedAt instanceof Date
            ? n.archivedAt.toISOString()
            : n.archivedAt ?? null,
      })),
      notificationUnreadCount: feeds.notificationUnreadCount,
      activities: [],
      auditLogs: [],
    };
  } catch (err) {
    recordPerfMetric('workspace:loadHrReferenceBundle', performance.now() - start, {
      category: 'dashboard',
      ok: false,
      breakdown: {
        queryCount: 2,
        queryDurationMs,
        serializationDurationMs,
      },
    });
    throw err;
  }
}
