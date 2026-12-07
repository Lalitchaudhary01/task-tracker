'use server';

import { prisma } from '@/lib/prisma';
import { hashPassword } from '@/lib/password';
import { measurePerf } from '@/lib/perf';
import { getActionErrorMessage, requireAuth } from '@/lib/rbac';
import type { ActionResult } from '@/types';
import {
  archiveVaultSchema,
  auditQuerySchema,
  createVaultSchema,
  deleteVaultSchema,
  initializeVaultSchema,
  registerPublicKeySchema,
  unlockVaultSchema,
  updateVaultSchema,
  updateVaultSettingsSchema,
} from '../schemas';
import { recordVaultAuditEvent } from '../lib/audit';
import {
  clearVaultTotpChallengeCookie,
  clearZkVaultSessionCookie,
  getVerifiedVaultTotpChallengeCookie,
  getZkVaultSessionExpiry,
  setVaultTotpChallengeCookie,
  setZkVaultSessionCookie,
} from '../lib/session';
import {
  inspectTotpEncryptionConfig,
  TOTP_CHALLENGE_TTL_SECONDS,
} from '../lib/totp-server';
import {
  beginMandatoryEnrollmentChallengeService,
  processVaultUnlockService,
} from '../lib/totp-service';
import { revokeOpenTotpChallenges } from '../lib/unlock-helper';
import type {
  InitializeVaultResultDTO,
  UnlockVaultResultDTO,
  VaultAuditEventDTO,
  VaultBootstrapInfo,
  VaultIconName,
  VaultRole,
  VaultSummaryDTO,
} from '../types';

const WORKSPACE_ID = 'default';

interface ConsolidatedVaultBootstrapRow {
  kdfSalt: string | null;
  kdfMemoryKiB: number | null;
  kdfIterations: number | null;
  kdfParallelism: number | null;
  keyVersion: number | null;
  publicKey: string | null;
  encryptedPrivateKey: string | null;
  privateKeyIv: string | null;
  privateKeyTag: string | null;
  failedAttempts: number | null;
  lockedUntil: Date | string | null;
  inactivityMinutes: number | null;
  legacyTotalCount: number;
  legacyUnmigratedCount: number;
  migrationStatus: string | null;
  migrationCompletedAt: Date | string | null;
  totpEnabled: boolean | null;
  totpWorkspaceId: string | null;
}

