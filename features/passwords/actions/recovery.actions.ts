'use server';

import { prisma } from '@/lib/prisma';
import { hashPassword, verifyPassword } from '@/lib/password';
import { getActionErrorMessage, requireAuth } from '@/lib/rbac';
import type { ActionResult } from '@/types';
import {
  completeRecoverySchema,
  createRecoveryKeySchema,
  fetchRecoveryBundleSchema,
  logBackupActivitySchema,
  resetLockedOutVaultSchema,
  revokeRecoveryKeySchema,
  unlockVaultSchema,
} from '../schemas';
import { recordVaultAuditEvent } from '../lib/audit';
import {
  clearVaultTotpChallengeCookie,
  clearZkVaultSessionCookie,
  computeLockoutDurationMs,
} from '../lib/session';
import { revokeOpenTotpChallenges } from '../lib/unlock-helper';
import {
  refreshZkVaultSession,
  resolveVaultWorkspaceId,
  revokeUserVaultDevicesInTx,
} from '../repositories/vault.repository';
import type { VaultRecoveryKeyDTO } from '../types';

export async function verifyVaultReauthAction(
  rawInput: unknown
): Promise<ActionResult<{ verified: boolean; expiresAt: number }>> {
  try {
    const user = await requireAuth();
    const workspaceId = resolveVaultWorkspaceId(user.workspaceId);
    const expiresAt = await refreshZkVaultSession(user.id, workspaceId);
    if (!expiresAt) {
      return { ok: false, error: 'Vault is locked. Please unlock first.' };
    }

    const parsed = unlockVaultSchema.safeParse(rawInput);
    if (!parsed.success) {
      return { ok: false, error: 'Invalid re-authentication credentials.' };
    }

    const account = await prisma.vaultAccount.findUnique({
      where: { userId: user.id },
      select: { unlockProofHash: true },
    });
    if (!account || !verifyPassword(parsed.data.authProof, account.unlockProofHash)) {
      return { ok: false, error: 'Master Password or Secret Key verification failed.' };
    }

    return { ok: true, data: { verified: true, expiresAt } };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Re-authentication failed.'),
    };
  }
}

export async function logBackupActivityAction(
  rawInput: unknown
): Promise<ActionResult> {
  try {
    const user = await requireAuth();
    const workspaceId = resolveVaultWorkspaceId(user.workspaceId);
    const expiresAt = await refreshZkVaultSession(user.id, workspaceId);
    if (!expiresAt) {
      return { ok: false, error: 'Vault is locked.' };
    }

    const parsed = logBackupActivitySchema.safeParse(rawInput);
    if (!parsed.success) {
      return { ok: false, error: 'Invalid backup audit payload.' };
    }

    await recordVaultAuditEvent({
      workspaceId,
      actorId: user.id,
      eventType:
        parsed.data.kind === 'IMPORT_ENCRYPTED'
          ? 'IMPORT_COMPLETED'
          : 'EXPORT_INITIATED',
      metadata: {
        format: parsed.data.kind,
        itemCount: parsed.data.itemCount,
      },
    });

    return { ok: true, data: undefined };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to log backup activity.'),
    };
  }
}

export async function listRecoveryKeysAction(): Promise<
  ActionResult<VaultRecoveryKeyDTO[]>
> {
  try {
    const user = await requireAuth();
    const workspaceId = resolveVaultWorkspaceId(user.workspaceId);
    const expiresAt = await refreshZkVaultSession(user.id, workspaceId);
    if (!expiresAt) {
      return { ok: false, error: 'Vault is locked. Please unlock first.' };
    }

    const rows = await prisma.vaultRecoveryKey.findMany({
      where: { userId: user.id, workspaceId },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });

    return {
      ok: true,
      data: rows.map((r) => ({
        id: r.id,
        label: r.label,
        usedAt: r.usedAt ? r.usedAt.toISOString() : null,
        revokedAt: r.revokedAt ? r.revokedAt.toISOString() : null,
        createdAt: r.createdAt.toISOString(),
      })),
    };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to load recovery keys.'),
    };
  }
}

