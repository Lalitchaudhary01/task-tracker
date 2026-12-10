import { z } from 'zod';
import { recordAuditLog } from '@/lib/audit';
import {
  DEFAULT_ADMIN_PERMISSION_KEYS,
  HR_PERMISSION_KEYS,
  MARKETING_PERMISSION_KEYS,
  PERMISSION_CATALOG,
} from '@/lib/permissions-catalog';
import { prisma } from '@/lib/prisma';
import { invalidateAuthCache, type AuthUser } from '@/lib/rbac';
import { runAfterResponseSafely } from '@/lib/server-after';
import { NotificationDispatcherService } from '@/features/notifications/services';
import type { ActionResult, PermissionKey, RoleDefinition } from '@/types';
import {
  ROLE_DEFINITION_INCLUDE,
  findPermissionRowsByKeys,
  serializeRoleDefinition,
} from '../repositories/role.repository';

export type PortalAccessDomain = 'hr' | 'marketing';

export interface PortalRolePresetSpec {
  key: string;
  roleName: string;
  label: string;
  description: string;
  permissions: PermissionKey[];
}

export interface PortalAccessMemberDTO {
  userId: string;
  name: string;
  email: string;
  initials: string;
  avatarColor: string;
  loginRole: string;
  departmentName: string;
  roleId: string;
  roleName: string;
  isAdminRole: boolean;
  domainPermissions: PermissionKey[];
  hasDomainAccess: boolean;
  grantedByName?: string | null;
  revokedAt?: string | null;
  lastRevokedRoleTarget?: string | null;
}

export interface PortalAccessAuditEventDTO {
  id: string;
  action: string;
  targetLabel: string;
  actorName: string;
  createdAt: string;
}

export interface PortalAccessSummaryDTO {
  activeCount: number;
  adminCount: number;
  managerCount: number;
  executiveCount: number;
  revokedCount: number;
}

export interface PortalAccessManagementDTO {
  domain: PortalAccessDomain;
  presets: PortalRolePresetSpec[];
  domainCatalog: Array<{
    key: PermissionKey;
    label: string;
    description: string;
  }>;
  members: PortalAccessMemberDTO[];
  roles: RoleDefinition[];
  summary: PortalAccessSummaryDTO;
  recentAuditLogs: PortalAccessAuditEventDTO[];
}

export const HR_ACCESS_PRESETS: PortalRolePresetSpec[] = [
  {
    key: 'HR_ADMIN',
    roleName: 'HR_ADMIN',
    label: 'HR Admin (Full HR Portal)',
    description:
      'Full access across employees, departments, teams, HR documents, onboarding, training, and offboarding.',
    permissions: Array.from(
      new Set<PermissionKey>([
        ...HR_PERMISSION_KEYS,
        'projects.view',
        'tasks.view',
        'tasks.update_status',
        'users.view',
      ])
    ),
  },
  {
    key: 'HR_MANAGER',
    roleName: 'HR_MANAGER',
    label: 'HR Manager',
    description:
      'Manages employees, teams, document verification, onboarding programs, and training.',
    permissions: [
      'hr.view',
      'hr.manage_employees',
      'hr.manage_departments',
      'hr.manage_teams',
      'hr.documents.view',
      'hr.documents.upload',
      'hr.documents.verify',
      'hr.offboarding.view',
      'hr.onboarding.view',
      'hr.onboarding.manage',
      'hr.onboarding.assign',
      'hr.training.view',
      'hr.training.manage',
      'hr.training.assign',
      'projects.view',
      'tasks.view',
      'tasks.update_status',
      'users.view',
    ],
  },
  {
    key: 'HR_EXECUTIVE',
    roleName: 'HR_EXECUTIVE',
    label: 'HR Executive (View & Operations)',
    description:
      'Views HR directory, onboarding checklists, training records, and uploads HR documents.',
    permissions: [
      'hr.view',
      'hr.documents.view',
      'hr.documents.upload',
      'hr.onboarding.view',
      'hr.training.view',
      'projects.view',
      'tasks.view',
      'tasks.update_status',
    ],
  },
];

