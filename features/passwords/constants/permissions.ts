import type { SharePermission, VaultRole } from '../types';

export const VAULT_ROLES: Array<{
  role: VaultRole;
  label: string;
  description: string;
}> = [
  { role: 'VIEWER', label: 'Viewer', description: 'Read-only access to vault items' },
  { role: 'EDITOR', label: 'Editor', description: 'Create and edit vault items' },
  { role: 'MANAGER', label: 'Manager', description: 'Full item, vault, and member management' },
];

export const SHARE_PERMISSIONS: Array<{
  permission: SharePermission;
  label: string;
}> = [
  { permission: 'VIEW', label: 'View Only' },
  { permission: 'COPY', label: 'View & Copy' },
  { permission: 'EDIT', label: 'View, Copy & Edit' },
];
