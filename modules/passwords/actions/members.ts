'use server';

import { prisma } from '@/lib/prisma';
import { getActionErrorMessage, requireAuth } from '@/lib/rbac';
import type { ActionResult } from '@/types';
import {
  addVaultMemberSchema,
  createSharedVaultSchema,
  removeVaultMemberSchema,
  updateVaultMemberSchema,
} from '../schemas';
import { recordVaultAuditEvent } from '../lib/audit';
import { getZkVaultSessionExpiry, setZkVaultSessionCookie } from '../lib/session';
import type {
  SharedVaultMemberDTO,
  VaultIconName,
  VaultRole,
  VaultSummaryDTO,
  WorkspaceMemberKeyDTO,
} from '../types';

const WORKSPACE_ID = 'default';

async function refreshSessionOrFail(userId: string): Promise<number | null> {
  const existing = await getZkVaultSessionExpiry(userId, WORKSPACE_ID);
  if (!existing) return null;
  const account = await prisma.vaultAccount.findUnique({
    where: { userId },
    select: { inactivityMinutes: true },
  });
  return setZkVaultSessionCookie(
    userId,
    WORKSPACE_ID,
    account?.inactivityMinutes ?? 15
  );
}

export async function getShareableWorkspaceUsersAction(): Promise<
  ActionResult<WorkspaceMemberKeyDTO[]>
> {
  try {
    const user = await requireAuth();
    const expiresAt = await refreshSessionOrFail(user.id);
    if (!expiresAt) {
      return { ok: false, error: 'Vault is locked. Please unlock first.' };
    }

    const users = await prisma.user.findMany({
      where: { status: 'ACTIVE' },
      select: {
        id: true,
        name: true,
        email: true,
        roleTitle: true,
        teamId: true,
        department: { select: { name: true } },
        team: { select: { name: true } },
        vaultAccount: { select: { publicKey: true, workspaceId: true } },
      },
      orderBy: { name: 'asc' },
    });

    return {
      ok: true,
      data: users
        .filter(
          (u) =>
            !u.vaultAccount || u.vaultAccount.workspaceId === WORKSPACE_ID
        )
        .map((u) => ({
          userId: u.id,
          name: u.name,
          email: u.email,
          roleTitle: u.roleTitle,
          department: u.department.name,
          teamId: u.teamId,
          teamName: u.team?.name ?? null,
          publicKey: u.vaultAccount?.publicKey ?? '',
          hasVaultInitialized: Boolean(u.vaultAccount?.publicKey),
        })),
    };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to load workspace members.'),
    };
  }
}

