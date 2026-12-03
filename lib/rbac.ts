import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getSessionFromCookies } from '@/lib/session';
import { LoginRole, PermissionKey, UserRole } from '@/types';

export class AuthError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'AuthError';
    this.status = status;
  }
}

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  loginRole: LoginRole;
  roleTitle: string;
  roleId: string;
  roleName: UserRole;
  isAdmin: boolean;
  isSystemRole: boolean;
  departmentId: string;
  departmentName: string;
  teamId: string | null;
  managerId: string | null;
  teamLeadId: string | null;
  status: 'ACTIVE' | 'INACTIVE';
  availability: string;
  avatarColor: string;
  initials: string;
  location: string;
  joinedDate: string;
  bio: string;
  permissions: PermissionKey[];
  memberProjectIds: Set<string>;
  ownedProjectIds: Set<string>;
  assignedTaskProjectIds: Set<string>;
  directLeadReportIds: Set<string>;
  directManagerReportIds: Set<string>;
}

export interface ProjectScopeTarget {
  id: string;
  ownerId: string;
  departmentId: string;
  memberIds: string[];
}

export interface TaskScopeTarget {
  id: string;
  projectId: string;
  assigneeId: string;
  assignedById: string;
  taskSource?: string | null;
}

const AUTH_CACHE_TTL_MS = 4000;

const globalForAuthCache = globalThis as unknown as {
  __arthovistaAuthCache?: Map<string, { user: AuthUser; expiresAt: number }>;
};

function getAuthCache() {
  if (!globalForAuthCache.__arthovistaAuthCache) {
    globalForAuthCache.__arthovistaAuthCache = new Map();
  }
  return globalForAuthCache.__arthovistaAuthCache;
}

export function invalidateAuthCache(userId?: string): void {
  const cache = getAuthCache();
  if (userId) {
    cache.delete(userId);
  } else {
    cache.clear();
  }
}

export async function loadAuthUserById(userId: string): Promise<AuthUser | null> {
  const cache = getAuthCache();
  const cached = cache.get(userId);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.user;
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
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
          name: true,
          isAdmin: true,
          isSystem: true,
          rolePermissions: {
            select: {
              permission: { select: { key: true } },
            },
          },
        },
      },
      department: { select: { name: true } },
    },
  });

  if (!user || user.status !== 'ACTIVE') {
    cache.delete(userId);
    return null;
  }

  const isAdmin = user.role.isAdmin || user.role.name === 'ADMIN';
  const permissions = user.role.rolePermissions.map(
    (rp) => rp.permission.key as PermissionKey
  );

  let memberProjectIds = new Set<string>();
  let ownedProjectIds = new Set<string>();
  let assignedTaskProjectIds = new Set<string>();
  let directLeadReportIds = new Set<string>();
  let directManagerReportIds = new Set<string>();

  if (!isAdmin) {
    const [memberships, owned, assigned, leadReports, directReports] =
      await Promise.all([
        prisma.projectMember.findMany({
          where: { userId },
          select: { projectId: true },
        }),
        prisma.project.findMany({
          where: { ownerId: userId },
          select: { id: true },
        }),
        prisma.task.findMany({
          where: { assigneeId: userId },
          select: { projectId: true },
          distinct: ['projectId'],
        }),
        prisma.user.findMany({
          where: { teamLeadId: userId },
          select: { id: true },
        }),
        prisma.user.findMany({
          where: { managerId: userId },
          select: { id: true },
        }),
      ]);

    memberProjectIds = new Set(memberships.map((m) => m.projectId));
    ownedProjectIds = new Set(owned.map((p) => p.id));
    assignedTaskProjectIds = new Set(assigned.map((t) => t.projectId));
    directLeadReportIds = new Set(leadReports.map((r) => r.id));
    directManagerReportIds = new Set(directReports.map((r) => r.id));
  }

  const authUser: AuthUser = {
    id: user.id,
    name: user.name,
    email: user.email,
    loginRole: normalizeLoginRole(user.loginRole, user.department.name, isAdmin),
    roleTitle: user.roleTitle,
    roleId: user.roleId,
    roleName: user.role.name as UserRole,
    isAdmin,
    isSystemRole: user.role.isSystem,
    departmentId: user.departmentId,
    departmentName: user.department.name,
    teamId: user.teamId,
    managerId: user.managerId,
    teamLeadId: user.teamLeadId,
    status: user.status as 'ACTIVE' | 'INACTIVE',
    availability: user.availability,
    avatarColor: user.avatarColor,
    initials: user.initials,
    location: user.location,
    joinedDate: user.joinedDate,
    bio: user.bio,
    permissions,
    memberProjectIds,
    ownedProjectIds,
    assignedTaskProjectIds,
    directLeadReportIds,
    directManagerReportIds,
  };

  cache.set(userId, { user: authUser, expiresAt: Date.now() + AUTH_CACHE_TTL_MS });
  return authUser;
}

