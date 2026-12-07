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
  {
    name: 'Operation',
    description: 'Daily operations, delivery coordination, and workflow execution.',
  },
  {
    name: 'Backend',
    description: 'Server architecture, APIs, databases, and core services.',
  },
  {
    name: 'Finance',
    description: 'Budgets, billing, invoicing, and financial governance.',
  },
];

const globalForBootstrap = globalThis as unknown as {
  __arthovistaBootstrapPromise?: Promise<void> | null;
  __arthovistaCatalogVerified?: boolean;
};

/**
 * Ensures structural RBAC catalog records (3 departments, 20 permissions,
 * 5 system roles with RolePermission mappings, and default WorkspaceSettings)
 * exist in PostgreSQL without inserting any fake/mock workspace data.
 * Uses a fast parallel count check on warm starts / HMR to avoid ~70 sequential round-trips.
 */
export async function ensureSystemCatalog(): Promise<void> {
  if (globalForBootstrap.__arthovistaCatalogVerified) {
    return;
  }

  if (globalForBootstrap.__arthovistaBootstrapPromise) {
    return globalForBootstrap.__arthovistaBootstrapPromise;
  }

  globalForBootstrap.__arthovistaBootstrapPromise = (async () => {
    try {
      // Fast single round-trip verification when catalog is already initialized
      // (avoids acquiring 4 separate pool connections on cold lambdas)
      const deptNames = DEFAULT_DEPARTMENTS.map((d) => d.name);
      const permKeys = PERMISSION_CATALOG.map((p) => p.key);
      const roleNames = SYSTEM_ROLE_SPECS.map((r) => r.name);

      const [catalogCheck] = await prisma.$queryRaw<
        Array<{
          deptCount: number;
          permCount: number;
          systemRoleCount: number;
          hasDefaultSettings: boolean;
        }>
      >`
        SELECT
          (SELECT COUNT(*)::int FROM "Department" WHERE "name" = ANY(${deptNames}::text[])) AS "deptCount",
          (SELECT COUNT(*)::int FROM "Permission" WHERE "key" = ANY(${permKeys}::text[])) AS "permCount",
          (SELECT COUNT(*)::int FROM "Role" WHERE "name" = ANY(${roleNames}::text[]) AND "isSystem" = true) AS "systemRoleCount",
          EXISTS(SELECT 1 FROM "WorkspaceSettings" WHERE "id" = 'default') AS "hasDefaultSettings"
      `;

      if (
        catalogCheck &&
        catalogCheck.deptCount >= DEFAULT_DEPARTMENTS.length &&
        catalogCheck.permCount >= PERMISSION_CATALOG.length &&
        catalogCheck.systemRoleCount >= SYSTEM_ROLE_SPECS.length &&
        catalogCheck.hasDefaultSettings
      ) {
        globalForBootstrap.__arthovistaCatalogVerified = true;
        return;
      }

      // First-time / partial catalog initialization: batch creates in parallel
      await Promise.all([
        prisma.department.createMany({
          data: DEFAULT_DEPARTMENTS,
          skipDuplicates: true,
        }),
        prisma.permission.createMany({
          data: PERMISSION_CATALOG,
          skipDuplicates: true,
        }),
        prisma.workspaceSettings.upsert({
          where: { id: 'default' },
          update: {},
          create: { id: 'default' },
        }),
      ]);

      const allPerms = await prisma.permission.findMany({
        select: { id: true, key: true },
      });
      const permByKey = new Map(allPerms.map((p) => [p.key, p.id]));

      await Promise.all(
        SYSTEM_ROLE_SPECS.map(async (spec) => {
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

          const existingCount = await prisma.rolePermission.count({
            where: { roleId: role.id },
          });

          if (existingCount === 0 || spec.isAdmin) {
            const rpRows = spec.permissions
              .map((key) => permByKey.get(key))
              .filter((pid): pid is string => Boolean(pid))
              .map((permissionId) => ({ roleId: role.id, permissionId }));
            if (rpRows.length > 0) {
              await prisma.rolePermission.createMany({
                data: rpRows,
                skipDuplicates: true,
              });
            }
          }
        })
      );

      globalForBootstrap.__arthovistaCatalogVerified = true;
    } catch (err) {
      globalForBootstrap.__arthovistaBootstrapPromise = null;
      globalForBootstrap.__arthovistaCatalogVerified = false;
      throw err;
    }
  })();

  return globalForBootstrap.__arthovistaBootstrapPromise;
}

export function resetBootstrapCache(): void {
  globalForBootstrap.__arthovistaBootstrapPromise = null;
  globalForBootstrap.__arthovistaCatalogVerified = false;
}