export async function getVaultBootstrapAction(): Promise<ActionResult<VaultBootstrapInfo>> {
  let authDurationMs = 0;
  let queryDurationMs = 0;
  return measurePerf(
    'vault:bootstrap',
    async () => {
      try {
        const authStart = performance.now();
        const user = await requireAuth();
        authDurationMs = performance.now() - authStart;

        const workspaceId = user.workspaceId || WORKSPACE_ID;
        const qStart = performance.now();
        const [row] = await prisma.$queryRaw<ConsolidatedVaultBootstrapRow[]>`
          SELECT
            va."kdfSalt",
            va."kdfMemoryKiB",
            va."kdfIterations",
            va."kdfParallelism",
            va."keyVersion",
            va."publicKey",
            va."encryptedPrivateKey",
            va."privateKeyIv",
            va."privateKeyTag",
            va."failedAttempts",
            va."lockedUntil",
            va."inactivityMinutes",
            (SELECT COUNT(*)::int FROM "PasswordEntry" pe WHERE pe."userId" = ${user.id}) AS "legacyTotalCount",
            (SELECT COUNT(*)::int FROM "PasswordEntry" pe WHERE pe."userId" = ${user.id} AND pe."migratedAt" IS NULL) AS "legacyUnmigratedCount",
            vms."status" AS "migrationStatus",
            vms."completedAt" AS "migrationCompletedAt",
            uts."isEnabled" AS "totpEnabled",
            uts."workspaceId" AS "totpWorkspaceId"
          FROM (SELECT ${user.id}::text AS "uid") target
          LEFT JOIN "VaultAccount" va ON va."userId" = target."uid"
          LEFT JOIN "VaultMigrationState" vms ON vms."userId" = target."uid"
          LEFT JOIN "UserTotpSecurity" uts ON uts."userId" = target."uid"
          LIMIT 1
        `;
        queryDurationMs = performance.now() - qStart;

        const hasAccount = Boolean(row?.kdfSalt);
        const legacyTotalCount = Number(row?.legacyTotalCount ?? 0);
        const legacyUnmigratedCount = Number(row?.legacyUnmigratedCount ?? 0);
        const lockedUntilIso =
          row?.lockedUntil instanceof Date
            ? row.lockedUntil.toISOString()
            : row?.lockedUntil
              ? new Date(row.lockedUntil).toISOString()
              : null;
        const migrationCompletedIso =
          row?.migrationCompletedAt instanceof Date
            ? row.migrationCompletedAt.toISOString()
            : row?.migrationCompletedAt
              ? new Date(row.migrationCompletedAt).toISOString()
              : null;

        const encConfig = inspectTotpEncryptionConfig();

        return {
          ok: true,
          data: {
            initialized: hasAccount,
            kdfParams: hasAccount
              ? {
                  algorithm: 'argon2id',
                  salt: row!.kdfSalt!,
                  memoryKiB: Number(row!.kdfMemoryKiB),
                  iterations: Number(row!.kdfIterations),
                  parallelism: Number(row!.kdfParallelism),
                  keyVersion: Number(row!.keyVersion),
                }
              : null,
            hasKeyPair: Boolean(row?.publicKey && row?.encryptedPrivateKey),
            encryptedPrivateKey: row?.encryptedPrivateKey ?? '',
            privateKeyIv: row?.privateKeyIv ?? '',
            privateKeyTag: row?.privateKeyTag ?? '',
            failedAttempts: Number(row?.failedAttempts ?? 0),
            lockedUntil: lockedUntilIso,
            inactivityMinutes: Number(row?.inactivityMinutes ?? 15),
            legacyUnmigratedCount,
            legacyTotalCount,
            migrationStatus:
              (row?.migrationStatus as VaultBootstrapInfo['migrationStatus']) ??
              (legacyUnmigratedCount > 0 ? 'PENDING' : 'NONE'),
            migrationCompletedAt: migrationCompletedIso,
            totpEnabled: Boolean(
              row?.totpEnabled && row?.totpWorkspaceId === workspaceId
            ),
            totpConfigured: encConfig.configured,
          },
        };
      } catch (err) {
        return {
          ok: false,
          error: getActionErrorMessage(err, 'Failed to load vault configuration.'),
        };
      }
    },
    'action',
    () => ({
      route: '/dashboard/passwords',
      authVerificationDurationMs: authDurationMs,
      queryDurationMs,
      queryCount: 1,
    })
  );
}