export async function createRecoveryKeyAction(
  rawInput: unknown
): Promise<ActionResult<{ key: VaultRecoveryKeyDTO; expiresAt: number }>> {
  try {
    const user = await requireAuth();
    const workspaceId = resolveVaultWorkspaceId(user.workspaceId);
    const expiresAt = await refreshZkVaultSession(user.id, workspaceId);
    if (!expiresAt) {
      return { ok: false, error: 'Vault is locked. Please unlock first.' };
    }

    const parsed = createRecoveryKeySchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid recovery key payload.',
      };
    }

    const input = parsed.data;
    const account = await prisma.vaultAccount.findUnique({
      where: { userId: user.id },
      select: { unlockProofHash: true },
    });
    if (!account || !verifyPassword(input.authProof, account.unlockProofHash)) {
      return { ok: false, error: 'Re-authentication failed. Check Master Password and Secret Key.' };
    }

    const created = await prisma.vaultRecoveryKey.create({
      data: {
        userId: user.id,
        workspaceId,
        label: input.label,
        recoverySalt: input.recoverySalt,
        recoveryProofHash: hashPassword(input.recoveryProof),
        encryptedBundle: input.encryptedBundle,
        bundleIv: input.bundleIv,
        bundleTag: input.bundleTag,
      },
    });

    await recordVaultAuditEvent({
      workspaceId,
      actorId: user.id,
      eventType: 'RECOVERY_KEY_CREATED',
      targetId: created.id,
    });

    return {
      ok: true,
      data: {
        key: {
          id: created.id,
          label: created.label,
          usedAt: null,
          revokedAt: null,
          createdAt: created.createdAt.toISOString(),
        },
        expiresAt,
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to create recovery key.'),
    };
  }
}

export async function revokeRecoveryKeyAction(
  rawInput: unknown
): Promise<ActionResult<{ recoveryKeyId: string }>> {
  try {
    const user = await requireAuth();
    const workspaceId = resolveVaultWorkspaceId(user.workspaceId);
    const expiresAt = await refreshZkVaultSession(user.id, workspaceId);
    if (!expiresAt) {
      return { ok: false, error: 'Vault is locked. Please unlock first.' };
    }

    const parsed = revokeRecoveryKeySchema.safeParse(rawInput);
    if (!parsed.success) {
      return { ok: false, error: 'Invalid revoke request.' };
    }

    const existing = await prisma.vaultRecoveryKey.findFirst({
      where: { id: parsed.data.recoveryKeyId, userId: user.id, workspaceId },
    });
    if (!existing) {
      return { ok: false, error: 'Recovery key not found.' };
    }

    await prisma.vaultRecoveryKey.update({
      where: { id: existing.id },
      data: { revokedAt: new Date() },
    });

    await recordVaultAuditEvent({
      workspaceId,
      actorId: user.id,
      eventType: 'RECOVERY_KEY_REVOKED',
      targetId: existing.id,
    });

    return { ok: true, data: { recoveryKeyId: existing.id } };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to revoke recovery key.'),
    };
  }
}

export async function listRecoveryChallengesAction(): Promise<
  ActionResult<Array<{ id: string; label: string; recoverySalt: string }>>
> {
  try {
    const user = await requireAuth();
    const workspaceId = resolveVaultWorkspaceId(user.workspaceId);
    const rows = await prisma.vaultRecoveryKey.findMany({
      where: {
        userId: user.id,
        workspaceId,
        revokedAt: null,
        usedAt: null,
      },
      select: { id: true, label: true, recoverySalt: true },
      orderBy: { createdAt: 'desc' },
    });
    return { ok: true, data: rows };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to load recovery options.'),
    };
  }
}

