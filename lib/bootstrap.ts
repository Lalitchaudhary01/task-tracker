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
  {
    name: 'HR',
    description: 'People operations, onboarding, employee documents, training, and compliance.',
  },
  {
    name: 'Other',
    description: 'Cross-functional team members and general workspace operations.',
  },
];

const globalForBootstrap = globalThis as unknown as {
  __arthovistaBootstrapPromise?: Promise<{ hasAnyUsers: boolean }> | null;
  __arthovistaCatalogVerified?: boolean;
};

export function isSystemCatalogVerified(): boolean {
  return Boolean(globalForBootstrap.__arthovistaCatalogVerified);
}

/**
 * Ensures structural RBAC catalog records exist in PostgreSQL in a single
 * round-trip on warm/initialized instances, returning whether at least one
 * User exists so `/login` status checks need zero extra sequential queries.
 */
export async function ensureSystemCatalogWithUserProbe(): Promise<{
  hasAnyUsers: boolean | null;
  executedQuery: boolean;
}> {
  if (globalForBootstrap.__arthovistaCatalogVerified) {
    return { hasAnyUsers: null, executedQuery: false };
  }

  if (globalForBootstrap.__arthovistaBootstrapPromise) {
    const res = await globalForBootstrap.__arthovistaBootstrapPromise;
    return { hasAnyUsers: res.hasAnyUsers, executedQuery: false };
  }

  globalForBootstrap.__arthovistaBootstrapPromise = (async () => {
    try {
      const deptNames = DEFAULT_DEPARTMENTS.map((d) => d.name);
      const permKeys = PERMISSION_CATALOG.map((p) => p.key);
      const roleNames = SYSTEM_ROLE_SPECS.map((r) => r.name);

      const [catalogCheck] = await prisma.$queryRaw<
        Array<{
          deptCount: number;
          permCount: number;
          systemRoleCount: number;
          hasDefaultSettings: boolean;
          hasAnyUsers: boolean;
        }>
      >`
        SELECT
          (SELECT COUNT(*)::int FROM "Department" WHERE "name" = ANY(${deptNames}::text[])) AS "deptCount",
          (SELECT COUNT(*)::int FROM "Permission" WHERE "key" = ANY(${permKeys}::text[])) AS "permCount",
          (SELECT COUNT(*)::int FROM "Role" WHERE "name" = ANY(${roleNames}::text[]) AND "isSystem" = true) AS "systemRoleCount",
          EXISTS(SELECT 1 FROM "WorkspaceSettings" WHERE "id" = 'default') AS "hasDefaultSettings",
          EXISTS(SELECT 1 FROM "User") AS "hasAnyUsers"
      `;

      if (
        catalogCheck &&
        catalogCheck.deptCount >= DEFAULT_DEPARTMENTS.length &&
        catalogCheck.permCount >= PERMISSION_CATALOG.length &&
        catalogCheck.systemRoleCount >= SYSTEM_ROLE_SPECS.length &&
        catalogCheck.hasDefaultSettings
      ) {
        globalForBootstrap.__arthovistaCatalogVerified = true;
        return { hasAnyUsers: Boolean(catalogCheck.hasAnyUsers) };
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

      const hasAnyRow = await prisma.user.findFirst({ select: { id: true } });
      globalForBootstrap.__arthovistaCatalogVerified = true;
      return { hasAnyUsers: Boolean(hasAnyRow) };
    } catch (err) {
      globalForBootstrap.__arthovistaBootstrapPromise = null;
      globalForBootstrap.__arthovistaCatalogVerified = false;
      throw err;
    }
  })();

  const res = await globalForBootstrap.__arthovistaBootstrapPromise;
  return { hasAnyUsers: res.hasAnyUsers, executedQuery: true };
}

export async function ensureSystemCatalog(): Promise<void> {
  await ensureSystemCatalogWithUserProbe();
}

export function resetBootstrapCache(): void {
  globalForBootstrap.__arthovistaBootstrapPromise = null;
  globalForBootstrap.__arthovistaCatalogVerified = false;
}
