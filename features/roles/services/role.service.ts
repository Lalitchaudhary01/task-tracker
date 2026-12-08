import {
  ADMIN_ONLY_PERMISSION_KEYS,
  DEFAULT_ADMIN_PERMISSION_KEYS,
} from '@/lib/permissions-catalog';
import { measurePerf } from '@/lib/perf';
import { invalidateAuthCache, type AuthUser } from '@/lib/rbac';
import { prisma } from '@/lib/prisma';
import { recordAuditLog } from '@/lib/audit';
import { runAfterResponseSafely } from '@/lib/server-after';
import { NotificationDispatcherService } from '@/features/notifications/services';
import type { ActionResult, PermissionKey, RoleDefinition } from '@/types';
import {
  createRoleSchema,
  roleIdSchema,
  updateRolePermissionsSchema,
} from '../schemas/roles.schemas';
import {
  createRoleWithPermissions,
  deleteRoleById,
  findPermissionRowsByKeys,
  findRoleByName,
  findRoleWithPermissionsById,
  replaceRolePermissionsInTx,
  serializeRoleDefinition,
} from '../repositories/role.repository';

export async function createRoleService(
  actor: AuthUser,
  input: {
    name: string;
    description?: string;
    permissions?: PermissionKey[];
    cloneFromRoleId?: string;
  }
): Promise<ActionResult<RoleDefinition>> {
  const parsed = createRoleSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error:
        parsed.error.issues[0]?.message ??
        'Role name must be at least 2 characters.',
    };
  }

  const cleanName = parsed.data.name.toUpperCase().replace(/\s+/g, '_');
  if (cleanName.length < 2) {
    return { ok: false, error: 'Role name must be at least 2 characters.' };
  }
  if (['ADMIN', 'SUPER_ADMIN', 'SUPER ADMIN'].includes(cleanName)) {
    return { ok: false, error: 'Cannot duplicate reserved ADMIN role.' };
  }

  const [exists, sourceRole] = await Promise.all([
    findRoleByName(cleanName),
    parsed.data.cloneFromRoleId
      ? findRoleWithPermissionsById(parsed.data.cloneFromRoleId)
      : Promise.resolve(null),
  ]);

  if (exists) {
    return { ok: false, error: `Role "${cleanName}" already exists.` };
  }

  let requestedKeys: PermissionKey[] = (parsed.data.permissions ??
    []) as PermissionKey[];

  if (parsed.data.cloneFromRoleId) {
    if (!sourceRole) {
      return { ok: false, error: 'Source role to duplicate not found.' };
    }
    requestedKeys = sourceRole.rolePermissions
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

  const permissionRows = await findPermissionRowsByKeys(requestedKeys, false);
  const created = await measurePerf(
    'roles:create',
    () =>
      createRoleWithPermissions(
        {
          name: cleanName,
          description: parsed.data.description?.trim() ?? '',
        },
        permissionRows.map((p) => p.id)
      ),
    'action'
  );

  await runAfterResponseSafely('roles:create:postWrite', () =>
    recordAuditLog({
      actor,
      action: 'ROLE_CREATED',
      targetType: 'ROLE',
      targetId: created.id,
      targetLabel: created.name,
      metadata: {
        permissions: created.rolePermissions.map((rp) => rp.permission.key),
      },
    })
  );

  return { ok: true, data: serializeRoleDefinition(created) };
}

