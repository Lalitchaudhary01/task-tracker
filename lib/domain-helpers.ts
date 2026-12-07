import type { PermissionKey, RolePermissionSet, TeamMember } from '@/types';

export function nowIsoLocal(): string {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  const sec = String(d.getSeconds()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}T${hh}:${min}:${sec}`;
}

export function todayYmdLocal(): string {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function computeInitials(name: string): string {
  const cleaned = name.trim();
  if (!cleaned) return 'US';
  return (
    cleaned
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('') || 'US'
  );
}

const AVATAR_PALETTE = [
  '#635BDB',
  '#0F766E',
  '#9333EA',
  '#2563EB',
  '#DB2777',
  '#0284C7',
  '#D97706',
  '#475569',
];

export function pickAvatarColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return AVATAR_PALETTE[hash % AVATAR_PALETTE.length];
}

export function deriveRolePermissionSet(
  permissions: PermissionKey[] = [],
  isAdmin = false
): RolePermissionSet {
  if (isAdmin) {
    return {
      canCreateProject: true,
      canEditProject: true,
      canCreateTask: true,
      canAssignTask: true,
      canDeleteTask: true,
      canManageTeam: true,
      canEditSettings: true,
    };
  }
  const set = new Set<PermissionKey>(permissions);
  return {
    canCreateProject: set.has('projects.create'),
    canEditProject: set.has('projects.edit') || set.has('projects.manage_members'),
    canCreateTask: set.has('tasks.create'),
    canAssignTask: set.has('tasks.assign'),
    canDeleteTask: set.has('tasks.delete'),
    canManageTeam: set.has('users.create') || set.has('users.edit') || set.has('users.manage_roles'),
    canEditSettings: set.has('settings.manage'),
  };
}

export function isUserAdminLike(member: Pick<TeamMember, 'isAdminRole' | 'systemRole' | 'loginRole'> | null | undefined): boolean {
  if (!member) return false;
  return Boolean(
    member.isAdminRole ||
      member.systemRole === 'ADMIN' ||
      member.loginRole === 'Admin'
  );
}

/**
 * Returns true for auto-created per-user "My Daily Plan" container projects
 * (`DAILY-*`) used internally to back self-assigned daily tasks.
 */
export function isPersonalDailyPlanProject(
  project: { code?: string | null; name?: string | null } | null | undefined
): boolean {
  if (!project) return false;
  return (
    project.name === 'My Daily Plan' &&
    typeof project.code === 'string' &&
    project.code.startsWith('DAILY-')
  );
}
