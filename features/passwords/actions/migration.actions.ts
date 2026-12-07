'use server';

import { prisma } from '@/lib/prisma';
import { verifyPassword } from '@/lib/password';
import { decryptVaultSecret } from '@/lib/vault';
import { getActionErrorMessage, requireAuth } from '@/lib/rbac';
import type { ActionResult } from '@/types';
import {
  commitLegacyMigrationSchema,
  fetchLegacyMigrationSchema,
} from '../schemas';
import { recordVaultAuditEvent } from '../lib/audit';
import { getZkVaultSessionExpiry, setZkVaultSessionCookie } from '../lib/session';
import { resolveVaultWorkspaceId } from '../repositories/vault.repository';
import type { LegacyDecryptedRecord, VaultItemDTO, VaultItemType } from '../types';

/**
 * Legacy migration step 1:
 * Temporarily decrypts unmigrated `PasswordEntry` records using the legacy server-side path
 * ONLY after verifying both an active Zero-Knowledge Vault session AND the user's account login password.
 * Legacy rows are NOT protected by zero-knowledge encryption until migration completes.
 */
export async function fetchLegacyEntriesForMigrationAction(
  rawInput: unknown
): Promise<ActionResult<{ records: LegacyDecryptedRecord[]; expiresAt: number }>> {
  try {
    const user = await requireAuth();
    const workspaceId = resolveVaultWorkspaceId(user.workspaceId);
    const sessionExp = await getZkVaultSessionExpiry(user.id, workspaceId);
    if (!sessionExp) {
      return { ok: false, error: 'Unlock your new Zero-Knowledge Vault before migrating legacy data.' };
    }

    const parsed = fetchLegacyMigrationSchema.safeParse(rawInput);
    if (!parsed.success) {
      return { ok: false, error: 'Please enter your ArthoVista login password.' };
    }

    const dbUser = await prisma.user.findUnique({
      where: { id: user.id },
      select: { id: true, status: true, passwordHash: true },
    });

    if (
      !dbUser ||
      dbUser.status !== 'ACTIVE' ||
      !verifyPassword(parsed.data.loginPassword, dbUser.passwordHash)
    ) {
      return { ok: false, error: 'Incorrect ArthoVista login password.' };
    }

    const legacyRows = await prisma.passwordEntry.findMany({
      where: { userId: user.id, migratedAt: null },
      orderBy: { createdAt: 'asc' },
    });

    await prisma.vaultMigrationState.upsert({
      where: { userId: user.id },
      create: {
        userId: user.id,
        status: 'IN_PROGRESS',
        legacyTotal: legacyRows.length,
        migratedCount: 0,
        startedAt: new Date(),
      },
      update: {
        status: 'IN_PROGRESS',
        legacyTotal: legacyRows.length,
        lastError: null,
        startedAt: new Date(),
      },
    });

    await recordVaultAuditEvent({
      workspaceId,
      actorId: user.id,
      eventType: 'MIGRATION_STARTED',
      metadata: { count: legacyRows.length },
    });

    const records: LegacyDecryptedRecord[] = legacyRows.map((row) => ({
      id: row.id,
      title: row.title,
      username: row.username,
      url: row.url,
      category: row.category,
      password: decryptVaultSecret({
        encryptedPassword: row.encryptedPassword,
        iv: row.iv,
        authTag: row.authTag,
      }),
      notes: row.notes,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    }));

    const account = await prisma.vaultAccount.findUnique({
      where: { userId: user.id },
      select: { inactivityMinutes: true },
    });
    const expiresAt = await setZkVaultSessionCookie(
      user.id,
      workspaceId,
      account?.inactivityMinutes ?? 15
    );

    return { ok: true, data: { records, expiresAt } };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to read legacy records for migration.'),
    };
  }
}

/**
 * Legacy migration step 2:
 * Persists client-encrypted `VaultItem` envelopes inside a transaction and marks
 * `PasswordEntry.migratedAt` (retaining legacy rows as a recoverable encrypted backup).
 */