export const MARKETING_ACCESS_PRESETS: PortalRolePresetSpec[] = [
  {
    key: 'MARKETING_ADMIN',
    roleName: 'MARKETING_ADMIN',
    label: 'Marketing Admin (Full Marketing Portal)',
    description:
      'Full access to campaigns, Google & Meta Ads OAuth sync, leads/UTM attribution, budgets, ROI reports, and settings.',
    permissions: Array.from(
      new Set<PermissionKey>([
        ...MARKETING_PERMISSION_KEYS,
        'projects.view',
        'tasks.view',
        'tasks.update_status',
        'analytics.marketing.view',
      ])
    ),
  },
  {
    key: 'MARKETING_MANAGER',
    roleName: 'MARKETING_MANAGER',
    label: 'Campaign Manager',
    description:
      'Manages campaigns, leads & UTM attribution, budgets view, and Marketing exports.',
    permissions: [
      'marketing.portal.view',
      'marketing.campaigns.view',
      'marketing.campaigns.manage',
      'marketing.leads.view',
      'marketing.leads.manage',
      'marketing.budget.view',
      'marketing.reports.view',
      'marketing.reports.export',
      'projects.view',
      'tasks.view',
      'tasks.update_status',
    ],
  },
  {
    key: 'MARKETING_ANALYST',
    roleName: 'MARKETING_ANALYST',
    label: 'Growth & Attribution Analyst',
    description:
      'Read-only campaigns/ROI plus UTM Builder, attribution link updates, and report exports.',
    permissions: [
      'marketing.portal.view',
      'marketing.campaigns.view',
      'marketing.leads.view',
      'marketing.leads.manage',
      'marketing.budget.view',
      'marketing.reports.view',
      'marketing.reports.export',
      'projects.view',
      'tasks.view',
      'tasks.update_status',
    ],
  },
];

export function getPresetsForDomain(
  domain: PortalAccessDomain
): PortalRolePresetSpec[] {
  return domain === 'hr' ? HR_ACCESS_PRESETS : MARKETING_ACCESS_PRESETS;
}

export function getPermissionKeysForDomain(
  domain: PortalAccessDomain
): PermissionKey[] {
  return domain === 'hr' ? HR_PERMISSION_KEYS : MARKETING_PERMISSION_KEYS;
}

export function getPortalAccessQuerySchema() {
  return z.object({ domain: z.enum(['hr', 'marketing']) });
}

export const assignPortalAccessSchema = z.object({
  domain: z.enum(['hr', 'marketing']),
  userId: z.string().trim().min(1).max(80),
  target: z.string().trim().min(1).max(80), // preset:<KEY> or roleId
  notes: z.string().trim().max(300).optional(),
});

export const revokePortalAccessSchema = z.object({
  domain: z.enum(['hr', 'marketing']),
  userId: z.string().trim().min(1).max(80),
  reason: z.string().trim().max(300).optional(),
});