export async function updateRolePermissionsService(
  actor: AuthUser,
  input: {
    roleId: string;
    permissions: PermissionKey[];
    description?: string;
  }
): Promise<ActionResult<RoleDefinition>> {
  const parsed = updateRolePermissionsSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error:
        parsed.error.issues[0]?.message ?? 'Invalid role permissions payload.',
    };
  }

  const safeRoleId = parsed.data.roleId;
  const safePerms = parsed.data.permissions as PermissionKey[];
  const safeDesc = parsed.data.description?.trim();

  const role = await findRoleWithPermissionsById(safeRoleId);
  if (!role) {
    return { ok: false, error: 'Role not found.' };
  }

  if (role.isAdmin || role.name === 'ADMIN') {
    const requestedHrKeys = new Set(
      safePerms.filter((k) => k.startsWith('hr.'))
    );
    const effectiveKeys = [
      ...DEFAULT_ADMIN_PERMISSION_KEYS,
      ...Array.from(requestedHrKeys),
    ];
    const permissionRows = await findPermissionRowsByKeys(effectiveKeys, true);
    const updated = await measurePerf(
      'roles:updateAdminHrPermissions',
      () =>
        replaceRolePermissionsInTx(
          safeRoleId,
          permissionRows.map((p) => p.id),
          safeDesc
        ),
      'action'
    );

    if (updated._count.users > 0) {
      invalidateAuthCache();
    }
    await runAfterResponseSafely('roles:updateAdminHr:postWrite', async () => {
      const affected =
        updated._count.users > 0
          ? await prisma.user.findMany({
              where: {
                roleId: updated.id,
                workspaceId: actor.workspaceId,
                status: 'ACTIVE',
                deletedAt: null,
              },
              select: { id: true },
            })
          : [];
      await Promise.all([
        affected.length > 0
          ? NotificationDispatcherService.dispatch({
              workspaceId: actor.workspaceId,
              recipientIds: affected.map((u) => u.id),
              actorId: actor.id,
              category: 'SECURITY',
              eventType: 'SECURITY_ROLE_PERMISSIONS_UPDATED',
              severity: 'WARNING',
              title: `Role permissions updated: ${updated.name}`,
              message: `${actor.name} updated security permissions assigned to role "${updated.name}".`,
              link: '/dashboard/roles',
              targetId: updated.id,
              targetType: 'role',
            })
          : Promise.resolve(),
        recordAuditLog({
          actor,
          action: 'ROLE_PERMISSIONS_UPDATED',
          targetType: 'ROLE',
          targetId: updated.id,
          targetLabel: updated.name,
          metadata: {
            hrPermissions: Array.from(requestedHrKeys),
          },
        }),
      ]);
    });

    return { ok: true, data: serializeRoleDefinition(updated) };
  }

  const forbidden = safePerms.filter((k) =>
    ADMIN_ONLY_PERMISSION_KEYS.has(k)
  );
  if (forbidden.length > 0) {
    return {
      ok: false,
      error: `Non-ADMIN roles cannot obtain ADMIN-only permissions (${forbidden.join(', ')}).`,
    };
  }

  const permissionRows = await findPermissionRowsByKeys(safePerms, false);
  const updated = await measurePerf(
    'roles:updatePermissions',
    () =>
      replaceRolePermissionsInTx(
        safeRoleId,
        permissionRows.map((p) => p.id),
        safeDesc
      ),
    'action'
  );

  if (updated._count.users > 0) {
    invalidateAuthCache();
  }
  await runAfterResponseSafely('roles:updatePermissions:postWrite', async () => {
    const affected =
      updated._count.users > 0
        ? await prisma.user.findMany({
            where: {
              roleId: updated.id,
              workspaceId: actor.workspaceId,
              status: 'ACTIVE',
              deletedAt: null,
            },
            select: { id: true },
          })
        : [];
    await Promise.all([
      affected.length > 0
        ? NotificationDispatcherService.dispatch({
            workspaceId: actor.workspaceId,
            recipientIds: affected.map((u) => u.id),
            actorId: actor.id,
            category: 'SECURITY',
            eventType: 'SECURITY_ROLE_PERMISSIONS_UPDATED',
            severity: 'WARNING',
            title: `Role permissions updated: ${updated.name}`,
            message: `${actor.name} updated workspace permissions assigned to role "${updated.name}".`,
            link: '/dashboard/roles',
            targetId: updated.id,
            targetType: 'role',
          })
        : Promise.resolve(),
      recordAuditLog({
        actor,
        action: 'ROLE_PERMISSIONS_UPDATED',
        targetType: 'ROLE',
        targetId: updated.id,
        targetLabel: updated.name,
        metadata: { permissions: safePerms },
      }),
    ]);
  });

  return { ok: true, data: serializeRoleDefinition(updated) };
}

export async function deleteRoleService(
  actor: AuthUser,
  roleId: string
): Promise<ActionResult> {
  const parsedId = roleIdSchema.safeParse(roleId);
  if (!parsedId.success) {
    return {
      ok: false,
      error: parsedId.error.issues[0]?.message ?? 'Invalid role ID.',
    };
  }

  const safeRoleId = parsedId.data;
  const role = await findRoleWithPermissionsById(safeRoleId);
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

  await measurePerf(
    'roles:delete',
    () => deleteRoleById(safeRoleId),
    'action'
  );

  await runAfterResponseSafely('roles:delete:postWrite', () =>
    recordAuditLog({
      actor,
      action: 'ROLE_DELETED',
      targetType: 'ROLE',
      targetId: role.id,
      targetLabel: role.name,
    })
  );

  return { ok: true, data: undefined };
}
