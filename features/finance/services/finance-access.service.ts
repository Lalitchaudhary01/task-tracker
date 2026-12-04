import { prisma } from '@/lib/prisma';
import { recordAuditLog } from '@/lib/audit';
import { AuthError, type AuthUser } from '@/lib/rbac';
import { DEFAULT_FINANCE_WORKSPACE_ID } from '../constants/navigation';
import type {
  GrantFinanceAccessInput,
  RevokeFinanceAccessInput,
  UpdateFinanceAccessRoleInput,
} from '../schemas/finance-access.schema';
import type {
  FinanceAccessManagementDTO,
  FinanceActivityEventDTO,
  FinanceAuthorizedMemberDTO,
  FinanceRole,
  WorkspaceUserOptionDTO,
} from '../types';

function normalizeFinanceRoleValue(value: string): FinanceRole {
  if (
    value === 'FINANCE_ADMIN' ||
    value === 'FINANCE_EXECUTIVE' ||
    value === 'FINANCE_VIEWER'
  ) {
    return value;
  }
  return 'FINANCE_VIEWER';
}

export async function listAuthorizedFinanceMembers(
  workspaceId = DEFAULT_FINANCE_WORKSPACE_ID,
  activeOnly = false
): Promise<FinanceAuthorizedMemberDTO[]> {
  const rows = await prisma.financeModuleAccess.findMany({
    where: {
      workspaceId,
      ...(activeOnly ? { isActive: true } : {}),
    },
    include: {
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          initials: true,
          avatarColor: true,
          status: true,
          role: { select: { name: true } },
          department: { select: { name: true } },
        },
      },
      grantedBy: {
        select: { name: true },
      },
    },
    orderBy: [{ isActive: 'desc' }, { updatedAt: 'desc' }],
  });

  return rows.map((row) => ({
    id: row.id,
    userId: row.userId,
    name: row.user.name,
    email: row.user.email,
    initials: row.user.initials,
    avatarColor: row.user.avatarColor,
    systemRole: row.user.role.name,
    departmentName: row.user.department.name,
    userStatus: row.user.status,
    financeRole: normalizeFinanceRoleValue(row.financeRole),
    isActive: row.isActive,
    grantedByName: row.grantedBy?.name ?? null,
    grantedAt: row.grantedAt.toISOString(),
    revokedAt: row.revokedAt ? row.revokedAt.toISOString() : null,
    notes: row.notes,
  }));
}

export async function loadFinanceAccessManagementData(
  workspaceId = DEFAULT_FINANCE_WORKSPACE_ID
): Promise<FinanceAccessManagementDTO> {
  const [workspaceSettings, records, users, auditRows] = await Promise.all([
    prisma.workspaceSettings.findUnique({
      where: { id: workspaceId },
      select: { workspaceName: true },
    }),
    listAuthorizedFinanceMembers(workspaceId, false),
    prisma.user.findMany({
      orderBy: { name: 'asc' },
      select: {
        id: true,
        name: true,
        email: true,
        initials: true,
        avatarColor: true,
        roleTitle: true,
        status: true,
        role: { select: { name: true } },
        department: { select: { name: true } },
      },
    }),
    prisma.auditLog.findMany({
      where: { targetType: 'FINANCE_ACCESS' },
      orderBy: { createdAt: 'desc' },
      take: 20,
      select: {
        id: true,
        action: true,
        targetType: true,
        targetLabel: true,
        actorName: true,
        actorEmail: true,
        actorRole: true,
        createdAt: true,
      },
    }),
  ]);

  const eligibleUsers: WorkspaceUserOptionDTO[] = users.map((u) => ({
    id: u.id,
    name: u.name,
    email: u.email,
    initials: u.initials,
    avatarColor: u.avatarColor,
    systemRole: u.role.name,
    departmentName: u.department.name,
    roleTitle: u.roleTitle,
    status: u.status,
  }));

  const recentAuditLogs: FinanceActivityEventDTO[] = auditRows.map((row) => ({
    id: row.id,
    action: row.action,
    targetType: row.targetType,
    targetLabel: row.targetLabel,
    actorName: row.actorName,
    actorEmail: row.actorEmail,
    actorRole: row.actorRole,
    createdAt: row.createdAt.toISOString(),
  }));

  const activeRecords = records.filter((r) => r.isActive);

  return {
    workspaceId,
    workspaceName: workspaceSettings?.workspaceName || 'ArthoVista Workspace',
    records,
    eligibleUsers,
    recentAuditLogs,
    summary: {
      activeCount: activeRecords.length,
      adminCount: activeRecords.filter((r) => r.financeRole === 'FINANCE_ADMIN')
        .length,
      executiveCount: activeRecords.filter(
        (r) => r.financeRole === 'FINANCE_EXECUTIVE'
      ).length,
      viewerCount: activeRecords.filter((r) => r.financeRole === 'FINANCE_VIEWER')
        .length,
      revokedCount: records.filter((r) => !r.isActive).length,
    },
  };
}