export async function commitLegacyMigrationAction(
  rawInput: unknown
): Promise<ActionResult<{ migratedItems: VaultItemDTO[]; migratedCount: number; expiresAt: number }>> {
  let currentUserId: string | null = null;
  let currentWorkspaceId = 'default';
  try {
    const user = await requireAuth();
    currentUserId = user.id;
    const workspaceId = resolveVaultWorkspaceId(user.workspaceId);
    currentWorkspaceId = workspaceId;

    const sessionExp = await getZkVaultSessionExpiry(user.id, workspaceId);
    if (!sessionExp) {
      return { ok: false, error: 'Vault session expired. Unlock your vault and retry migration.' };
    }

    const parsed = commitLegacyMigrationSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid migration payload.',
      };
    }

    const { vaultId, items } = parsed.data;
    const membership = await prisma.vaultMember.findUnique({
      where: { vaultId_userId: { vaultId, userId: user.id } },
      include: { vault: { select: { id: true, workspaceId: true, isPersonal: true } } },
    });

    if (
      !membership ||
      membership.vault.workspaceId !== workspaceId ||
      !membership.vault.isPersonal ||
      membership.role === 'VIEWER'
    ) {
      return { ok: false, error: 'Forbidden: personal vault write access required for migration.' };
    }

    const legacyIds = items.map((i) => i.legacySourceId);
    const ownedLegacyRows = await prisma.passwordEntry.findMany({
      where: { userId: user.id, id: { in: legacyIds }, migratedAt: null },
      select: { id: true },
    });
    const ownedSet = new Set(ownedLegacyRows.map((r) => r.id));

    if (ownedSet.size !== legacyIds.length) {
      return {
        ok: false,
        error: 'One or more legacy records are invalid or already migrated.',
      };
    }

    for (const item of items) {
      if (item.vaultId !== vaultId || item.aad !== `v1:${vaultId}`) {
        return { ok: false, error: 'Invalid envelope AAD binding during migration.' };
      }
    }

    const now = new Date();
    const createdItems = await prisma.$transaction(async (tx) => {
      const inserted = [];
      for (const item of items) {
        const created = await tx.vaultItem.upsert({
          where: {
            vaultId_legacySourceId: {
              vaultId,
              legacySourceId: item.legacySourceId,
            },
          },
          create: {
            vaultId,
            createdById: user.id,
            itemType: item.itemType,
            favorite: item.favorite,
            encryptedPayload: item.encryptedPayload,
            payloadIv: item.payloadIv,
            payloadTag: item.payloadTag,
            wrappedItemKey: item.wrappedItemKey,
            keyIv: item.keyIv,
            keyTag: item.keyTag,
            aad: item.aad,
            keyVersion: item.keyVersion,
            legacySourceId: item.legacySourceId,
          },
          update: {},
        });
        inserted.push(created);
      }

      // Preserve encrypted PasswordEntry rows as recoverable backup; mark migratedAt only after commit.
      await tx.passwordEntry.updateMany({
        where: { userId: user.id, id: { in: legacyIds }, migratedAt: null },
        data: { migratedAt: now },
      });

      const remaining = await tx.passwordEntry.count({
        where: { userId: user.id, migratedAt: null },
      });
      const total = await tx.passwordEntry.count({
        where: { userId: user.id },
      });

      await tx.vaultMigrationState.upsert({
        where: { userId: user.id },
        create: {
          userId: user.id,
          status: remaining === 0 ? 'COMPLETED' : 'IN_PROGRESS',
          legacyTotal: total,
          migratedCount: total - remaining,
          completedAt: remaining === 0 ? now : null,
        },
        update: {
          status: remaining === 0 ? 'COMPLETED' : 'IN_PROGRESS',
          legacyTotal: total,
          migratedCount: total - remaining,
          lastError: null,
          completedAt: remaining === 0 ? now : null,
        },
      });

      return inserted;
    });

    await recordVaultAuditEvent({
      workspaceId,
      vaultId,
      actorId: user.id,
      eventType: 'MIGRATION_COMPLETED',
      metadata: { migratedCount: createdItems.length },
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

    return {
      ok: true,
      data: {
        migratedItems: createdItems.map((row) => ({
          id: row.id,
          vaultId: row.vaultId,
          itemType: row.itemType as VaultItemType,
          favorite: row.favorite,
          encryptedPayload: row.encryptedPayload,
          payloadIv: row.payloadIv,
          payloadTag: row.payloadTag,
          wrappedItemKey: row.wrappedItemKey,
          keyIv: row.keyIv,
          keyTag: row.keyTag,
          aad: row.aad,
          keyVersion: row.keyVersion,
          legacySourceId: row.legacySourceId,
          createdAt: row.createdAt.toISOString(),
          updatedAt: row.updatedAt.toISOString(),
        })),
        migratedCount: createdItems.length,
        expiresAt,
      },
    };
  } catch (err) {
    const message = getActionErrorMessage(err, 'Legacy migration failed.');
    if (currentUserId) {
      await prisma.vaultMigrationState
        .updateMany({
          where: { userId: currentUserId },
          data: { status: 'FAILED', lastError: message },
        })
        .catch(() => {});
      await recordVaultAuditEvent({
        workspaceId: currentWorkspaceId,
        actorId: currentUserId,
        eventType: 'MIGRATION_FAILED',
        metadata: { reason: message },
      });
    }
    return { ok: false, error: message };
  }
}
