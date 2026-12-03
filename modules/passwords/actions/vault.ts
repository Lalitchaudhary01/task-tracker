'use server';

import { headers } from 'next/headers';
import { prisma } from '@/lib/prisma';
import { hashPassword, verifyPassword } from '@/lib/password';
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
  clearZkVaultSessionCookie,
  computeLockoutDurationMs,
  getOrCreateVaultDeviceToken,
  getZkVaultSessionExpiry,
  setZkVaultSessionCookie,
  summarizeUserAgent,
} from '../lib/session';
import type {
  VaultAuditEventDTO,
  VaultBootstrapInfo,
  VaultIconName,
  VaultRole,
  VaultSummaryDTO,
} from '../types';

const WORKSPACE_ID = 'default';

export async function getVaultBootstrapAction(): Promise<ActionResult<VaultBootstrapInfo>> {
  try {
    const user = await requireAuth();
    const [account, legacyTotalCount, legacyUnmigratedCount, migrationState] =
      await Promise.all([
        prisma.vaultAccount.findUnique({ where: { userId: user.id } }),
        prisma.passwordEntry.count({ where: { userId: user.id } }),
        prisma.passwordEntry.count({ where: { userId: user.id, migratedAt: null } }),
        prisma.vaultMigrationState.findUnique({ where: { userId: user.id } }),
      ]);

    return {
      ok: true,
      data: {
        initialized: Boolean(account),
        kdfParams: account
          ? {
              algorithm: 'argon2id',
              salt: account.kdfSalt,
              memoryKiB: account.kdfMemoryKiB,
              iterations: account.kdfIterations,
              parallelism: account.kdfParallelism,
              keyVersion: account.keyVersion,
            }
          : null,
        hasKeyPair: Boolean(account?.publicKey && account?.encryptedPrivateKey),
        encryptedPrivateKey: account?.encryptedPrivateKey ?? '',
        privateKeyIv: account?.privateKeyIv ?? '',
        privateKeyTag: account?.privateKeyTag ?? '',
        failedAttempts: account?.failedAttempts ?? 0,
        lockedUntil: account?.lockedUntil ? account.lockedUntil.toISOString() : null,
        inactivityMinutes: account?.inactivityMinutes ?? 15,
        legacyUnmigratedCount,
        legacyTotalCount,
        migrationStatus:
          (migrationState?.status as VaultBootstrapInfo['migrationStatus']) ??
          (legacyUnmigratedCount > 0 ? 'PENDING' : 'NONE'),
        migrationCompletedAt: migrationState?.completedAt
          ? migrationState.completedAt.toISOString()
          : null,
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to load vault configuration.'),
    };
  }
}

export async function initializeVaultAction(
  rawInput: unknown
): Promise<
  ActionResult<{
    vault: VaultSummaryDTO;
    expiresAt: number;
    inactivityMinutes: number;
  }>
> {
  try {
    const user = await requireAuth();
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
    const inactivityMinutes = input.inactivityMinutes ?? 15;
    const unlockProofHash = hashPassword(input.authProof);

    const created = await prisma.$transaction(async (tx) => {
      await tx.vaultAccount.create({
        data: {
          userId: user.id,
          workspaceId: WORKSPACE_ID,
          kdfAlgorithm: 'argon2id',
          kdfSalt: input.kdfSalt,
          kdfMemoryKiB: input.kdfMemoryKiB,
          kdfIterations: input.kdfIterations,
          kdfParallelism: input.kdfParallelism,
          keyVersion: 1,
          unlockProofHash,
          inactivityMinutes,
        },
      });

      const vault = await tx.vault.create({
        data: {
          workspaceId: WORKSPACE_ID,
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

      return { vault, membership, envelope };
    });

    const expiresAt = await setZkVaultSessionCookie(
      user.id,
      WORKSPACE_ID,
      inactivityMinutes
    );

    await recordVaultAuditEvent({
      workspaceId: WORKSPACE_ID,
      vaultId: created.vault.id,
      actorId: user.id,
      eventType: 'VAULT_INITIALIZED',
      targetId: created.vault.id,
      metadata: { kdfAlgorithm: 'argon2id', memoryKiB: input.kdfMemoryKiB },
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
        expiresAt,
        inactivityMinutes,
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
): Promise<
  ActionResult<{
    vaults: VaultSummaryDTO[];
    archivedVaults: VaultSummaryDTO[];
    expiresAt: number;
    inactivityMinutes: number;
  }>
> {
  try {
    const user = await requireAuth();
    const parsed = unlockVaultSchema.safeParse(rawInput);
    if (!parsed.success) {
      return { ok: false, error: 'Invalid unlock credentials.' };
    }

    const account = await prisma.vaultAccount.findUnique({
      where: { userId: user.id },
    });

    if (!account || account.workspaceId !== WORKSPACE_ID) {
      return { ok: false, error: 'Vault has not been initialized yet.' };
    }

    if (account.lockedUntil && account.lockedUntil.getTime() > Date.now()) {
      const secondsLeft = Math.ceil((account.lockedUntil.getTime() - Date.now()) / 1000);
      return {
        ok: false,
        error: `Too many failed unlock attempts. Try again in ${secondsLeft}s.`,
      };
    }

    const proofValid = verifyPassword(parsed.data.authProof, account.unlockProofHash);
    if (!proofValid) {
      const nextFailed = account.failedAttempts + 1;
      const lockoutMs = computeLockoutDurationMs(nextFailed);
      const lockedUntil = lockoutMs ? new Date(Date.now() + lockoutMs) : null;

      await prisma.vaultAccount.update({
        where: { id: account.id },
        data: {
          failedAttempts: nextFailed,
          lockedUntil,
        },
      });

      await recordVaultAuditEvent({
        workspaceId: WORKSPACE_ID,
        actorId: user.id,
        eventType: 'VAULT_UNLOCK_FAILED',
        metadata: { failedAttempts: nextFailed, locked: Boolean(lockedUntil) },
      });

      if (lockedUntil) {
        const seconds = Math.ceil((lockedUntil.getTime() - Date.now()) / 1000);
        return {
          ok: false,
          error: `Incorrect Master Password or Secret Key. Vault locked for ${seconds}s.`,
        };
      }

      return {
        ok: false,
        error: 'Incorrect Master Password or Secret Key.',
      };
    }

    if (account.failedAttempts > 0 || account.lockedUntil) {
      await prisma.vaultAccount.update({
        where: { id: account.id },
        data: { failedAttempts: 0, lockedUntil: null },
      });
    }

    const memberships = await prisma.vaultMember.findMany({
      where: {
        userId: user.id,
        vault: {
          workspaceId: WORKSPACE_ID,
        },
      },
      include: {
        vault: {
          include: {
            _count: {
              select: {
                items: { where: { deletedAt: null } },
              },
            },
            envelopes: {
              where: { userId: user.id },
              orderBy: { keyVersion: 'desc' },
              take: 1,
            },
          },
        },
      },
      orderBy: [{ vault: { isPersonal: 'desc' } }, { vault: { createdAt: 'asc' } }],
    });

    const mappedVaults: VaultSummaryDTO[] = memberships
      .filter((m) => m.vault.envelopes.length > 0)
      .map((m) => {
        const env = m.vault.envelopes[0];
        return {
          id: m.vault.id,
          name: m.vault.name,
          icon: m.vault.icon as VaultIconName,
          type: m.vault.type === 'SHARED' ? 'SHARED' : 'PERSONAL',
          isPersonal: m.vault.isPersonal,
          isArchived: m.vault.isArchived,
          role: m.role as VaultRole,
          canCopySecrets: m.canCopySecrets,
          canDeleteItems: m.canDeleteItems,
          itemCount: m.vault._count.items,
          envelope: {
            vaultId: m.vault.id,
            wrappedKey: env.wrappedKey,
            keyIv: env.keyIv,
            keyTag: env.keyTag,
            wrappingAlg: env.wrappingAlg,
            keyVersion: env.keyVersion,
          },
        };
      });

    const vaults = mappedVaults.filter((v) => !v.isArchived);
    const archivedVaults = mappedVaults.filter((v) => v.isArchived);

    const expiresAt = await setZkVaultSessionCookie(
      user.id,
      WORKSPACE_ID,
      account.inactivityMinutes
    );

    const [deviceToken, hdrs] = await Promise.all([
      getOrCreateVaultDeviceToken(),
      headers(),
    ]);
    const userAgent = (hdrs.get('user-agent') ?? '').slice(0, 250);
    await prisma.vaultDevice.upsert({
      where: { deviceToken },
      create: {
        userId: user.id,
        workspaceId: WORKSPACE_ID,
        deviceToken,
        deviceLabel: summarizeUserAgent(userAgent),
        userAgent,
        lastActiveAt: new Date(),
      },
      update: {
        userId: user.id,
        deviceLabel: summarizeUserAgent(userAgent),
        userAgent,
        lastActiveAt: new Date(),
        revokedAt: null,
      },
    });

    await recordVaultAuditEvent({
      workspaceId: WORKSPACE_ID,
      vaultId: vaults[0]?.id ?? null,
      actorId: user.id,
      eventType: 'VAULT_UNLOCKED',
      metadata: { vaultCount: vaults.length },
    });

    return {
      ok: true,
      data: {
        vaults,
        archivedVaults,
        expiresAt,
        inactivityMinutes: account.inactivityMinutes,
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
    const sessionExp = await getZkVaultSessionExpiry(user.id, WORKSPACE_ID);
    if (!sessionExp) {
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
      workspaceId: WORKSPACE_ID,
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
    const sessionExp = await getZkVaultSessionExpiry(user.id, WORKSPACE_ID);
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
          workspaceId: WORKSPACE_ID,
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
      WORKSPACE_ID,
      account?.inactivityMinutes ?? 15
    );

    await recordVaultAuditEvent({
      workspaceId: WORKSPACE_ID,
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
    const sessionExp = await getZkVaultSessionExpiry(user.id, WORKSPACE_ID);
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
      membership.vault.workspaceId !== WORKSPACE_ID ||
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
      WORKSPACE_ID,
      account?.inactivityMinutes ?? 15
    );

    await recordVaultAuditEvent({
      workspaceId: WORKSPACE_ID,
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
    const sessionExp = await getZkVaultSessionExpiry(user.id, WORKSPACE_ID);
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
      membership.vault.workspaceId !== WORKSPACE_ID ||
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
      WORKSPACE_ID,
      account?.inactivityMinutes ?? 15
    );

    await recordVaultAuditEvent({
      workspaceId: WORKSPACE_ID,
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
    const sessionExp = await getZkVaultSessionExpiry(user.id, WORKSPACE_ID);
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
      membership.vault.workspaceId !== WORKSPACE_ID ||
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
      WORKSPACE_ID,
      account?.inactivityMinutes ?? 15
    );

    await recordVaultAuditEvent({
      workspaceId: WORKSPACE_ID,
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
    await clearZkVaultSessionCookie();
    await recordVaultAuditEvent({
      workspaceId: WORKSPACE_ID,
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
    const sessionExp = await getZkVaultSessionExpiry(user.id, WORKSPACE_ID);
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
      WORKSPACE_ID,
      parsed.data.inactivityMinutes
    );

    await recordVaultAuditEvent({
      workspaceId: WORKSPACE_ID,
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
        workspaceId: WORKSPACE_ID,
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