export async function initializeVaultAction(
  rawInput: unknown
): Promise<ActionResult<InitializeVaultResultDTO>> {
  try {
    const user = await requireAuth();
    const workspaceId = user.workspaceId || WORKSPACE_ID;
    const parsed = initializeVaultSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid vault setup payload.',
      };
    }

    const existing = await prisma.vaultAccount.findUnique({ where: { userId: user.id } });
    if (existing) {
      return { ok: false, error: 'Zero-knowledge vault is already initialized for this account.' };
    }

    const input = parsed.data;
    const hasKeyPairInput = Boolean(
      input.publicKey &&
        input.encryptedPrivateKey &&
        input.privateKeyIv &&
        input.privateKeyTag
    );
    const inactivityMinutes = input.inactivityMinutes ?? 15;
    const unlockProofHash = hashPassword(input.authProof);

    const encConfig = inspectTotpEncryptionConfig();
    if (!encConfig.configured) {
      return {
        ok: false,
        error:
          encConfig.reason ||
          'Authenticator MFA configuration is missing on the server (TOTP_ENCRYPTION_KEY).',
      };
    }

    const created = await prisma.$transaction(async (tx) => {
      await tx.vaultAccount.create({
        data: {
          userId: user.id,
          workspaceId,
          kdfAlgorithm: 'argon2id',
          kdfSalt: input.kdfSalt,
          kdfMemoryKiB: input.kdfMemoryKiB,
          kdfIterations: input.kdfIterations,
          kdfParallelism: input.kdfParallelism,
          keyVersion: 1,
          unlockProofHash,
          inactivityMinutes,
          ...(hasKeyPairInput
            ? {
                publicKey: input.publicKey!,
                encryptedPrivateKey: input.encryptedPrivateKey!,
                privateKeyIv: input.privateKeyIv!,
                privateKeyTag: input.privateKeyTag!,
              }
            : {}),
        },
      });

      const vault = await tx.vault.create({
        data: {
          ...(input.personalVaultId ? { id: input.personalVaultId } : {}),
          workspaceId,
          createdById: user.id,
          name: 'Personal Vault',
          icon: 'shield',
          type: 'PERSONAL',
          isPersonal: true,
        },
      });

      const membership = await tx.vaultMember.create({
        data: {
          vaultId: vault.id,
          userId: user.id,
          role: 'MANAGER',
          canCopySecrets: true,
          canDeleteItems: true,
        },
      });

      const envelope = await tx.vaultKeyEnvelope.create({
        data: {
          vaultId: vault.id,
          userId: user.id,
          wrappedKey: input.wrappedKey,
          keyIv: input.keyIv,
          keyTag: input.keyTag,
          wrappingAlg: 'A256GCM',
          keyVersion: 1,
        },
      });

      const recoveryKeyRow = input.initialRecoveryKey
        ? await tx.vaultRecoveryKey.create({
            data: {
              userId: user.id,
              workspaceId,
              label: input.initialRecoveryKey.label,
              recoverySalt: input.initialRecoveryKey.recoverySalt,
              recoveryProofHash: hashPassword(input.initialRecoveryKey.recoveryProof),
              encryptedBundle: input.initialRecoveryKey.encryptedBundle,
              bundleIv: input.initialRecoveryKey.bundleIv,
              bundleTag: input.initialRecoveryKey.bundleTag,
            },
          })
        : null;

      return { vault, membership, envelope, recoveryKeyRow };
    });

    // Never issue an unlocked session cookie before mandatory Authenticator MFA enrollment completes.
    await clearZkVaultSessionCookie();

    await recordVaultAuditEvent({
      workspaceId,
      vaultId: created.vault.id,
      actorId: user.id,
      eventType: 'VAULT_INITIALIZED',
      targetId: created.vault.id,
      metadata: { kdfAlgorithm: 'argon2id', memoryKiB: input.kdfMemoryKiB },
    });

    if (created.recoveryKeyRow) {
      await recordVaultAuditEvent({
        workspaceId,
        actorId: user.id,
        eventType: 'RECOVERY_KEY_CREATED',
        targetId: created.recoveryKeyRow.id,
      });
    }

    if (hasKeyPairInput) {
      await recordVaultAuditEvent({
        workspaceId,
        actorId: user.id,
        eventType: 'KEYPAIR_REGISTERED',
      });
    }

    const enrollGate = await beginMandatoryEnrollmentChallengeService({
      userId: user.id,
      userEmail: user.email,
      workspaceId,
      tokenVersion: user.tokenVersion,
    });

    if (!enrollGate.ok) {
      return { ok: false, error: enrollGate.error };
    }

    const challengeExpiresAt = await setVaultTotpChallengeCookie({
      challengeId: enrollGate.data.challengeId,
      userId: user.id,
      workspaceId,
      tokenVersion: user.tokenVersion,
      challengeNonce: enrollGate.data.challengeNonce,
      purpose: 'ENROLL_OTP',
      ttlSeconds: 600,
    });

    return {
      ok: true,
      data: {
        vault: {
          id: created.vault.id,
          name: created.vault.name,
          icon: created.vault.icon as VaultIconName,
          type: 'PERSONAL',
          isPersonal: true,
          isArchived: false,
          role: created.membership.role as VaultRole,
          canCopySecrets: created.membership.canCopySecrets,
          canDeleteItems: created.membership.canDeleteItems,
          itemCount: 0,
          envelope: {
            vaultId: created.vault.id,
            wrappedKey: created.envelope.wrappedKey,
            keyIv: created.envelope.keyIv,
            keyTag: created.envelope.keyTag,
            wrappingAlg: created.envelope.wrappingAlg,
            keyVersion: created.envelope.keyVersion,
          },
        },
        enrollmentRequired: true,
        challengeExpiresAt,
        setup: enrollGate.data.setup,
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to initialize vault.'),
    };
  }
}