export async function grantFinanceAccessForUser(
  actor: AuthUser,
  input: GrantFinanceAccessInput
): Promise<FinanceAuthorizedMemberDTO> {
  const targetUser = await prisma.user.findUnique({
    where: { id: input.userId },
    select: {
      id: true,
      name: true,
      email: true,
      initials: true,
      avatarColor: true,
      status: true,
      role: { select: { name: true } },
      department: { select: { name: true } },
    },
  });

  if (!targetUser) {
    throw new AuthError('Target workspace user was not found.', 404);
  }
  if (targetUser.status !== 'ACTIVE') {
    throw new AuthError(
      'Cannot grant Finance access to an inactive user account.',
      400
    );
  }

  const now = new Date();
  const upserted = await prisma.financeModuleAccess.upsert({
    where: {
      workspaceId_userId: {
        workspaceId: input.workspaceId,
        userId: targetUser.id,
      },
    },
    create: {
      workspaceId: input.workspaceId,
      userId: targetUser.id,
      financeRole: input.financeRole,
      isActive: true,
      grantedById: actor.id,
      grantedAt: now,
      revokedAt: null,
      notes: input.notes || '',
    },
    update: {
      financeRole: input.financeRole,
      isActive: true,
      grantedById: actor.id,
      grantedAt: now,
      revokedAt: null,
      notes: input.notes ?? '',
    },
  });

  await recordAuditLog({
    actor,
    action: 'finance.access.granted',
    targetType: 'FINANCE_ACCESS',
    targetId: upserted.id,
    targetLabel: `${targetUser.name} (${targetUser.email}) -> ${input.financeRole}`,
    metadata: {
      workspaceId: input.workspaceId,
      targetUserId: targetUser.id,
      financeRole: input.financeRole,
      notes: input.notes || '',
    },
  });

  return {
    id: upserted.id,
    userId: targetUser.id,
    name: targetUser.name,
    email: targetUser.email,
    initials: targetUser.initials,
    avatarColor: targetUser.avatarColor,
    systemRole: targetUser.role.name,
    departmentName: targetUser.department.name,
    userStatus: targetUser.status,
    financeRole: input.financeRole,
    isActive: true,
    grantedByName: actor.name,
    grantedAt: upserted.grantedAt.toISOString(),
    revokedAt: null,
    notes: upserted.notes,
  };
}

export async function updateFinanceAccessRoleForUser(
  actor: AuthUser,
  input: UpdateFinanceAccessRoleInput
): Promise<FinanceAuthorizedMemberDTO> {
  const existing = await prisma.financeModuleAccess.findUnique({
    where: {
      workspaceId_userId: {
        workspaceId: input.workspaceId,
        userId: input.userId,
      },
    },
    include: {
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          initials: true,
          avatarColor: true,
          status: true,
          role: { select: { name: true } },
          department: { select: { name: true } },
        },
      },
    },
  });

  if (!existing) {
    throw new AuthError('Finance access record does not exist for this user.', 404);
  }
  if (!existing.isActive) {
    throw new AuthError(
      'Cannot update role for a revoked access record. Grant Finance access again first.',
      400
    );
  }

  const updated = await prisma.financeModuleAccess.update({
    where: { id: existing.id },
    data: {
      financeRole: input.financeRole,
      grantedById: actor.id,
      ...(typeof input.notes === 'string' ? { notes: input.notes } : {}),
    },
  });

  await recordAuditLog({
    actor,
    action: 'finance.access.role_updated',
    targetType: 'FINANCE_ACCESS',
    targetId: updated.id,
    targetLabel: `${existing.user.name} (${existing.financeRole} -> ${input.financeRole})`,
    metadata: {
      workspaceId: input.workspaceId,
      targetUserId: existing.userId,
      previousRole: existing.financeRole,
      newRole: input.financeRole,
    },
  });

  return {
    id: updated.id,
    userId: existing.user.id,
    name: existing.user.name,
    email: existing.user.email,
    initials: existing.user.initials,
    avatarColor: existing.user.avatarColor,
    systemRole: existing.user.role.name,
    departmentName: existing.user.department.name,
    userStatus: existing.user.status,
    financeRole: input.financeRole,
    isActive: updated.isActive,
    grantedByName: actor.name,
    grantedAt: updated.grantedAt.toISOString(),
    revokedAt: updated.revokedAt ? updated.revokedAt.toISOString() : null,
    notes: updated.notes,
  };
}

export async function revokeFinanceAccessForUser(
  actor: AuthUser,
  input: RevokeFinanceAccessInput
): Promise<FinanceAuthorizedMemberDTO> {
  const existing = await prisma.financeModuleAccess.findUnique({
    where: {
      workspaceId_userId: {
        workspaceId: input.workspaceId,
        userId: input.userId,
      },
    },
    include: {
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          initials: true,
          avatarColor: true,
          status: true,
          role: { select: { name: true } },
          department: { select: { name: true } },
        },
      },
      grantedBy: { select: { name: true } },
    },
  });

  if (!existing) {
    throw new AuthError('Finance access record does not exist for this user.', 404);
  }
  if (!existing.isActive) {
    throw new AuthError('Finance access is already revoked for this user.', 400);
  }

  const revokedAt = new Date();
  const updated = await prisma.financeModuleAccess.update({
    where: { id: existing.id },
    data: {
      isActive: false,
      revokedAt,
      ...(input.reason ? { notes: input.reason } : {}),
    },
  });

  await recordAuditLog({
    actor,
    action: 'finance.access.revoked',
    targetType: 'FINANCE_ACCESS',
    targetId: updated.id,
    targetLabel: `${existing.user.name} (${existing.user.email})`,
    metadata: {
      workspaceId: input.workspaceId,
      targetUserId: existing.userId,
      previousRole: existing.financeRole,
      reason: input.reason || '',
    },
  });

  return {
    id: updated.id,
    userId: existing.user.id,
    name: existing.user.name,
    email: existing.user.email,
    initials: existing.user.initials,
    avatarColor: existing.user.avatarColor,
    systemRole: existing.user.role.name,
    departmentName: existing.user.department.name,
    userStatus: existing.user.status,
    financeRole: normalizeFinanceRoleValue(existing.financeRole),
    isActive: false,
    grantedByName: existing.grantedBy?.name ?? null,
    grantedAt: existing.grantedAt.toISOString(),
    revokedAt: revokedAt.toISOString(),
    notes: updated.notes,
  };
}