export async function getPortalAccessManagementService(
  actor: AuthUser,
  domain: PortalAccessDomain
): Promise<ActionResult<PortalAccessManagementDTO>> {
  const domainKeys = new Set(getPermissionKeysForDomain(domain));
  const domainCatalog = PERMISSION_CATALOG.filter(
    (p) => p.resource === domain
  ).map((p) => ({
    key: p.key,
    label: p.label,
    description: p.description,
  }));

  const auditTargetType = domain === 'hr' ? 'HR_ACCESS' : 'MARKETING_ACCESS';

  const [users, roles, rawAuditRows] = await Promise.all([
    prisma.user.findMany({
      where: {
        workspaceId: actor.workspaceId,
        status: 'ACTIVE',
        deletedAt: null,
      },
      select: {
        id: true,
        name: true,
        email: true,
        initials: true,
        avatarColor: true,
        loginRole: true,
        department: { select: { name: true } },
        roleId: true,
        role: {
          select: {
            id: true,
            name: true,
            isAdmin: true,
            rolePermissions: {
              select: { permission: { select: { key: true } } },
            },
          },
        },
      },
      orderBy: { name: 'asc' },
    }),
    prisma.role.findMany({
      include: ROLE_DEFINITION_INCLUDE,
      orderBy: [{ isSystem: 'desc' }, { name: 'asc' }],
    }),
    prisma.auditLog.findMany({
      where: {
        OR: [
          { targetType: auditTargetType },
          { action: { in: ['PORTAL_ACCESS_GRANTED', 'PORTAL_ACCESS_REVOKED'] } },
        ],
      },
      orderBy: { createdAt: 'desc' },
      take: 30,
      select: {
        id: true,
        action: true,
        targetId: true,
        targetLabel: true,
        actorName: true,
        metadata: true,
        createdAt: true,
      },
    }),
  ]);

  const parsedAuditLogs = rawAuditRows
    .map((row) => {
      let meta: Record<string, unknown> = {};
      try {
        meta = JSON.parse(row.metadata || '{}') as Record<string, unknown>;
      } catch {
        meta = {};
      }
      return { row, meta };
    })
    .filter(({ meta }) => {
      if (meta.workspaceId && meta.workspaceId !== actor.workspaceId) return false;
      if (meta.domain && meta.domain !== domain) return false;
      return true;
    });

  const latestGrantByUser = new Map<string, string>();
  const latestRevokeByUser = new Map<
    string,
    { revokedAt: string; previousRole: string | null }
  >();
  for (const { row, meta } of parsedAuditLogs) {
    const isGrant =
      row.action.endsWith('.granted') || row.action === 'PORTAL_ACCESS_GRANTED';
    const isRevoke =
      row.action.endsWith('.revoked') || row.action === 'PORTAL_ACCESS_REVOKED';
    if (isGrant && !latestGrantByUser.has(row.targetId)) {
      latestGrantByUser.set(row.targetId, row.actorName);
    }
    if (isRevoke && !latestRevokeByUser.has(row.targetId)) {
      latestRevokeByUser.set(row.targetId, {
        revokedAt: row.createdAt.toISOString(),
        previousRole:
          typeof meta.previousRole === 'string' ? meta.previousRole : null,
      });
    }
  }

  const entryKey: PermissionKey =
    domain === 'hr' ? 'hr.view' : 'marketing.portal.view';

  const members: PortalAccessMemberDTO[] = users.map((u) => {
    const isAdminRole = u.role.isAdmin || u.role.name === 'ADMIN';
    const perms = u.role.rolePermissions.map(
      (rp) => rp.permission.key as PermissionKey
    );
    const domainPermissions =
      domain === 'marketing' && isAdminRole
        ? Array.from(domainKeys)
        : perms.filter((k) => domainKeys.has(k));
    const hasDomainAccess =
      domain === 'marketing'
        ? isAdminRole || domainPermissions.includes(entryKey)
        : domainPermissions.includes(entryKey);

    const revokeInfo = latestRevokeByUser.get(u.id);
    const presets = getPresetsForDomain(domain);
    const matchedPreset = revokeInfo?.previousRole
      ? presets.find((p) => p.roleName === revokeInfo.previousRole)
      : undefined;

    return {
      userId: u.id,
      name: u.name,
      email: u.email,
      initials: u.initials,
      avatarColor: u.avatarColor,
      loginRole: u.loginRole,
      departmentName: u.department.name,
      roleId: u.roleId,
      roleName: u.role.name,
      isAdminRole,
      domainPermissions,
      hasDomainAccess,
      grantedByName: latestGrantByUser.get(u.id) ?? null,
      revokedAt: !hasDomainAccess && revokeInfo ? revokeInfo.revokedAt : null,
      lastRevokedRoleTarget: matchedPreset
        ? `preset:${matchedPreset.key}`
        : presets[presets.length - 1]
          ? `preset:${presets[presets.length - 1].key}`
          : null,
    };
  });

  const activeNonAdminOrOptedIn = members.filter((m) =>
    domain === 'hr' ? m.hasDomainAccess : !m.isAdminRole && m.hasDomainAccess
  );
  const adminRoleName = domain === 'hr' ? 'HR_ADMIN' : 'MARKETING_ADMIN';
  const managerRoleName = domain === 'hr' ? 'HR_MANAGER' : 'MARKETING_MANAGER';

  const summary: PortalAccessSummaryDTO = {
    activeCount: activeNonAdminOrOptedIn.length,
    adminCount: activeNonAdminOrOptedIn.filter(
      (m) => m.roleName === adminRoleName || m.isAdminRole
    ).length,
    managerCount: activeNonAdminOrOptedIn.filter(
      (m) => m.roleName === managerRoleName
    ).length,
    executiveCount: activeNonAdminOrOptedIn.filter(
      (m) =>
        !m.isAdminRole &&
        m.roleName !== adminRoleName &&
        m.roleName !== managerRoleName
    ).length,
    revokedCount: members.filter((m) => !m.hasDomainAccess && Boolean(m.revokedAt))
      .length,
  };

  const recentAuditLogs: PortalAccessAuditEventDTO[] = parsedAuditLogs
    .slice(0, 20)
    .map(({ row }) => ({
      id: row.id,
      action: row.action,
      targetLabel: row.targetLabel,
      actorName: row.actorName,
      createdAt: row.createdAt.toISOString(),
    }));

  return {
    ok: true,
    data: {
      domain,
      presets: getPresetsForDomain(domain),
      domainCatalog,
      members,
      roles: roles.map(serializeRoleDefinition),
      summary,
      recentAuditLogs,
    },
  };
}

