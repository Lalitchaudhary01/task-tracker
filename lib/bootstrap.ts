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
      const [deptCount, permCount, systemRoleCount, defaultSettings] =
        await Promise.all([
          prisma.department.count({
            where: { name: { in: DEFAULT_DEPARTMENTS.map((d) => d.name) } },
          }),
          prisma.permission.count({
            where: { key: { in: PERMISSION_CATALOG.map((p) => p.key) } },
          }),
          prisma.role.count({
            where: {
              name: { in: SYSTEM_ROLE_SPECS.map((r) => r.name) },
              isSystem: true,
            },
          }),
          prisma.workspaceSettings.findUnique({
            where: { id: 'default' },
            select: { id: true },
          }),
        ]);

      if (
        deptCount >= DEFAULT_DEPARTMENTS.length &&
        permCount >= PERMISSION_CATALOG.length &&
        systemRoleCount >= SYSTEM_ROLE_SPECS.length &&
        Boolean(defaultSettings)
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