export async function unlockVaultAction(
  rawInput: unknown
): Promise<ActionResult<UnlockVaultResultDTO>> {
  try {
    const user = await requireAuth();
    const workspaceId = user.workspaceId || WORKSPACE_ID;
    const parsed = unlockVaultSchema.safeParse(rawInput);
    if (!parsed.success) {
      return { ok: false, error: 'Invalid unlock credentials.' };
    }

    const gate = await processVaultUnlockService({
      userId: user.id,
      workspaceId,
      tokenVersion: user.tokenVersion,
      authProof: parsed.data.authProof,
      userEmail: user.email,
    });

    if (!gate.ok) {
      return { ok: false, error: gate.error };
    }

    // Strictly clear any existing/stale vault unlock cookie before issuing challenge or enrollment gate.
    await clearZkVaultSessionCookie();

    if (gate.data.mode === 'TOTP_CHALLENGE') {
      const challengeExpiresAt = await setVaultTotpChallengeCookie({
        challengeId: gate.data.challengeId,
        userId: user.id,
        workspaceId,
        tokenVersion: user.tokenVersion,
        challengeNonce: gate.data.challengeNonce,
        purpose: 'LOGIN_OTP',
        ttlSeconds: TOTP_CHALLENGE_TTL_SECONDS,
      });

      return {
        ok: true,
        data: {
          totpRequired: true,
          enrollmentRequired: false,
          challengeExpiresAt,
        },
      };
    }

    const challengeExpiresAt = await setVaultTotpChallengeCookie({
      challengeId: gate.data.challengeId,
      userId: user.id,
      workspaceId,
      tokenVersion: user.tokenVersion,
      challengeNonce: gate.data.challengeNonce,
      purpose: 'ENROLL_OTP',
      ttlSeconds: 600,
    });

    return {
      ok: true,
      data: {
        totpRequired: false,
        enrollmentRequired: true,
        challengeExpiresAt,
        setup: gate.data.setup,
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to unlock vault.'),
    };
  }
}

export async function registerUserKeyPairAction(
  rawInput: unknown
): Promise<ActionResult<{ registered: boolean }>> {
  try {
    const user = await requireAuth();
    const workspaceId = user.workspaceId || WORKSPACE_ID;
    const [sessionExp, enrollCookie] = await Promise.all([
      getZkVaultSessionExpiry(user.id, workspaceId),
      getVerifiedVaultTotpChallengeCookie(
        user.id,
        workspaceId,
        user.tokenVersion,
        'ENROLL_OTP'
      ),
    ]);
    if (!sessionExp && !enrollCookie) {
      return { ok: false, error: 'Vault must be unlocked to register key pair.' };
    }

    const parsed = registerPublicKeySchema.safeParse(rawInput);
    if (!parsed.success) {
      return { ok: false, error: 'Invalid public/private key pair payload.' };
    }

    const account = await prisma.vaultAccount.findUnique({
      where: { userId: user.id },
      select: { id: true, publicKey: true },
    });
    if (!account) {
      return { ok: false, error: 'Vault account not found.' };
    }
    if (account.publicKey) {
      return { ok: true, data: { registered: true } };
    }

    await prisma.vaultAccount.update({
      where: { id: account.id },
      data: {
        publicKey: parsed.data.publicKey,
        encryptedPrivateKey: parsed.data.encryptedPrivateKey,
        privateKeyIv: parsed.data.privateKeyIv,
        privateKeyTag: parsed.data.privateKeyTag,
      },
    });

    await recordVaultAuditEvent({
      workspaceId,
      actorId: user.id,
      eventType: 'KEYPAIR_REGISTERED',
    });

    return { ok: true, data: { registered: true } };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to register user key pair.'),
    };
  }
}