export async function getAuthenticatedUser(): Promise<AuthUser | null> {
  const session = await getSessionFromCookies();
  if (!session) return null;
  return loadAuthUserById(session.userId);
}

export function hasPermission(
  user: Pick<AuthUser, 'isAdmin' | 'roleName' | 'permissions'>,
  permission: PermissionKey
): boolean {
  if (user.isAdmin || user.roleName === 'ADMIN') return true;
  return user.permissions.includes(permission);
}

export function hasAnyPermission(
  user: Pick<AuthUser, 'isAdmin' | 'roleName' | 'permissions'>,
  permissions: PermissionKey[]
): boolean {
  return permissions.some((p) => hasPermission(user, p));
}

export function hasRole(
  user: Pick<AuthUser, 'roleName'>,
  roleOrRoles: UserRole | UserRole[]
): boolean {
  if (Array.isArray(roleOrRoles)) {
    return roleOrRoles.includes(user.roleName);
  }
  return user.roleName === roleOrRoles;
}

export function canAccessProject(
  user: AuthUser,
  project: ProjectScopeTarget
): boolean {
  if (user.isAdmin || user.roleName === 'ADMIN') {
    return true;
  }

  if (!hasPermission(user, 'projects.view')) {
    return false;
  }

  const isMember =
    project.ownerId === user.id || project.memberIds.includes(user.id);

  if (user.roleName === 'VIEWER') {
    // Viewer strictly requires explicit project membership
    return project.memberIds.includes(user.id);
  }

  if (user.roleName === 'MANAGER') {
    return isMember || project.departmentId === user.departmentId;
  }

  if (user.roleName === 'TEAM_LEAD') {
    return isMember;
  }

  if (user.roleName === 'EMPLOYEE') {
    return isMember || user.assignedTaskProjectIds.has(project.id);
  }

  // Custom roles: authorized project membership or same department if granted project permissions
  return isMember;
}

export function canAccessTask(
  user: AuthUser,
  task: TaskScopeTarget,
  project?: ProjectScopeTarget
): boolean {
  if (user.isAdmin || user.roleName === 'ADMIN') {
    return true;
  }

  if (!hasPermission(user, 'tasks.view')) {
    return false;
  }

  if (user.roleName === 'VIEWER') {
    if (!project) return user.memberProjectIds.has(task.projectId);
    return project.memberIds.includes(user.id);
  }

  if (user.roleName === 'EMPLOYEE') {
    // Employees cannot access other employees' private tasks
    return task.assigneeId === user.id || task.assignedById === user.id;
  }

  if (user.roleName === 'TEAM_LEAD') {
    const projectAllowed = project
      ? canAccessProject(user, project)
      : user.memberProjectIds.has(task.projectId) ||
        user.ownedProjectIds.has(task.projectId);
    return (
      projectAllowed ||
      task.assigneeId === user.id ||
      task.assignedById === user.id ||
      user.directLeadReportIds.has(task.assigneeId)
    );
  }

  if (user.roleName === 'MANAGER') {
    const projectAllowed = project
      ? canAccessProject(user, project)
      : user.memberProjectIds.has(task.projectId) ||
        user.ownedProjectIds.has(task.projectId);
    return (
      projectAllowed ||
      task.assigneeId === user.id ||
      task.assignedById === user.id ||
      user.directManagerReportIds.has(task.assigneeId)
    );
  }

  // Custom role
  const memberOfProject = project
    ? project.ownerId === user.id || project.memberIds.includes(user.id)
    : user.memberProjectIds.has(task.projectId) ||
      user.ownedProjectIds.has(task.projectId);
  return (
    memberOfProject ||
    task.assigneeId === user.id ||
    task.assignedById === user.id
  );
}

/** Returns true when a task was created by and assigned to the same user. */
export function isSelfAssignedTask(
  task: Pick<TaskScopeTarget, 'assigneeId' | 'assignedById' | 'taskSource'>,
  userId: string
): boolean {
  if (task.taskSource === 'ADMIN_ASSIGNED') return false;
  return task.assignedById === userId && task.assigneeId === userId;
}

/** Employees can create self-assigned daily tasks; Viewer accounts remain read-only. */
export function canCreateSelfAssignedTask(user: AuthUser): boolean {
  if (user.roleName === 'VIEWER') return false;
  if (hasPermission(user, 'tasks.create')) return true;
  return user.roleName === 'EMPLOYEE' && hasPermission(user, 'tasks.view');
}

/**
 * Editing task details (title, priority, due date, etc.) is permitted for roles
 * with `tasks.edit`, EXCEPT Employee accounts can only edit tasks they created
 * for themselves — Admin/Manager-assigned task details remain locked.
 */
export function canEditTaskDetails(
  user: AuthUser,
  task: TaskScopeTarget,
  project?: ProjectScopeTarget
): boolean {
  if (!canAccessTask(user, task, project)) return false;
  if (user.roleName === 'VIEWER') return false;
  if (user.isAdmin || user.roleName === 'ADMIN') return true;
  if (user.roleName === 'EMPLOYEE') {
    return isSelfAssignedTask(task, user.id);
  }
  return hasPermission(user, 'tasks.edit') || isSelfAssignedTask(task, user.id);
}

