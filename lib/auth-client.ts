import { PermissionKey, TeamMember, UserRole } from '@/types';

export function isAdminMember(
  user: Pick<TeamMember, 'systemRole' | 'isAdminRole'> | null | undefined
): boolean {
  return Boolean(user?.isAdminRole || user?.systemRole === 'ADMIN');
}

export function hasClientPermission(
  user: Pick<TeamMember, 'systemRole' | 'isAdminRole' | 'permissions'> | null | undefined,
  permission: PermissionKey
): boolean {
  if (!user) return false;
  if (user.isAdminRole || user.systemRole === 'ADMIN') return true;
  return Boolean(user.permissions?.includes(permission));
}

export function hasAnyClientPermission(
  user: Pick<TeamMember, 'systemRole' | 'isAdminRole' | 'permissions'> | null | undefined,
  permissions: PermissionKey[]
): boolean {
  return permissions.some((p) => hasClientPermission(user, p));
}

export function hasClientRole(
  user: Pick<TeamMember, 'systemRole'> | null | undefined,
  roleOrRoles: UserRole | UserRole[]
): boolean {
  if (!user) return false;
  if (Array.isArray(roleOrRoles)) {
    return roleOrRoles.includes(user.systemRole);
  }
  return user.systemRole === roleOrRoles;
}

export function formatRoleLabel(role: string): string {
  switch (role) {
    case 'ADMIN':
      return 'Admin';
    case 'MANAGER':
      return 'Manager';
    case 'TEAM_LEAD':
      return 'Team Lead';
    case 'EMPLOYEE':
      return 'Employee';
    case 'VIEWER':
      return 'Viewer';
    default:
      return role;
  }
}

export function isRouteAllowedForUser(
  pathname: string,
  user: Pick<TeamMember, 'systemRole' | 'isAdminRole' | 'permissions'> | null | undefined
): boolean {
  if (!user) return false;
  if (user.isAdminRole || user.systemRole === 'ADMIN') return true;

  if (pathname === '/dashboard' || pathname === '/dashboard/help') return true;
  if (
    pathname.startsWith('/dashboard/notifications') ||
    pathname.startsWith('/dashboard/profile') ||
    pathname.startsWith('/dashboard/passwords') ||
    pathname.startsWith('/dashboard/my-drive')
  ) {
    return true;
  }
  if (pathname.startsWith('/dashboard/users')) {
    return hasAnyClientPermission(user, ['users.create', 'users.edit', 'users.manage_roles', 'users.delete']);
  }
  if (pathname.startsWith('/dashboard/roles')) {
    return false; // ADMIN only
  }
  if (pathname.startsWith('/dashboard/audit-logs')) {
    return false; // ADMIN only
  }
  if (pathname.startsWith('/admin')) {
    return false; // Admin Panel & Drive Management routes require ADMIN authority by default
  }
  if (pathname.startsWith('/finance')) {
    return false; // Finance routes enforce dedicated FinanceModuleAccess authorization
  }
  if (pathname.startsWith('/dashboard/settings')) {
    return hasClientPermission(user, 'settings.view') || hasClientPermission(user, 'settings.manage');
  }
  if (pathname.startsWith('/dashboard/analytics')) {
    return hasAnyClientPermission(user, ['analytics.view', 'analytics.team_view']);
  }
  if (pathname.startsWith('/dashboard/reports')) {
    return hasAnyClientPermission(user, ['analytics.view', 'analytics.team_view']);
  }
  if (pathname.startsWith('/dashboard/team')) {
    return hasClientPermission(user, 'users.view');
  }
  if (pathname.startsWith('/dashboard/projects')) {
    return hasClientPermission(user, 'projects.view');
  }
  if (
    pathname.startsWith('/dashboard/my-tasks') ||
    pathname.startsWith('/dashboard/my-day')
  ) {
    return hasClientPermission(user, 'tasks.view') && user.systemRole !== 'VIEWER';
  }
  if (pathname.startsWith('/dashboard/tasks')) {
    return hasClientPermission(user, 'tasks.view');
  }
  if (pathname.startsWith('/dashboard/calendar')) {
    return hasAnyClientPermission(user, ['tasks.view', 'projects.view']);
  }

  return true;
}

export function isSelfAssignedTask(
  task: { assignedById: string; assigneeId: string; taskSource?: string | null },
  userId: string
): boolean {
  if (task.taskSource === 'ADMIN_ASSIGNED') return false;
  return task.assignedById === userId && task.assigneeId === userId;
}

export function canEditTaskItem(
  user:
    | Pick<TeamMember, 'id' | 'systemRole' | 'isAdminRole' | 'permissions'>
    | null
    | undefined,
  task: { assignedById: string; assigneeId: string; taskSource?: string | null }
): boolean {
  if (!user || user.systemRole === 'VIEWER') return false;
  if (isAdminMember(user)) return true;
  if (user.systemRole === 'EMPLOYEE') {
    return isSelfAssignedTask(task, user.id);
  }
  return hasClientPermission(user, 'tasks.edit') || isSelfAssignedTask(task, user.id);
}

export function canDeleteTaskItem(
  user:
    | Pick<TeamMember, 'id' | 'systemRole' | 'isAdminRole' | 'permissions'>
    | null
    | undefined,
  task: { assignedById: string; assigneeId: string; taskSource?: string | null }
): boolean {
  if (!user || user.systemRole === 'VIEWER') return false;
  if (isAdminMember(user)) return true;
  if (user.systemRole === 'EMPLOYEE') {
    return isSelfAssignedTask(task, user.id);
  }
  return hasClientPermission(user, 'tasks.delete') || isSelfAssignedTask(task, user.id);
}