export async function createVaultAction(
  rawInput: unknown
): Promise<ActionResult<{ vault: VaultSummaryDTO; expiresAt: number }>> {
  try {
    const user = await requireAuth();
    const workspaceId = user.workspaceId || WORKSPACE_ID;
    const sessionExp = await getZkVaultSessionExpiry(user.id, workspaceId);
    if (!sessionExp) {
      return { ok: false, error: 'Vault is locked. Please unlock first.' };
    }

    const parsed = createVaultSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid vault details.',
      };
    }

    const input = parsed.data;
    const created = await prisma.$transaction(async (tx) => {
      const vault = await tx.vault.create({
        data: {
          workspaceId,
          createdById: user.id,
          name: input.name,
          icon: input.icon,
          type: 'PERSONAL',
          isPersonal: false,
        },
      });

      const membership = await tx.vaultMember.create({
        data: {
          vaultId: vault.id,
          userId: user.id,
          role: 'MANAGER',
          canCopySecrets: true,
          canDeleteItems: true,
        },
      });

      const envelope = await tx.vaultKeyEnvelope.create({
        data: {
          vaultId: vault.id,
          userId: user.id,
          wrappedKey: input.wrappedKey,
          keyIv: input.keyIv,
          keyTag: input.keyTag,
          wrappingAlg: input.wrappingAlg,
          keyVersion: 1,
        },
      });

      return { vault, membership, envelope };
    });

    const account = await prisma.vaultAccount.findUnique({
      where: { userId: user.id },
      select: { inactivityMinutes: true },
    });
    const expiresAt = await setZkVaultSessionCookie(
      user.id,
      workspaceId,
      account?.inactivityMinutes ?? 15
    );

    await recordVaultAuditEvent({
      workspaceId,
      vaultId: created.vault.id,
      actorId: user.id,
      eventType: 'VAULT_CREATED',
      targetId: created.vault.id,
      metadata: { icon: created.vault.icon },
    });

    return {
      ok: true,
      data: {
        vault: {
          id: created.vault.id,
          name: created.vault.name,
          icon: created.vault.icon as VaultIconName,
          type: 'PERSONAL',
          isPersonal: false,
          isArchived: false,
          role: created.membership.role as VaultRole,
          canCopySecrets: created.membership.canCopySecrets,
          canDeleteItems: created.membership.canDeleteItems,
          itemCount: 0,
          envelope: {
            vaultId: created.vault.id,
            wrappedKey: created.envelope.wrappedKey,
            keyIv: created.envelope.keyIv,
            keyTag: created.envelope.keyTag,
            wrappingAlg: created.envelope.wrappingAlg,
            keyVersion: created.envelope.keyVersion,
          },
        },
        expiresAt,
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to create vault.'),
    };
  }
}

export async function updateVaultAction(
  rawInput: unknown
): Promise<ActionResult<{ vaultId: string; name: string; icon: VaultIconName; expiresAt: number }>> {
  try {
    const user = await requireAuth();
    const workspaceId = user.workspaceId || WORKSPACE_ID;
    const sessionExp = await getZkVaultSessionExpiry(user.id, workspaceId);
    if (!sessionExp) {
      return { ok: false, error: 'Vault is locked. Please unlock first.' };
    }

    const parsed = updateVaultSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid vault update.',
      };
    }

    const { vaultId, name, icon } = parsed.data;
    const membership = await prisma.vaultMember.findUnique({
      where: { vaultId_userId: { vaultId, userId: user.id } },
      include: { vault: { select: { id: true, workspaceId: true } } },
    });

    if (
      !membership ||
      membership.vault.workspaceId !== workspaceId ||
      membership.role !== 'MANAGER'
    ) {
      return { ok: false, error: 'Forbidden: vault manager permission required.' };
    }

    await prisma.vault.update({
      where: { id: vaultId },
      data: { name, icon },
    });

    const account = await prisma.vaultAccount.findUnique({
      where: { userId: user.id },
      select: { inactivityMinutes: true },
    });
    const expiresAt = await setZkVaultSessionCookie(
      user.id,
      workspaceId,
      account?.inactivityMinutes ?? 15
    );

    await recordVaultAuditEvent({
      workspaceId,
      vaultId,
      actorId: user.id,
      eventType: 'VAULT_UPDATED',
      targetId: vaultId,
      metadata: { icon },
    });

    return { ok: true, data: { vaultId, name, icon, expiresAt } };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to update vault.'),
    };
  }
}

