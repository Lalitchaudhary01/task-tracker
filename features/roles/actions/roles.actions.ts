'use server';

import { getActionErrorMessage, requireAdmin } from '@/lib/rbac';
import type { ActionResult, PermissionKey, RoleDefinition } from '@/types';
import {
  createRoleService,
  deleteRoleService,
  updateRolePermissionsService,
} from '../services/role.service';

export async function createRoleAction(input: {
  name: string;
  description?: string;
  permissions?: PermissionKey[];
  cloneFromRoleId?: string;
}): Promise<ActionResult<RoleDefinition>> {
  try {
    const actor = await requireAdmin();
    return await createRoleService(actor, input);
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to create role.'),
    };
  }
}

export async function updateRolePermissionsAction(
  roleId: string,
  permissions: PermissionKey[],
  description?: string
): Promise<ActionResult<RoleDefinition>> {
  try {
    const actor = await requireAdmin();
    return await updateRolePermissionsService(actor, {
      roleId,
      permissions,
      description,
    });
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to update role permissions.'),
    };
  }
}

export async function deleteRoleAction(roleId: string): Promise<ActionResult> {
  try {
    const actor = await requireAdmin();
    return await deleteRoleService(actor, roleId);
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to delete role.'),
    };
  }
}
