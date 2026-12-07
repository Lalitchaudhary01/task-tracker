'use server';

import { prisma } from '@/lib/prisma';
import {
  ADMIN_ONLY_PERMISSION_KEYS,
  DEFAULT_ADMIN_PERMISSION_KEYS,
} from '@/lib/permissions-catalog';
import {
  createRoleSchema,
  roleIdSchema,
  updateRolePermissionsSchema,
} from '../schemas/roles.schemas';
import {
  getActionErrorMessage,
  invalidateAuthCache,
  requireAdmin,
} from '@/lib/rbac';
import { recordAuditLog } from '@/lib/audit';
import type { ActionResult, PermissionKey, RoleDefinition } from '@/types';

export async function createRoleAction(input: {
  name: string;
  description?: string;
  permissions?: PermissionKey[];
  cloneFromRoleId?: string;
}): Promise<ActionResult<RoleDefinition>> {
  try {
    const actor = await requireAdmin();

    const parsed = createRoleSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Role name must be at least 2 characters.',
      };
    }

    const cleanName = parsed.data.name.toUpperCase().replace(/\s+/g, '_');
    if (cleanName.length < 2) {
      return { ok: false, error: 'Role name must be at least 2 characters.' };
    }

    if (['ADMIN', 'SUPER_ADMIN', 'SUPER ADMIN'].includes(cleanName)) {
      return { ok: false, error: 'Cannot duplicate reserved ADMIN role.' };
    }

    const exists = await prisma.role.findUnique({ where: { name: cleanName } });
    if (exists) {
      return { ok: false, error: `Role "${cleanName}" already exists.` };
    }

    let requestedKeys: PermissionKey[] = input.permissions ?? [];
    if (input.cloneFromRoleId) {
      const source = await prisma.role.findUnique({
        where: { id: input.cloneFromRoleId },
        include: { rolePermissions: { include: { permission: true } } },
      });
      if (!source) {
        return { ok: false, error: 'Source role to duplicate not found.' };
      }
      requestedKeys = source.rolePermissions
        .map((rp) => rp.permission.key as PermissionKey)
        .filter((k) => !ADMIN_ONLY_PERMISSION_KEYS.has(k));
    } else {
      const forbidden = requestedKeys.filter((k) =>
        ADMIN_ONLY_PERMISSION_KEYS.has(k)
      );
      if (forbidden.length > 0) {
        return {
          ok: false,
          error: `Custom roles cannot receive ADMIN-only permissions (${forbidden.join(', ')}).`,
        };
      }
    }

    const permissionRows = await prisma.permission.findMany({
      where: { key: { in: requestedKeys }, isAdminOnly: false },
    });

    const created = await prisma.role.create({
      data: {
        name: cleanName,
        description: input.description?.trim() ?? '',
        isSystem: false,
        isAdmin: false,
        rolePermissions: {
          create: permissionRows.map((p) => ({ permissionId: p.id })),
        },
      },
      include: {
        _count: { select: { users: true } },
        rolePermissions: { include: { permission: true } },
      },
    });

    await recordAuditLog({
      actor,
      action: 'ROLE_CREATED',
      targetType: 'ROLE',
      targetId: created.id,
      targetLabel: created.name,
      metadata: {
        permissions: created.rolePermissions.map((rp) => rp.permission.key),
      },
    });

    return {
      ok: true,
      data: {
        id: created.id,
        name: created.name,
        description: created.description,
        isSystem: created.isSystem,
        isAdmin: created.isAdmin,
        userCount: created._count.users,
        permissions: created.rolePermissions.map(
          (rp) => rp.permission.key as PermissionKey
        ),
        createdAt: created.createdAt.toISOString(),
      },
    };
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

    const parsed = updateRolePermissionsSchema.safeParse({
      roleId,
      permissions,
      description,
    });
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid role permissions payload.',
      };
    }

    const role = await prisma.role.findUnique({
      where: { id: roleId },
      include: { rolePermissions: { include: { permission: true } } },
    });
    if (!role) {
      return { ok: false, error: 'Role not found.' };
    }

    if (role.isAdmin || role.name === 'ADMIN') {
      // Non-HR core permissions remain locked on ADMIN, while HR permissions
      // are managed explicitly so HR access is never auto-granted to every admin.
      const requestedHrKeys = new Set(
        permissions.filter((k) => k.startsWith('hr.'))
      );
      const effectiveKeys = [
        ...DEFAULT_ADMIN_PERMISSION_KEYS,
        ...Array.from(requestedHrKeys),
      ];
      const permissionRows = await prisma.permission.findMany({
        where: { key: { in: effectiveKeys } },
      });

      const updated = await prisma.$transaction(async (tx) => {
        await tx.rolePermission.deleteMany({ where: { roleId } });
        if (permissionRows.length > 0) {
          await tx.rolePermission.createMany({
            data: permissionRows.map((p) => ({
              roleId,
              permissionId: p.id,
            })),
          });
        }
        return tx.role.findUniqueOrThrow({
          where: { id: roleId },
          include: {
            _count: { select: { users: true } },
            rolePermissions: { include: { permission: true } },
          },
        });
      });

      await recordAuditLog({
        actor,
        action: 'ROLE_PERMISSIONS_UPDATED',
        targetType: 'ROLE',
        targetId: updated.id,
        targetLabel: updated.name,
        metadata: {
          hrPermissions: Array.from(requestedHrKeys),
        },
      });

      invalidateAuthCache();
      return {
        ok: true,
        data: {
          id: updated.id,
          name: updated.name,
          description: updated.description,
          isSystem: updated.isSystem,
          isAdmin: updated.isAdmin,
          userCount: updated._count.users,
          permissions: updated.rolePermissions.map(
            (rp) => rp.permission.key as PermissionKey
          ),
          createdAt: updated.createdAt.toISOString(),
        },
      };
    }

    const forbidden = permissions.filter((k) =>
      ADMIN_ONLY_PERMISSION_KEYS.has(k)
    );
    if (forbidden.length > 0) {
      return {
        ok: false,
        error: `Non-ADMIN roles cannot obtain ADMIN-only permissions (${forbidden.join(', ')}).`,
      };
    }

    const permissionRows = await prisma.permission.findMany({
      where: { key: { in: permissions }, isAdminOnly: false },
    });

    const updated = await prisma.$transaction(async (tx) => {
      await tx.rolePermission.deleteMany({ where: { roleId } });
      if (permissionRows.length > 0) {
        await tx.rolePermission.createMany({
          data: permissionRows.map((p) => ({
            roleId,
            permissionId: p.id,
          })),
        });
      }

      return tx.role.update({
        where: { id: roleId },
        data: {
          ...(description !== undefined && { description: description.trim() }),
        },
        include: {
          _count: { select: { users: true } },
          rolePermissions: { include: { permission: true } },
        },
      });
    });

    await recordAuditLog({
      actor,
      action: 'ROLE_PERMISSIONS_UPDATED',
      targetType: 'ROLE',
      targetId: updated.id,
      targetLabel: updated.name,
      metadata: { permissions },
    });

    invalidateAuthCache();
    return {
      ok: true,
      data: {
        id: updated.id,
        name: updated.name,
        description: updated.description,
        isSystem: updated.isSystem,
        isAdmin: updated.isAdmin,
        userCount: updated._count.users,
        permissions: updated.rolePermissions.map(
          (rp) => rp.permission.key as PermissionKey
        ),
        createdAt: updated.createdAt.toISOString(),
      },
    };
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

    const parsedId = roleIdSchema.safeParse(roleId);
    if (!parsedId.success) {
      return { ok: false, error: parsedId.error.issues[0]?.message ?? 'Invalid role ID.' };
    }

    const role = await prisma.role.findUnique({
      where: { id: roleId },
      include: { _count: { select: { users: true } } },
    });
    if (!role) {
      return { ok: false, error: 'Role not found.' };
    }
    if (role.isSystem) {
      return { ok: false, error: 'System roles cannot be deleted.' };
    }
    if (role._count.users > 0) {
      return {
        ok: false,
        error: 'Reassign users from this role before deleting it.',
      };
    }

    await prisma.role.delete({ where: { id: roleId } });

    await recordAuditLog({
      actor,
      action: 'ROLE_DELETED',
      targetType: 'ROLE',
      targetId: role.id,
      targetLabel: role.name,
    });

    return { ok: true, data: undefined };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to delete role.'),
    };
  }
}
