import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import type { PermissionKey, RoleDefinition } from '@/types';

export type RoleDbClient = Prisma.TransactionClient | typeof prisma;

export const ROLE_DEFINITION_INCLUDE = {
  _count: { select: { users: true } },
  rolePermissions: {
    select: { permission: { select: { key: true } } },
  },
} satisfies Prisma.RoleInclude;

export type RoleWithPermissionsRow = Prisma.RoleGetPayload<{
  include: typeof ROLE_DEFINITION_INCLUDE;
}>;

export function serializeRoleDefinition(
  row: RoleWithPermissionsRow
): RoleDefinition {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    isSystem: row.isSystem,
    isAdmin: row.isAdmin,
    userCount: row._count.users,
    permissions: row.rolePermissions.map(
      (rp) => rp.permission.key as PermissionKey
    ),
    createdAt: row.createdAt.toISOString(),
  };
}

export async function findRoleByName(
  name: string,
  db: RoleDbClient = prisma
): Promise<{ id: string } | null> {
  return db.role.findUnique({
    where: { name },
    select: { id: true },
  });
}

export async function findRoleWithPermissionsById(
  id: string,
  db: RoleDbClient = prisma
): Promise<RoleWithPermissionsRow | null> {
  return db.role.findUnique({
    where: { id },
    include: ROLE_DEFINITION_INCLUDE,
  });
}

export async function findPermissionRowsByKeys(
  keys: string[],
  includeAdminOnly: boolean,
  db: RoleDbClient = prisma
): Promise<Array<{ id: string }>> {
  return db.permission.findMany({
    where: {
      key: { in: keys },
      ...(includeAdminOnly ? {} : { isAdminOnly: false }),
    },
    select: { id: true },
  });
}

export async function createRoleWithPermissions(
  data: { name: string; description: string },
  permissionIds: string[],
  db: RoleDbClient = prisma
): Promise<RoleWithPermissionsRow> {
  return db.role.create({
    data: {
      name: data.name,
      description: data.description,
      isSystem: false,
      isAdmin: false,
      rolePermissions: {
        create: permissionIds.map((permissionId) => ({ permissionId })),
      },
    },
    include: ROLE_DEFINITION_INCLUDE,
  });
}

export async function replaceRolePermissionsInTx(
  roleId: string,
  permissionIds: string[],
  description?: string
): Promise<RoleWithPermissionsRow> {
  return prisma.$transaction(async (tx) => {
    await tx.rolePermission.deleteMany({ where: { roleId } });
    if (permissionIds.length > 0) {
      await tx.rolePermission.createMany({
        data: permissionIds.map((permissionId) => ({
          roleId,
          permissionId,
        })),
      });
    }
    if (description !== undefined) {
      return tx.role.update({
        where: { id: roleId },
        data: { description },
        include: ROLE_DEFINITION_INCLUDE,
      });
    }
    return tx.role.findUniqueOrThrow({
      where: { id: roleId },
      include: ROLE_DEFINITION_INCLUDE,
    });
  });
}

export async function deleteRoleById(
  roleId: string,
  db: RoleDbClient = prisma
): Promise<void> {
  await db.role.delete({ where: { id: roleId } });
}