export async function fetchRecoveryBundleAction(rawInput: unknown): Promise<
  ActionResult<{
    recoveryKeyId: string;
    encryptedBundle: string;
    bundleIv: string;
    bundleTag: string;
  }>
> {
  try {
    const user = await requireAuth();
    const workspaceId = resolveVaultWorkspaceId(user.workspaceId);
    const parsed = fetchRecoveryBundleSchema.safeParse(rawInput);
    if (!parsed.success) {
      return { ok: false, error: 'Invalid recovery request.' };
    }

    const account = await prisma.vaultAccount.findUnique({ where: { userId: user.id } });
    if (!account || account.workspaceId !== workspaceId) {
      return { ok: false, error: 'Vault account not found.' };
    }

    if (account.lockedUntil && account.lockedUntil.getTime() > Date.now()) {
      const secs = Math.ceil((account.lockedUntil.getTime() - Date.now()) / 1000);
      return { ok: false, error: `Rate-limited. Try again in ${secs}s.` };
    }

    const candidates = await prisma.vaultRecoveryKey.findMany({
      where: {
        userId: user.id,
        workspaceId,
        revokedAt: null,
        usedAt: null,
        ...(parsed.data.recoveryKeyId ? { id: parsed.data.recoveryKeyId } : {}),
      },
    });

    const match = candidates.find((c) =>
      verifyPassword(parsed.data.recoveryProof, c.recoveryProofHash)
    );

    if (!match) {
      const nextFailed = account.failedAttempts + 1;
      const lockoutMs = computeLockoutDurationMs(nextFailed);
      await prisma.vaultAccount.update({
        where: { id: account.id },
        data: {
          failedAttempts: nextFailed,
          lockedUntil: lockoutMs ? new Date(Date.now() + lockoutMs) : null,
        },
      });
      return { ok: false, error: 'Invalid Recovery Key.' };
    }

    await recordVaultAuditEvent({
      workspaceId,
      actorId: user.id,
      eventType: 'RECOVERY_INITIATED',
      targetId: match.id,
    });

    return {
      ok: true,
      data: {
        recoveryKeyId: match.id,
        encryptedBundle: match.encryptedBundle,
        bundleIv: match.bundleIv,
        bundleTag: match.bundleTag,
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to verify recovery key.'),
    };
  }
}

export async function completeVaultRecoveryAction(
  rawInput: unknown
): Promise<ActionResult<{ recovered: boolean }>> {
  try {
    const user = await requireAuth();
    const workspaceId = resolveVaultWorkspaceId(user.workspaceId);
    const parsed = completeRecoverySchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid recovery rotation payload.',
      };
    }

    const input = parsed.data;
    const recoveryRow = await prisma.vaultRecoveryKey.findFirst({
      where: {
        id: input.recoveryKeyId,
        userId: user.id,
        workspaceId,
        revokedAt: null,
        usedAt: null,
      },
    });

    if (!recoveryRow || !verifyPassword(input.recoveryProof, recoveryRow.recoveryProofHash)) {
      return { ok: false, error: 'Recovery key verification failed.' };
    }

    await prisma.$transaction(async (tx) => {
      await tx.vaultAccount.update({
        where: { userId: user.id },
        data: {
          kdfSalt: input.newKdfSalt,
          kdfMemoryKiB: input.newKdfMemoryKiB,
          kdfIterations: input.newKdfIterations,
          kdfParallelism: input.newKdfParallelism,
          unlockProofHash: hashPassword(input.newAuthProof),
          publicKey: input.newPublicKey,
          encryptedPrivateKey: input.newEncryptedPrivateKey,
          privateKeyIv: input.newPrivateKeyIv,
          privateKeyTag: input.newPrivateKeyTag,
          failedAttempts: 0,
          lockedUntil: null,
        },
      });

      await Promise.all(
        input.rewrappedVaultEnvelopes.map((env) =>
          tx.vaultKeyEnvelope.updateMany({
            where: { vaultId: env.vaultId, userId: user.id },
            data: {
              wrappedKey: env.wrappedKey,
              keyIv: env.keyIv,
              keyTag: env.keyTag,
              wrappingAlg: env.wrappingAlg,
            },
          })
        )
      );

      await tx.vaultRecoveryKey.update({
        where: { id: recoveryRow.id },
        data: { usedAt: new Date() },
      });

      await revokeUserVaultDevicesInTx(tx, user.id);
    });

    await Promise.all([
      clearZkVaultSessionCookie(),
      clearVaultTotpChallengeCookie(),
      revokeOpenTotpChallenges(user.id, workspaceId),
    ]);

    await recordVaultAuditEvent({
      workspaceId,
      actorId: user.id,
      eventType: 'RECOVERY_COMPLETED',
      targetId: recoveryRow.id,
      metadata: { rotatedVaults: input.rewrappedVaultEnvelopes.length },
    });

    return { ok: true, data: { recovered: true } };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to rotate vault credentials.'),
    };
  }
}

