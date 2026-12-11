import { AuthError, type AuthUser } from '@/lib/rbac';
import type { HrAccessContextDTO, HrPermissionKey } from '@/features/hr/types';

/**
 * Enforces exact module-level HR permissions without falling back to generic `hr.view`.
 */
export function assertHrModulePermission(
  context: HrAccessContextDTO,
  required: HrPermissionKey | HrPermissionKey[]
): void {
  if (context.isMainAdmin) return;
  const list = Array.isArray(required) ? required : [required];
  const hasPermission = list.some((perm) =>
    context.grantedPermissions.includes(perm)
  );
  if (!hasPermission) {
    throw new AuthError(
      `Forbidden: missing required permission (${list.join(' or ')}).`,
      403
    );
  }
}

export function isDirectManagerUser(
  user: Pick<AuthUser, 'roleName' | 'directManagerReportIds'>
): boolean {
  return user.roleName === 'MANAGER' || user.directManagerReportIds.size > 0;
}

export function canUserApproveHrLeavesWorkspaceWide(
  context: Pick<HrAccessContextDTO, 'isMainAdmin' | 'grantedPermissions'> | null
): boolean {
  if (!context) return false;
  return (
    context.isMainAdmin ||
    context.grantedPermissions.includes('hr.leaves.approve')
  );
}

export function canUserViewHrLeavesWorkspaceWide(
  context: Pick<HrAccessContextDTO, 'isMainAdmin' | 'grantedPermissions'> | null
): boolean {
  if (!context) return false;
  return (
    context.isMainAdmin ||
    context.grantedPermissions.includes('hr.leaves.view') ||
    context.grantedPermissions.includes('hr.leaves.approve')
  );
}