export async function createSharedVaultAction(
  rawInput: unknown
): Promise<ActionResult<{ vault: VaultSummaryDTO; expiresAt: number }>> {
  try {
    const user = await requireAuth();
    const expiresAt = await refreshSessionOrFail(user.id);
    if (!expiresAt) {
      return { ok: false, error: 'Vault is locked. Please unlock first.' };
    }

    const parsed = createSharedVaultSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid shared vault payload.',
      };
    }

    const input = parsed.data;
    const memberIds = input.members
      .map((m) => m.userId)
      .filter((id) => id !== user.id);

    if (memberIds.length > 0) {
      const validUsers = await prisma.user.findMany({
        where: {
          id: { in: memberIds },
          status: 'ACTIVE',
          vaultAccount: { workspaceId: WORKSPACE_ID, publicKey: { not: '' } },
        },
        select: { id: true },
      });
      if (validUsers.length !== memberIds.length) {
        return {
          ok: false,
          error: 'All shared vault members must be active workspace users with initialized vaults.',
        };
      }
    }

    const created = await prisma.$transaction(async (tx) => {
      const vault = await tx.vault.create({
        data: {
          workspaceId: WORKSPACE_ID,
          createdById: user.id,
          name: input.name,
          icon: input.icon,
          type: 'SHARED',
          isPersonal: false,
        },
      });

      const creatorMember = await tx.vaultMember.create({
        data: {
          vaultId: vault.id,
          userId: user.id,
          role: 'MANAGER',
          canCopySecrets: true,
          canDeleteItems: true,
        },
      });

      const creatorEnvelope = await tx.vaultKeyEnvelope.create({
        data: {
          vaultId: vault.id,
          userId: user.id,
          wrappedKey: input.creatorWrappedKey,
          keyIv: '',
          keyTag: '',
          wrappingAlg: input.wrappingAlg,
          keyVersion: 1,
        },
      });

      for (const m of input.members) {
        if (m.userId === user.id) continue;
        await tx.vaultMember.create({
          data: {
            vaultId: vault.id,
            userId: m.userId,
            role: m.role,
            canCopySecrets: m.role === 'VIEWER' ? m.canCopySecrets : true,
            canDeleteItems: m.role === 'MANAGER' ? true : m.role === 'EDITOR' ? m.canDeleteItems : false,
          },
        });
        await tx.vaultKeyEnvelope.create({
          data: {
            vaultId: vault.id,
            userId: m.userId,
            wrappedKey: m.wrappedKey,
            keyIv: '',
            keyTag: '',
            wrappingAlg: 'RSA-OAEP-256',
            keyVersion: 1,
          },
        });
      }

      return { vault, creatorMember, creatorEnvelope };
    });

    await recordVaultAuditEvent({
      workspaceId: WORKSPACE_ID,
      vaultId: created.vault.id,
      actorId: user.id,
      eventType: 'SHARED_VAULT_CREATED',
      targetId: created.vault.id,
      metadata: { memberCount: memberIds.length + 1 },
    });

    return {
      ok: true,
      data: {
        vault: {
          id: created.vault.id,
          name: created.vault.name,
          icon: created.vault.icon as VaultIconName,
          type: 'SHARED',
          isPersonal: false,
          isArchived: false,
          role: 'MANAGER',
          canCopySecrets: true,
          canDeleteItems: true,
          itemCount: 0,
          envelope: {
            vaultId: created.vault.id,
            wrappedKey: created.creatorEnvelope.wrappedKey,
            keyIv: created.creatorEnvelope.keyIv,
            keyTag: created.creatorEnvelope.keyTag,
            wrappingAlg: created.creatorEnvelope.wrappingAlg,
            keyVersion: created.creatorEnvelope.keyVersion,
          },
        },
        expiresAt,
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to create shared vault.'),
    };
  }
}

export async function listVaultMembersAction(
  vaultId: string
): Promise<ActionResult<SharedVaultMemberDTO[]>> {
  try {
    const user = await requireAuth();
    const expiresAt = await refreshSessionOrFail(user.id);
    if (!expiresAt) {
      return { ok: false, error: 'Vault is locked. Please unlock first.' };
    }

    const membership = await prisma.vaultMember.findUnique({
      where: { vaultId_userId: { vaultId, userId: user.id } },
      include: { vault: { select: { workspaceId: true } } },
    });
    if (!membership || membership.vault.workspaceId !== WORKSPACE_ID) {
      return { ok: false, error: 'Forbidden: no access to this vault.' };
    }

    const members = await prisma.vaultMember.findMany({
      where: { vaultId },
      include: {
        user: { select: { id: true, name: true, email: true, roleTitle: true } },
      },
      orderBy: { createdAt: 'asc' },
    });

    return {
      ok: true,
      data: members.map((m) => ({
        id: m.id,
        vaultId: m.vaultId,
        userId: m.userId,
        name: m.user.name,
        email: m.user.email,
        roleTitle: m.user.roleTitle,
        role: m.role as VaultRole,
        canCopySecrets: m.canCopySecrets,
        canDeleteItems: m.canDeleteItems,
        createdAt: m.createdAt.toISOString(),
      })),
    };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to load vault members.'),
    };
  }
}