export async function archiveVaultAction(
  rawInput: unknown
): Promise<ActionResult<{ vaultId: string; archived: boolean; expiresAt: number }>> {
  try {
    const user = await requireAuth();
    const workspaceId = user.workspaceId || WORKSPACE_ID;
    const sessionExp = await getZkVaultSessionExpiry(user.id, workspaceId);
    if (!sessionExp) {
      return { ok: false, error: 'Vault is locked. Please unlock first.' };
    }

    const parsed = archiveVaultSchema.safeParse(rawInput);
    if (!parsed.success) {
      return { ok: false, error: 'Invalid archive request.' };
    }

    const { vaultId, archived } = parsed.data;
    const membership = await prisma.vaultMember.findUnique({
      where: { vaultId_userId: { vaultId, userId: user.id } },
      include: { vault: { select: { id: true, workspaceId: true, isPersonal: true } } },
    });

    if (
      !membership ||
      membership.vault.workspaceId !== workspaceId ||
      membership.role !== 'MANAGER'
    ) {
      return { ok: false, error: 'Forbidden: vault manager permission required.' };
    }

    if (membership.vault.isPersonal && archived) {
      return { ok: false, error: 'Primary Personal Vault cannot be archived.' };
    }

    await prisma.vault.update({
      where: { id: vaultId },
      data: { isArchived: archived },
    });

    const account = await prisma.vaultAccount.findUnique({
      where: { userId: user.id },
      select: { inactivityMinutes: true },
    });
    const expiresAt = await setZkVaultSessionCookie(
      user.id,
      workspaceId,
      account?.inactivityMinutes ?? 15
    );

    await recordVaultAuditEvent({
      workspaceId,
      vaultId,
      actorId: user.id,
      eventType: archived ? 'VAULT_ARCHIVED' : 'VAULT_UNARCHIVED',
      targetId: vaultId,
    });

    return { ok: true, data: { vaultId, archived, expiresAt } };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to update vault archive status.'),
    };
  }
}

export async function deleteVaultAction(
  rawInput: unknown
): Promise<ActionResult<{ vaultId: string; expiresAt: number }>> {
  try {
    const user = await requireAuth();
    const workspaceId = user.workspaceId || WORKSPACE_ID;
    const sessionExp = await getZkVaultSessionExpiry(user.id, workspaceId);
    if (!sessionExp) {
      return { ok: false, error: 'Vault is locked. Please unlock first.' };
    }

    const parsed = deleteVaultSchema.safeParse(rawInput);
    if (!parsed.success) {
      return { ok: false, error: 'Invalid delete vault request.' };
    }

    const { vaultId } = parsed.data;
    const membership = await prisma.vaultMember.findUnique({
      where: { vaultId_userId: { vaultId, userId: user.id } },
      include: { vault: { select: { id: true, workspaceId: true, isPersonal: true } } },
    });

    if (
      !membership ||
      membership.vault.workspaceId !== workspaceId ||
      membership.role !== 'MANAGER'
    ) {
      return { ok: false, error: 'Forbidden: vault manager permission required.' };
    }

    if (membership.vault.isPersonal) {
      return { ok: false, error: 'Primary Personal Vault cannot be deleted.' };
    }

    await prisma.vault.delete({ where: { id: vaultId } });

    const account = await prisma.vaultAccount.findUnique({
      where: { userId: user.id },
      select: { inactivityMinutes: true },
    });
    const expiresAt = await setZkVaultSessionCookie(
      user.id,
      workspaceId,
      account?.inactivityMinutes ?? 15
    );

    await recordVaultAuditEvent({
      workspaceId,
      actorId: user.id,
      eventType: 'VAULT_DELETED',
      targetId: vaultId,
    });

    return { ok: true, data: { vaultId, expiresAt } };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to delete vault.'),
    };
  }
}