export async function assignUserPortalAccessService(
  actor: AuthUser,
  input: {
    domain: PortalAccessDomain;
    userId: string;
    target: string;
    notes?: string;
  }
): Promise<ActionResult<{ userId: string; userName: string; roleName: string }>> {
  const parsed = assignPortalAccessSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: 'Invalid portal access assignment input.' };
  }

  const { domain, userId, target, notes } = parsed.data;
  const targetUser = await prisma.user.findFirst({
    where: {
      id: userId,
      workspaceId: actor.workspaceId,
      status: 'ACTIVE',
      deletedAt: null,
    },
    select: {
      id: true,
      name: true,
      email: true,
      roleId: true,
      role: { select: { name: true, isAdmin: true } },
    },
  });

  if (!targetUser) {
    return { ok: false, error: 'Active workspace user not found.' };
  }
  if (targetUser.role.isAdmin || targetUser.role.name === 'ADMIN') {
    return {
      ok: false,
      error:
        'Workspace ADMIN role assignments cannot be replaced here. Adjust explicit ADMIN permissions in the Role Matrix below.',
    };
  }

  let resolvedRoleId = '';
  let resolvedRoleName = '';

  if (target.startsWith('preset:')) {
    const presetKey = target.slice('preset:'.length);
    const preset = getPresetsForDomain(domain).find((p) => p.key === presetKey);
    if (!preset) {
      return { ok: false, error: 'Selected portal access preset not found.' };
    }

    // Ensure catalog permissions exist before binding RolePermissions
    const existingRole = await prisma.role.findUnique({
      where: { name: preset.roleName },
      select: { id: true, name: true },
    });

    if (existingRole) {
      resolvedRoleId = existingRole.id;
      resolvedRoleName = existingRole.name;
    } else {
      const permRows = await findPermissionRowsByKeys(preset.permissions, false);
      const created = await prisma.$transaction(async (tx) => {
        const role = await tx.role.create({
          data: {
            name: preset.roleName,
            description: preset.description,
            isSystem: false,
            isAdmin: false,
          },
          select: { id: true, name: true },
        });
        if (permRows.length > 0) {
          await tx.rolePermission.createMany({
            data: permRows.map((p) => ({ roleId: role.id, permissionId: p.id })),
            skipDuplicates: true,
          });
        }
        return role;
      });
      resolvedRoleId = created.id;
      resolvedRoleName = created.name;
    }
  } else {
    const role = await prisma.role.findUnique({
      where: { id: target },
      select: { id: true, name: true, isAdmin: true },
    });
    if (!role) {
      return { ok: false, error: 'Selected role not found.' };
    }
    if (role.isAdmin || role.name === 'ADMIN') {
      return {
        ok: false,
        error: 'Cannot elevate a user to ADMIN via Portal Access.',
      };
    }
    resolvedRoleId = role.id;
    resolvedRoleName = role.name;
  }

  await prisma.user.update({
    where: { id: targetUser.id },
    data: { roleId: resolvedRoleId },
  });

  invalidateAuthCache(targetUser.id);

  await runAfterResponseSafely(`portalAccess:assign:${domain}`, async () => {
    const portalLabel = domain === 'hr' ? 'HR Portal' : 'Marketing Portal';
    const link = domain === 'hr' ? '/hr' : '/marketing';
    const targetType = domain === 'hr' ? 'HR_ACCESS' : 'MARKETING_ACCESS';
    await Promise.all([
      recordAuditLog({
        actor,
        action: `${domain}.access.granted`,
        targetType,
        targetId: targetUser.id,
        targetLabel: `${targetUser.name} (${targetUser.email}) → ${resolvedRoleName}`,
        metadata: {
          workspaceId: actor.workspaceId,
          domain,
          previousRole: targetUser.role.name,
          assignedRole: resolvedRoleName,
          ...(notes ? { notes } : {}),
        },
      }),
      NotificationDispatcherService.dispatch({
        workspaceId: actor.workspaceId,
        recipientIds: [targetUser.id],
        actorId: actor.id,
        category: domain === 'hr' ? 'HR' : 'GENERAL',
        eventType: 'PORTAL_ACCESS_GRANTED',
        severity: 'INFO',
        title: `${portalLabel} access updated`,
        message: `${actor.name} assigned you the "${resolvedRoleName}" role for ${portalLabel}.`,
        link,
        targetId: targetUser.id,
        targetType: 'user',
        skipRecipientUserValidation: true,
      }),
    ]);
  });

  return {
    ok: true,
    data: { userId: targetUser.id, userName: targetUser.name, roleName: resolvedRoleName },
  };
}

