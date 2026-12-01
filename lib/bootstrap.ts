import { prisma } from '@/lib/prisma';
import {
  PERMISSION_CATALOG,
  SYSTEM_ROLE_SPECS,
} from '@/lib/permissions-catalog';

const DEFAULT_DEPARTMENTS = [
  {
    name: 'Admin',
    description: 'Executive governance, operations, and workspace compliance.',
  },
  {
    name: 'IT',
    description: 'Platform engineering, mobile delivery, QA, and infrastructure.',
  },
  {
    name: 'Marketing',
    description: 'Growth campaigns, SEO, UI/UX design, and brand communications.',
  },
];

let bootstrapPromise: Promise<void> | null = null;

/**
 * Ensures structural RBAC catalog records (3 departments, 20 permissions,
 * 5 system roles with RolePermission mappings, and default WorkspaceSettings)
 * exist in PostgreSQL without inserting any fake/mock workspace data.
 */
export async function ensureSystemCatalog(): Promise<void> {
  if (bootstrapPromise) {
    return bootstrapPromise;
  }

  bootstrapPromise = (async () => {
    try {
      for (const dept of DEFAULT_DEPARTMENTS) {
        await prisma.department.upsert({
          where: { name: dept.name },
          update: {},
          create: dept,
        });
      }

      const permByKey = new Map<string, string>();
      for (const p of PERMISSION_CATALOG) {
        const perm = await prisma.permission.upsert({
          where: { key: p.key },
          update: {
            resource: p.resource,
            action: p.action,
            label: p.label,
            description: p.description,
            isAdminOnly: p.isAdminOnly,
          },
          create: p,
        });
        permByKey.set(perm.key, perm.id);
      }

      for (const spec of SYSTEM_ROLE_SPECS) {
        const role = await prisma.role.upsert({
          where: { name: spec.name },
          update: {
            isSystem: true,
            isAdmin: spec.isAdmin,
          },
          create: {
            name: spec.name,
            description: spec.description,
            isSystem: true,
            isAdmin: spec.isAdmin,
          },
        });

        const existingRps = await prisma.rolePermission.findMany({
          where: { roleId: role.id },
          select: { id: true },
          take: 1,
        });

        if (existingRps.length === 0) {
          for (const key of spec.permissions) {
            const permissionId = permByKey.get(key);
            if (!permissionId) continue;
            await prisma.rolePermission.upsert({
              where: {
                roleId_permissionId: { roleId: role.id, permissionId },
              },
              update: {},
              create: { roleId: role.id, permissionId },
            });
          }
        }
      }

      await prisma.workspaceSettings.upsert({
        where: { id: 'default' },
        update: {},
        create: { id: 'default' },
      });
    } catch (err) {
      bootstrapPromise = null;
      throw err;
    }
  })();

  return bootstrapPromise;
}

export function resetBootstrapCache(): void {
  bootstrapPromise = null;
}