export async function addVaultMemberAction(
  rawInput: unknown
): Promise<ActionResult<{ member: SharedVaultMemberDTO; expiresAt: number }>> {
  try {
    const user = await requireAuth();
    const expiresAt = await refreshSessionOrFail(user.id);
    if (!expiresAt) {
      return { ok: false, error: 'Vault is locked. Please unlock first.' };
    }

    const parsed = addVaultMemberSchema.safeParse(rawInput);
    if (!parsed.success) {
      return { ok: false, error: 'Invalid member invitation payload.' };
    }

    const input = parsed.data;
    const callerMembership = await prisma.vaultMember.findUnique({
      where: { vaultId_userId: { vaultId: input.vaultId, userId: user.id } },
      include: { vault: { select: { workspaceId: true, isPersonal: true } } },
    });
    if (
      !callerMembership ||
      callerMembership.vault.workspaceId !== WORKSPACE_ID ||
      callerMembership.role !== 'MANAGER'
    ) {
      return { ok: false, error: 'Forbidden: vault manager permission required.' };
    }
    if (callerMembership.vault.isPersonal) {
      return { ok: false, error: 'Cannot add members to a personal vault.' };
    }

    const targetUser = await prisma.user.findUnique({
      where: { id: input.targetUserId },
      select: {
        id: true,
        name: true,
        email: true,
        roleTitle: true,
        status: true,
        vaultAccount: { select: { workspaceId: true, publicKey: true } },
      },
    });
    if (
      !targetUser ||
      targetUser.status !== 'ACTIVE' ||
      targetUser.vaultAccount?.workspaceId !== WORKSPACE_ID ||
      !targetUser.vaultAccount.publicKey
    ) {
      return {
        ok: false,
        error: 'Target user must be active and have an initialized vault.',
      };
    }

    const existing = await prisma.vaultMember.findUnique({
      where: { vaultId_userId: { vaultId: input.vaultId, userId: targetUser.id } },
    });
    if (existing) {
      return { ok: false, error: 'User is already a member of this vault.' };
    }

    const canCopy = input.role === 'VIEWER' ? input.canCopySecrets : true;
    const canDelete =
      input.role === 'MANAGER' ? true : input.role === 'EDITOR' ? input.canDeleteItems : false;

    const createdMember = await prisma.$transaction(async (tx) => {
      const m = await tx.vaultMember.create({
        data: {
          vaultId: input.vaultId,
          userId: targetUser.id,
          role: input.role,
          canCopySecrets: canCopy,
          canDeleteItems: canDelete,
        },
      });
      await tx.vaultKeyEnvelope.upsert({
        where: {
          vaultId_userId_keyVersion: {
            vaultId: input.vaultId,
            userId: targetUser.id,
            keyVersion: 1,
          },
        },
        create: {
          vaultId: input.vaultId,
          userId: targetUser.id,
          wrappedKey: input.wrappedKey,
          keyIv: '',
          keyTag: '',
          wrappingAlg: 'RSA-OAEP-256',
          keyVersion: 1,
        },
        update: {
          wrappedKey: input.wrappedKey,
          wrappingAlg: 'RSA-OAEP-256',
        },
      });
      return m;
    });

    await recordVaultAuditEvent({
      workspaceId: WORKSPACE_ID,
      vaultId: input.vaultId,
      actorId: user.id,
      eventType: 'MEMBER_ADDED',
      targetId: targetUser.id,
      metadata: { role: input.role },
    });

    return {
      ok: true,
      data: {
        member: {
          id: createdMember.id,
          vaultId: createdMember.vaultId,
          userId: targetUser.id,
          name: targetUser.name,
          email: targetUser.email,
          roleTitle: targetUser.roleTitle,
          role: createdMember.role as VaultRole,
          canCopySecrets: createdMember.canCopySecrets,
          canDeleteItems: createdMember.canDeleteItems,
          createdAt: createdMember.createdAt.toISOString(),
        },
        expiresAt,
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to add vault member.'),
    };
  }
}

export async function updateVaultMemberPermissionsAction(
  rawInput: unknown
): Promise<ActionResult<{ expiresAt: number }>> {
  try {
    const user = await requireAuth();
    const expiresAt = await refreshSessionOrFail(user.id);
    if (!expiresAt) {
      return { ok: false, error: 'Vault is locked. Please unlock first.' };
    }

    const parsed = updateVaultMemberSchema.safeParse(rawInput);
    if (!parsed.success) {
      return { ok: false, error: 'Invalid member permission update.' };
    }

    const input = parsed.data;
    const caller = await prisma.vaultMember.findUnique({
      where: { vaultId_userId: { vaultId: input.vaultId, userId: user.id } },
      include: { vault: { select: { workspaceId: true } } },
    });
    if (!caller || caller.vault.workspaceId !== WORKSPACE_ID || caller.role !== 'MANAGER') {
      return { ok: false, error: 'Forbidden: vault manager permission required.' };
    }

    if (input.role !== 'MANAGER') {
      const managersCount = await prisma.vaultMember.count({
        where: { vaultId: input.vaultId, role: 'MANAGER' },
      });
      const targetCurrent = await prisma.vaultMember.findUnique({
        where: { vaultId_userId: { vaultId: input.vaultId, userId: input.targetUserId } },
      });
      if (targetCurrent?.role === 'MANAGER' && managersCount <= 1) {
        return { ok: false, error: 'Vault must retain at least one Manager.' };
      }
    }

    const canCopy = input.role === 'VIEWER' ? input.canCopySecrets : true;
    const canDelete =
      input.role === 'MANAGER' ? true : input.role === 'EDITOR' ? input.canDeleteItems : false;

    await prisma.vaultMember.update({
      where: { vaultId_userId: { vaultId: input.vaultId, userId: input.targetUserId } },
      data: {
        role: input.role,
        canCopySecrets: canCopy,
        canDeleteItems: canDelete,
      },
    });

    await recordVaultAuditEvent({
      workspaceId: WORKSPACE_ID,
      vaultId: input.vaultId,
      actorId: user.id,
      eventType: 'MEMBER_UPDATED',
      targetId: input.targetUserId,
      metadata: { role: input.role, canCopySecrets: canCopy, canDeleteItems: canDelete },
    });

    return { ok: true, data: { expiresAt } };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to update member permissions.'),
    };
  }
}

