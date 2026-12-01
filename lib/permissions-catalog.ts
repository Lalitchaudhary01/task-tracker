import { PermissionKey, SystemRoleName } from '@/types';

export interface PermissionSeedSpec {
  key: PermissionKey;
  resource: 'users' | 'projects' | 'tasks' | 'analytics' | 'settings';
  action: string;
  label: string;
  description: string;
  isAdminOnly: boolean;
}

export const PERMISSION_CATALOG: PermissionSeedSpec[] = [
  // Users
  {
    key: 'users.view',
    resource: 'users',
    action: 'view',
    label: 'View Users',
    description: 'View employee directory, profiles, departments, and status.',
    isAdminOnly: false,
  },
  {
    key: 'users.create',
    resource: 'users',
    action: 'create',
    label: 'Create Users',
    description: 'Create new employee accounts and assign initial departments.',
    isAdminOnly: false,
  },
  {
    key: 'users.edit',
    resource: 'users',
    action: 'edit',
    label: 'Edit Users',
    description: 'Update user profiles, departments, managers, and active status.',
    isAdminOnly: false,
  },
  {
    key: 'users.delete',
    resource: 'users',
    action: 'delete',
    label: 'Delete Users',
    description: 'Permanently remove non-admin user accounts from the workspace.',
    isAdminOnly: true,
  },
  {
    key: 'users.manage_roles',
    resource: 'users',
    action: 'manage_roles',
    label: 'Manage Roles & Assignments',
    description: 'Assign user roles and configure custom roles and permission matrices.',
    isAdminOnly: true,
  },

  // Projects
  {
    key: 'projects.view',
    resource: 'projects',
    action: 'view',
    label: 'View Projects',
    description: 'View authorized projects, milestones, and member rosters.',
    isAdminOnly: false,
  },
  {
    key: 'projects.create',
    resource: 'projects',
    action: 'create',
    label: 'Create Projects',
    description: 'Create new projects within authorized department scope.',
    isAdminOnly: false,
  },
  {
    key: 'projects.edit',
    resource: 'projects',
    action: 'edit',
    label: 'Edit Projects',
    description: 'Modify project timelines, status, descriptions, and owners.',
    isAdminOnly: false,
  },
  {
    key: 'projects.delete',
    resource: 'projects',
    action: 'delete',
    label: 'Delete Projects',
    description: 'Permanently delete projects and associated workstreams.',
    isAdminOnly: true,
  },
  {
    key: 'projects.manage_members',
    resource: 'projects',
    action: 'manage_members',
    label: 'Manage Project Members',
    description: 'Add or remove team members from authorized projects.',
    isAdminOnly: false,
  },

  // Tasks
  {
    key: 'tasks.view',
    resource: 'tasks',
    action: 'view',
    label: 'View Tasks',
    description: 'View tasks within authorized scope.',
    isAdminOnly: false,
  },
  {
    key: 'tasks.create',
    resource: 'tasks',
    action: 'create',
    label: 'Create Tasks',
    description: 'Create new tasks inside authorized projects.',
    isAdminOnly: false,
  },
  {
    key: 'tasks.edit',
    resource: 'tasks',
    action: 'edit',
    label: 'Edit Tasks',
    description: 'Edit task title, description, priority, and due dates.',
    isAdminOnly: false,
  },
  {
    key: 'tasks.delete',
    resource: 'tasks',
    action: 'delete',
    label: 'Delete Tasks',
    description: 'Delete tasks from authorized projects.',
    isAdminOnly: false,
  },
  {
    key: 'tasks.assign',
    resource: 'tasks',
    action: 'assign',
    label: 'Assign Tasks',
    description: 'Assign or reassign tasks to team members.',
    isAdminOnly: false,
  },
  {
    key: 'tasks.update_status',
    resource: 'tasks',
    action: 'update_status',
    label: 'Update Task Status',
    description: 'Transition task status across workflow stages.',
    isAdminOnly: false,
  },

  // Analytics
  {
    key: 'analytics.view',
    resource: 'analytics',
    action: 'view',
    label: 'View Analytics & Reports',
    description: 'Access workspace or authorized project reports and delivery metrics.',
    isAdminOnly: false,
  },
  {
    key: 'analytics.team_view',
    resource: 'analytics',
    action: 'team_view',
    label: 'View Team Performance',
    description: 'View team workload, completion rates, and deadline health.',
    isAdminOnly: false,
  },

  // Settings
  {
    key: 'settings.view',
    resource: 'settings',
    action: 'view',
    label: 'View Settings',
    description: 'View global workspace configuration and defaults.',
    isAdminOnly: false,
  },
  {
    key: 'settings.manage',
    resource: 'settings',
    action: 'manage',
    label: 'Manage System Settings',
    description: 'Modify global workspace settings and governance policies.',
    isAdminOnly: true,
  },
];

export const ALL_PERMISSION_KEYS: PermissionKey[] = PERMISSION_CATALOG.map(
  (p) => p.key
);

export const ADMIN_ONLY_PERMISSION_KEYS = new Set<PermissionKey>(
  PERMISSION_CATALOG.filter((p) => p.isAdminOnly).map((p) => p.key)
);

export interface SystemRoleSpec {
  name: SystemRoleName;
  description: string;
  isAdmin: boolean;
  permissions: PermissionKey[];
}

export const SYSTEM_ROLE_SPECS: SystemRoleSpec[] = [
  {
    name: 'ADMIN',
    description:
      'Highest authority with unrestricted access across all departments, projects, users, roles, audit logs, and system settings.',
    isAdmin: true,
    permissions: ALL_PERMISSION_KEYS,
  },
  {
    name: 'MANAGER',
    description:
      'Manages assigned departments and projects, oversees tasks and team members, and views team performance analytics.',
    isAdmin: false,
    permissions: [
      'users.view',
      'projects.view',
      'projects.create',
      'projects.edit',
      'projects.manage_members',
      'tasks.view',
      'tasks.create',
      'tasks.edit',
      'tasks.delete',
      'tasks.assign',
      'tasks.update_status',
      'analytics.view',
      'analytics.team_view',
    ],
  },
  {
    name: 'TEAM_LEAD',
    description:
      'Leads execution within assigned projects, creates and assigns tasks, updates deadlines, and tracks team progress.',
    isAdmin: false,
    permissions: [
      'users.view',
      'projects.view',
      'tasks.view',
      'tasks.create',
      'tasks.edit',
      'tasks.assign',
      'tasks.update_status',
      'analytics.team_view',
    ],
  },
  {
    name: 'EMPLOYEE',
    description:
      'Works on assigned tasks, updates own task status, adds comments and attachments, and views authorized projects.',
    isAdmin: false,
    permissions: ['projects.view', 'tasks.view', 'tasks.update_status'],
  },
  {
    name: 'VIEWER',
    description:
      'Read-only access to explicitly authorized projects, permitted tasks, and reports.',
    isAdmin: false,
    permissions: ['projects.view', 'tasks.view', 'analytics.view'],
  },
];

export const SYSTEM_ROLE_NAMES: SystemRoleName[] = SYSTEM_ROLE_SPECS.map(
  (r) => r.name
);