/** Same ownership boundary applies cleanly for task deletion. */
export function canDeleteOwnedTask(
  user: AuthUser,
  task: TaskScopeTarget,
  project?: ProjectScopeTarget
): boolean {
  if (!canAccessTask(user, task, project)) return false;
  if (user.roleName === 'VIEWER') return false;
  if (user.isAdmin || user.roleName === 'ADMIN') return true;
  if (user.roleName === 'EMPLOYEE') {
    return isSelfAssignedTask(task, user.id);
  }
  return hasPermission(user, 'tasks.delete') || isSelfAssignedTask(task, user.id);
}

/**
 * Translates project authorization rules into a Prisma `where` clause so
 * unauthorized organization projects are excluded directly in SQL.
 */
export function buildProjectScopeWhere(user: AuthUser): Prisma.ProjectWhereInput {
  if (user.isAdmin || user.roleName === 'ADMIN') return {};

  const conditions: Prisma.ProjectWhereInput[] = [
    { ownerId: user.id },
    { members: { some: { userId: user.id } } },
  ];

  if (user.roleName === 'MANAGER') {
    conditions.push({ departmentId: user.departmentId });
  }
  if (user.roleName === 'EMPLOYEE' && user.assignedTaskProjectIds.size > 0) {
    conditions.push({ id: { in: Array.from(user.assignedTaskProjectIds) } });
  }

  return { OR: conditions };
}

/**
 * Translates task authorization rules into a Prisma `where` clause so
 * unauthorized tasks and nested attachments/comments are never hydrated from DB.
 */
export function buildTaskScopeWhere(user: AuthUser): Prisma.TaskWhereInput {
  if (user.isAdmin || user.roleName === 'ADMIN') return {};
  if (!hasPermission(user, 'tasks.view')) {
    return { id: '__unauthorized__' };
  }

  if (user.roleName === 'VIEWER') {
    return { project: { members: { some: { userId: user.id } } } };
  }

  if (user.roleName === 'EMPLOYEE') {
    return {
      OR: [{ assigneeId: user.id }, { assignedById: user.id }],
    };
  }

  const conditions: Prisma.TaskWhereInput[] = [
    { assigneeId: user.id },
    { assignedById: user.id },
    { project: { ownerId: user.id } },
    { project: { members: { some: { userId: user.id } } } },
  ];

  if (user.roleName === 'TEAM_LEAD' && user.directLeadReportIds.size > 0) {
    conditions.push({
      assigneeId: { in: Array.from(user.directLeadReportIds) },
    });
  } else if (user.roleName === 'MANAGER') {
    if (user.directManagerReportIds.size > 0) {
      conditions.push({
        assigneeId: { in: Array.from(user.directManagerReportIds) },
      });
    }
    conditions.push({ project: { departmentId: user.departmentId } });
  }

  return { OR: conditions };
}

export async function requireAuth(): Promise<AuthUser> {
  const user = await getAuthenticatedUser();
  if (!user) {
    throw new AuthError('Authentication required.', 401);
  }
  return user;
}

export async function requirePermission(
  permission: PermissionKey | PermissionKey[]
): Promise<AuthUser> {
  const user = await requireAuth();
  const allowed = Array.isArray(permission)
    ? hasAnyPermission(user, permission)
    : hasPermission(user, permission);
  if (!allowed) {
    throw new AuthError(
      `Forbidden: missing required permission (${Array.isArray(permission) ? permission.join(' or ') : permission}).`,
      403
    );
  }
  return user;
}

export async function requireAdmin(): Promise<AuthUser> {
  const user = await requireAuth();
  if (!user.isAdmin && user.roleName !== 'ADMIN') {
    throw new AuthError('Forbidden: ADMIN authority required.', 403);
  }
  return user;
}

const VALID_LOGIN_ROLES = new Set<LoginRole>([
  'Admin',
  'IT',
  'Marketing',
  'Operation',
  'Backend',
  'Finance',
]);

export function normalizeLoginRole(
  rawLoginRole?: string | null,
  departmentName?: string | null,
  isAdmin?: boolean
): LoginRole {
  if (rawLoginRole && VALID_LOGIN_ROLES.has(rawLoginRole as LoginRole)) {
    return rawLoginRole as LoginRole;
  }
  if (isAdmin || departmentName === 'Admin') return 'Admin';
  if (departmentName && VALID_LOGIN_ROLES.has(departmentName as LoginRole)) {
    return departmentName as LoginRole;
  }
  return 'IT';
}

export function getActionErrorMessage(err: unknown, fallback = 'Operation failed.'): string {
  if (err instanceof AuthError) {
    return err.message;
  }
  if (err instanceof Error && err.message) {
    return err.message;
  }
  return fallback;
}