export async function removeVaultMemberAction(
  rawInput: unknown
): Promise<ActionResult<{ expiresAt: number }>> {
  try {
    const user = await requireAuth();
    const expiresAt = await refreshSessionOrFail(user.id);
    if (!expiresAt) {
      return { ok: false, error: 'Vault is locked. Please unlock first.' };
    }

    const parsed = removeVaultMemberSchema.safeParse(rawInput);
    if (!parsed.success) {
      return { ok: false, error: 'Invalid remove member request.' };
    }

    const { vaultId, targetUserId } = parsed.data;
    const caller = await prisma.vaultMember.findUnique({
      where: { vaultId_userId: { vaultId, userId: user.id } },
      include: { vault: { select: { workspaceId: true } } },
    });
    if (!caller || caller.vault.workspaceId !== WORKSPACE_ID || caller.role !== 'MANAGER') {
      return { ok: false, error: 'Forbidden: vault manager permission required.' };
    }

    const target = await prisma.vaultMember.findUnique({
      where: { vaultId_userId: { vaultId, userId: targetUserId } },
    });
    if (!target) {
      return { ok: false, error: 'Member not found.' };
    }
    if (target.role === 'MANAGER') {
      const managersCount = await prisma.vaultMember.count({
        where: { vaultId, role: 'MANAGER' },
      });
      if (managersCount <= 1) {
        return { ok: false, error: 'Cannot remove the last Manager of the vault.' };
      }
    }

    await prisma.$transaction([
      prisma.vaultMember.delete({
        where: { vaultId_userId: { vaultId, userId: targetUserId } },
      }),
      prisma.vaultKeyEnvelope.deleteMany({
        where: { vaultId, userId: targetUserId },
      }),
    ]);

    await recordVaultAuditEvent({
      workspaceId: WORKSPACE_ID,
      vaultId,
      actorId: user.id,
      eventType: 'MEMBER_REMOVED',
      targetId: targetUserId,
    });

    return { ok: true, data: { expiresAt } };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to remove vault member.'),
    };
  }
}