export async function lockVaultAction(): Promise<ActionResult> {
  try {
    const user = await requireAuth();
    const workspaceId = user.workspaceId || WORKSPACE_ID;
    await Promise.all([
      clearZkVaultSessionCookie(),
      clearVaultTotpChallengeCookie(),
      revokeOpenTotpChallenges(user.id, workspaceId),
    ]);
    await recordVaultAuditEvent({
      workspaceId,
      actorId: user.id,
      eventType: 'VAULT_LOCKED',
    });
    return { ok: true, data: undefined };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to lock vault.'),
    };
  }
}

export async function updateVaultInactivityAction(
  rawInput: unknown
): Promise<ActionResult<{ inactivityMinutes: number; expiresAt: number }>> {
  try {
    const user = await requireAuth();
    const workspaceId = user.workspaceId || WORKSPACE_ID;
    const sessionExp = await getZkVaultSessionExpiry(user.id, workspaceId);
    if (!sessionExp) {
      return { ok: false, error: 'Vault is locked. Please unlock first.' };
    }

    const parsed = updateVaultSettingsSchema.safeParse(rawInput);
    if (!parsed.success) {
      return { ok: false, error: 'Invalid inactivity timeout.' };
    }

    await prisma.vaultAccount.update({
      where: { userId: user.id },
      data: { inactivityMinutes: parsed.data.inactivityMinutes },
    });

    const expiresAt = await setZkVaultSessionCookie(
      user.id,
      workspaceId,
      parsed.data.inactivityMinutes
    );

    await recordVaultAuditEvent({
      workspaceId,
      actorId: user.id,
      eventType: 'SETTINGS_UPDATED',
      metadata: { inactivityMinutes: parsed.data.inactivityMinutes },
    });

    return {
      ok: true,
      data: { inactivityMinutes: parsed.data.inactivityMinutes, expiresAt },
    };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to update inactivity settings.'),
    };
  }
}

export async function getVaultAuditEventsAction(
  rawInput?: unknown
): Promise<ActionResult<VaultAuditEventDTO[]>> {
  try {
    const user = await requireAuth();
    const workspaceId = user.workspaceId || WORKSPACE_ID;
    const parsed = rawInput ? auditQuerySchema.safeParse(rawInput) : { success: true as const, data: {} as { vaultId?: string; eventType?: string } };
    if (!parsed.success) {
      return { ok: false, error: 'Invalid audit filter parameters.' };
    }

    const managedMemberships = await prisma.vaultMember.findMany({
      where: { userId: user.id, role: 'MANAGER' },
      select: { vaultId: true },
    });
    const managedVaultIds = managedMemberships.map((m) => m.vaultId);

    const rows = await prisma.vaultAuditEvent.findMany({
      where: {
        workspaceId,
        ...(parsed.data.vaultId ? { vaultId: parsed.data.vaultId } : {}),
        ...(parsed.data.eventType ? { eventType: parsed.data.eventType } : {}),
        OR: [
          { actorId: user.id },
          ...(managedVaultIds.length > 0 ? [{ vaultId: { in: managedVaultIds } }] : []),
        ],
      },
      include: {
        vault: { select: { name: true } },
        actor: { select: { name: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 60,
    });

    return {
      ok: true,
      data: rows.map((r) => {
        let metadata: Record<string, unknown> = {};
        try {
          metadata = JSON.parse(r.metadata) as Record<string, unknown>;
        } catch {
          metadata = {};
        }
        return {
          id: r.id,
          vaultId: r.vaultId,
          vaultName: r.vault?.name ?? null,
          actorName: r.actor?.name ?? null,
          eventType: r.eventType,
          targetId: r.targetId,
          metadata,
          createdAt: r.createdAt.toISOString(),
        };
      }),
    };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to load vault activity.'),
    };
  }
}
