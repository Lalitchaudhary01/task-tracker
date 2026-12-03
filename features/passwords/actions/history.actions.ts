'use server';

import { prisma } from '@/lib/prisma';
import { getActionErrorMessage, requireAuth } from '@/lib/rbac';
import type { ActionResult } from '@/types';
import {
  itemVersionQuerySchema,
  restoreItemVersionSchema,
  trashItemActionSchema,
} from '../schemas';
import { recordVaultAuditEvent } from '../lib/audit';
import { getZkVaultSessionExpiry, setZkVaultSessionCookie } from '../lib/session';
import type {
  DeletedVaultItemDTO,
  VaultItemDTO,
  VaultItemType,
  VaultItemVersionDTO,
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

export async function listItemVersionsAction(
  rawInput: unknown
): Promise<ActionResult<{ versions: VaultItemVersionDTO[]; expiresAt: number }>> {
  try {
    const user = await requireAuth();
    const expiresAt = await refreshSessionOrFail(user.id);
    if (!expiresAt) {
      return { ok: false, error: 'Vault is locked. Please unlock first.' };
    }

    const parsed = itemVersionQuerySchema.safeParse(rawInput);
    if (!parsed.success) {
      return { ok: false, error: 'Invalid version history query.' };
    }

    const { vaultId, itemId } = parsed.data;
    const membership = await prisma.vaultMember.findUnique({
      where: { vaultId_userId: { vaultId, userId: user.id } },
      include: { vault: { select: { workspaceId: true } } },
    });
    if (!membership || membership.vault.workspaceId !== WORKSPACE_ID) {
      return { ok: false, error: 'Forbidden: no access to this vault.' };
    }

    const rows = await prisma.vaultItemVersion.findMany({
      where: { vaultId, itemId },
      orderBy: { versionNumber: 'desc' },
      take: 30,
    });

    return {
      ok: true,
      data: {
        versions: rows.map((r) => ({
          id: r.id,
          itemId: r.itemId,
          vaultId: r.vaultId,
          versionNumber: r.versionNumber,
          itemType: r.itemType as VaultItemType,
          encryptedPayload: r.encryptedPayload,
          payloadIv: r.payloadIv,
          payloadTag: r.payloadTag,
          wrappedItemKey: r.wrappedItemKey,
          keyIv: r.keyIv,
          keyTag: r.keyTag,
          aad: r.aad,
          keyVersion: r.keyVersion,
          createdAt: r.createdAt.toISOString(),
        })),
        expiresAt,
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to load item history.'),
    };
  }
}

export async function restoreItemVersionAction(
  rawInput: unknown
): Promise<ActionResult<{ item: VaultItemDTO; expiresAt: number }>> {
  try {
    const user = await requireAuth();
    const expiresAt = await refreshSessionOrFail(user.id);
    if (!expiresAt) {
      return { ok: false, error: 'Vault is locked. Please unlock first.' };
    }

    const parsed = restoreItemVersionSchema.safeParse(rawInput);
    if (!parsed.success) {
      return { ok: false, error: 'Invalid restore version payload.' };
    }

    const { vaultId, itemId, versionId } = parsed.data;
    const membership = await prisma.vaultMember.findUnique({
      where: { vaultId_userId: { vaultId, userId: user.id } },
      include: { vault: { select: { workspaceId: true, isArchived: true } } },
    });
    if (
      !membership ||
      membership.vault.workspaceId !== WORKSPACE_ID ||
      membership.vault.isArchived ||
      membership.role === 'VIEWER'
    ) {
      return { ok: false, error: 'Forbidden: edit permission required to restore versions.' };
    }

    const targetVersion = await prisma.vaultItemVersion.findFirst({
      where: { id: versionId, itemId, vaultId },
    });
    if (!targetVersion) {
      return { ok: false, error: 'Version record not found.' };
    }

    const restored = await prisma.$transaction(async (tx) => {
      const current = await tx.vaultItem.findFirst({
        where: { id: itemId, vaultId, deletedAt: null },
      });
      if (!current) {
        throw new Error('Vault item not found.');
      }

      const latest = await tx.vaultItemVersion.findFirst({
        where: { itemId },
        orderBy: { versionNumber: 'desc' },
        select: { versionNumber: true },
      });

      // Snapshot current state before overwriting with restored version
      await tx.vaultItemVersion.create({
        data: {
          itemId: current.id,
          vaultId: current.vaultId,
          createdById: user.id,
          versionNumber: (latest?.versionNumber ?? 0) + 1,
          itemType: current.itemType,
          encryptedPayload: current.encryptedPayload,
          payloadIv: current.payloadIv,
          payloadTag: current.payloadTag,
          wrappedItemKey: current.wrappedItemKey,
          keyIv: current.keyIv,
          keyTag: current.keyTag,
          aad: current.aad,
          keyVersion: current.keyVersion,
        },
      });

      return tx.vaultItem.update({
        where: { id: current.id },
        data: {
          itemType: targetVersion.itemType,
          encryptedPayload: targetVersion.encryptedPayload,
          payloadIv: targetVersion.payloadIv,
          payloadTag: targetVersion.payloadTag,
          wrappedItemKey: targetVersion.wrappedItemKey,
          keyIv: targetVersion.keyIv,
          keyTag: targetVersion.keyTag,
          aad: targetVersion.aad,
          keyVersion: targetVersion.keyVersion,
        },
      });
    });

    await recordVaultAuditEvent({
      workspaceId: WORKSPACE_ID,
      vaultId,
      actorId: user.id,
      eventType: 'ITEM_VERSION_RESTORED',
      targetId: itemId,
      metadata: { restoredVersionNumber: targetVersion.versionNumber },
    });

    return {
      ok: true,
      data: {
        item: {
          id: restored.id,
          vaultId: restored.vaultId,
          itemType: restored.itemType as VaultItemType,
          favorite: restored.favorite,
          encryptedPayload: restored.encryptedPayload,
          payloadIv: restored.payloadIv,
          payloadTag: restored.payloadTag,
          wrappedItemKey: restored.wrappedItemKey,
          keyIv: restored.keyIv,
          keyTag: restored.keyTag,
          aad: restored.aad,
          keyVersion: restored.keyVersion,
          legacySourceId: restored.legacySourceId,
          createdAt: restored.createdAt.toISOString(),
          updatedAt: restored.updatedAt.toISOString(),
        },
        expiresAt,
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to restore item version.'),
    };
  }
}

export async function listDeletedVaultItemsAction(): Promise<
  ActionResult<{ items: DeletedVaultItemDTO[]; expiresAt: number }>
> {
  try {
    const user = await requireAuth();
    const expiresAt = await refreshSessionOrFail(user.id);
    if (!expiresAt) {
      return { ok: false, error: 'Vault is locked. Please unlock first.' };
    }

    const memberships = await prisma.vaultMember.findMany({
      where: {
        userId: user.id,
        vault: { workspaceId: WORKSPACE_ID, isArchived: false },
      },
      select: { vaultId: true },
    });
    const vaultIds = memberships.map((m) => m.vaultId);
    if (vaultIds.length === 0) {
      return { ok: true, data: { items: [], expiresAt } };
    }

    const rows = await prisma.vaultItem.findMany({
      where: {
        vaultId: { in: vaultIds },
        deletedAt: { not: null },
      },
      orderBy: { deletedAt: 'desc' },
      take: 100,
    });

    return {
      ok: true,
      data: {
        items: rows
          .filter((r) => r.deletedAt !== null)
          .map((row) => ({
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
            deletedAt: row.deletedAt!.toISOString(),
          })),
        expiresAt,
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to load recently deleted items.'),
    };
  }
}

export async function restoreDeletedItemAction(
  rawInput: unknown
): Promise<ActionResult<{ item: VaultItemDTO; expiresAt: number }>> {
  try {
    const user = await requireAuth();
    const expiresAt = await refreshSessionOrFail(user.id);
    if (!expiresAt) {
      return { ok: false, error: 'Vault is locked. Please unlock first.' };
    }

    const parsed = trashItemActionSchema.safeParse(rawInput);
    if (!parsed.success) {
      return { ok: false, error: 'Invalid restore request.' };
    }

    const { vaultId, itemId } = parsed.data;
    const membership = await prisma.vaultMember.findUnique({
      where: { vaultId_userId: { vaultId, userId: user.id } },
      include: { vault: { select: { workspaceId: true, isArchived: true } } },
    });
    if (
      !membership ||
      membership.vault.workspaceId !== WORKSPACE_ID ||
      membership.vault.isArchived ||
      membership.role === 'VIEWER'
    ) {
      return { ok: false, error: 'Forbidden: insufficient permissions to restore item.' };
    }

    const existing = await prisma.vaultItem.findFirst({
      where: { id: itemId, vaultId, deletedAt: { not: null } },
    });
    if (!existing) {
      return { ok: false, error: 'Deleted item not found.' };
    }

    const restored = await prisma.vaultItem.update({
      where: { id: existing.id },
      data: { deletedAt: null },
    });

    await recordVaultAuditEvent({
      workspaceId: WORKSPACE_ID,
      vaultId,
      actorId: user.id,
      eventType: 'ITEM_RESTORED',
      targetId: restored.id,
    });

    return {
      ok: true,
      data: {
        item: {
          id: restored.id,
          vaultId: restored.vaultId,
          itemType: restored.itemType as VaultItemType,
          favorite: restored.favorite,
          encryptedPayload: restored.encryptedPayload,
          payloadIv: restored.payloadIv,
          payloadTag: restored.payloadTag,
          wrappedItemKey: restored.wrappedItemKey,
          keyIv: restored.keyIv,
          keyTag: restored.keyTag,
          aad: restored.aad,
          keyVersion: restored.keyVersion,
          legacySourceId: restored.legacySourceId,
          createdAt: restored.createdAt.toISOString(),
          updatedAt: restored.updatedAt.toISOString(),
        },
        expiresAt,
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to restore item from trash.'),
    };
  }
}

export async function permanentlyDeleteItemAction(
  rawInput: unknown
): Promise<ActionResult<{ itemId: string; expiresAt: number }>> {
  try {
    const user = await requireAuth();
    const expiresAt = await refreshSessionOrFail(user.id);
    if (!expiresAt) {
      return { ok: false, error: 'Vault is locked. Please unlock first.' };
    }

    const parsed = trashItemActionSchema.safeParse(rawInput);
    if (!parsed.success) {
      return { ok: false, error: 'Invalid permanent delete request.' };
    }

    const { vaultId, itemId } = parsed.data;
    const membership = await prisma.vaultMember.findUnique({
      where: { vaultId_userId: { vaultId, userId: user.id } },
      include: { vault: { select: { workspaceId: true } } },
    });
    if (
      !membership ||
      membership.vault.workspaceId !== WORKSPACE_ID ||
      !membership.canDeleteItems ||
      membership.role === 'VIEWER'
    ) {
      return { ok: false, error: 'Forbidden: permanent deletion not permitted.' };
    }

    const existing = await prisma.vaultItem.findFirst({
      where: { id: itemId, vaultId, deletedAt: { not: null } },
      select: { id: true },
    });
    if (!existing) {
      return { ok: false, error: 'Trash item not found.' };
    }

    await prisma.vaultItem.delete({ where: { id: existing.id } });

    await recordVaultAuditEvent({
      workspaceId: WORKSPACE_ID,
      vaultId,
      actorId: user.id,
      eventType: 'ITEM_PERMANENTLY_DELETED',
      targetId: existing.id,
    });

    return { ok: true, data: { itemId: existing.id, expiresAt } };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to permanently delete item.'),
    };
  }
}