export async function resetLockedOutVaultAction(
  rawInput: unknown
): Promise<ActionResult<{ reset: boolean }>> {
  try {
    const user = await requireAuth();
    const workspaceId = resolveVaultWorkspaceId(user.workspaceId);

    const parsed = resetLockedOutVaultSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error:
          parsed.error.issues[0]?.message ??
          'Type RESET MY VAULT to confirm vault reset.',
      };
    }

    const account = await prisma.vaultAccount.findUnique({
      where: { userId: user.id },
      select: { id: true, workspaceId: true },
    });
    if (!account || account.workspaceId !== workspaceId) {
      return { ok: false, error: 'Vault account not found.' };
    }

    await prisma.$transaction(async (tx) => {
      // Delete user's personal vaults and any solo vaults they created (cascades items, versions, envelopes, shares).
      await tx.vault.deleteMany({
        where: {
          workspaceId,
          createdById: user.id,
          OR: [
            { isPersonal: true },
            { members: { none: { userId: { not: user.id } } } },
          ],
        },
      });

      // Remove membership & wrapped keys from any remaining shared vaults owned/shared with teammates.
      await tx.vaultKeyEnvelope.deleteMany({
        where: { userId: user.id, vault: { workspaceId } },
      });
      await tx.vaultMember.deleteMany({
        where: { userId: user.id, vault: { workspaceId } },
      });
      await tx.vaultShareRecipient.deleteMany({
        where: { userId: user.id, share: { workspaceId } },
      });
      await tx.vaultShare.deleteMany({
        where: { createdById: user.id, workspaceId },
      });

      // Clear recovery keys, trusted devices, migration state, TOTP MFA & challenges, and VaultAccount.
      await tx.vaultRecoveryKey.deleteMany({
        where: { userId: user.id, workspaceId },
      });
      await tx.vaultDevice.deleteMany({
        where: { userId: user.id, workspaceId },
      });
      await tx.vaultTotpChallenge.deleteMany({
        where: { userId: user.id, workspaceId },
      });
      await tx.userTotpRecoveryCode.deleteMany({
        where: { userId: user.id, workspaceId },
      });
      await tx.userTotpSecurity.deleteMany({
        where: { userId: user.id, workspaceId },
      });
      await tx.vaultMigrationState.deleteMany({
        where: { userId: user.id },
      });
      await tx.vaultAccount.delete({
        where: { userId: user.id },
      });
    });

    await Promise.all([
      clearZkVaultSessionCookie(),
      clearVaultTotpChallengeCookie(),
    ]);

    await recordVaultAuditEvent({
      workspaceId,
      actorId: user.id,
      eventType: 'VAULT_RESET',
      targetId: account.id,
      metadata: { reason: 'LOCKED_OUT_START_FRESH' },
    });

    return { ok: true, data: { reset: true } };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to reset zero-knowledge vault.'),
    };
  }
}