export async function revokeUserPortalAccessService(
  actor: AuthUser,
  input: { domain: PortalAccessDomain; userId: string; reason?: string }
): Promise<ActionResult> {
  const parsed = revokePortalAccessSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: 'Invalid revoke portal access input.' };
  }

  const targetUser = await prisma.user.findFirst({
    where: {
      id: parsed.data.userId,
      workspaceId: actor.workspaceId,
      status: 'ACTIVE',
      deletedAt: null,
    },
    select: {
      id: true,
      name: true,
      email: true,
      role: { select: { name: true, isAdmin: true } },
    },
  });

  if (!targetUser) {
    return { ok: false, error: 'Active workspace user not found.' };
  }
  if (targetUser.role.isAdmin || targetUser.role.name === 'ADMIN') {
    return {
      ok: false,
      error:
        'Workspace ADMIN users cannot be revoked via portal access. Toggle explicit permissions in the Role Matrix instead.',
    };
  }

  const employeeRole = await prisma.role.findUnique({
    where: { name: 'EMPLOYEE' },
    select: { id: true, name: true },
  });
  if (!employeeRole) {
    return { ok: false, error: 'Base EMPLOYEE role is missing.' };
  }

  await prisma.user.update({
    where: { id: targetUser.id },
    data: { roleId: employeeRole.id },
  });

  invalidateAuthCache(targetUser.id);

  await runAfterResponseSafely(
    `portalAccess:revoke:${parsed.data.domain}`,
    async () => {
      const targetType =
        parsed.data.domain === 'hr' ? 'HR_ACCESS' : 'MARKETING_ACCESS';
      await recordAuditLog({
        actor,
        action: `${parsed.data.domain}.access.revoked`,
        targetType,
        targetId: targetUser.id,
        targetLabel: `${targetUser.name} (${targetUser.email})`,
        metadata: {
          workspaceId: actor.workspaceId,
          domain: parsed.data.domain,
          previousRole: targetUser.role.name,
          revertedToRole: employeeRole.name,
          ...(parsed.data.reason ? { reason: parsed.data.reason } : {}),
        },
      });
    }
  );

  return { ok: true, data: undefined };
}

export function buildUpdatedRoleDomainPermissions(params: {
  currentPermissions: PermissionKey[];
  isAdminRole: boolean;
  domain: PortalAccessDomain;
  toggleKey: PermissionKey;
}): PermissionKey[] {
  const next = new Set(params.currentPermissions);
  if (next.has(params.toggleKey)) {
    next.delete(params.toggleKey);
  } else {
    next.add(params.toggleKey);
  }
  if (params.isAdminRole) {
    for (const defKey of DEFAULT_ADMIN_PERMISSION_KEYS) {
      if (params.domain === 'marketing' && defKey === params.toggleKey) {
        continue;
      }
      if (!defKey.startsWith(`${params.domain}.`)) {
        next.add(defKey);
      }
    }
  }
  return Array.from(next);
}
