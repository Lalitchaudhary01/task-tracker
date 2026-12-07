'use server';

import { prisma } from '@/lib/prisma';
import { getActionErrorMessage, requireAuth } from '@/lib/rbac';
import type { ActionResult } from '@/types';
import {
  deleteVaultItemSchema,
  fetchVaultItemsSchema,
  toggleFavoriteItemSchema,
  updateVaultItemSchema,
  vaultItemEnvelopeSchema,
} from '../schemas';
import { recordVaultAuditEvent } from '../lib/audit';
import {
  refreshZkVaultSession,
  resolveVaultWorkspaceId,
} from '../repositories/vault.repository';
import type { VaultItemDTO, VaultItemType } from '../types';

function serializeVaultItem(row: {
  id: string;
  vaultId: string;
  itemType: string;
  favorite: boolean;
  encryptedPayload: string;
  payloadIv: string;
  payloadTag: string;
  wrappedItemKey: string;
  keyIv: string;
  keyTag: string;
  aad: string;
  keyVersion: number;
  legacySourceId: string | null;
  createdAt: Date;
  updatedAt: Date;
}): VaultItemDTO {
  return {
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
  };
}

async function requireVaultMembership(
  userId: string,
  vaultId: string,
  workspaceId: string
) {
  const membership = await prisma.vaultMember.findUnique({
    where: { vaultId_userId: { vaultId, userId } },
    include: {
      vault: { select: { id: true, workspaceId: true, isArchived: true } },
    },
  });

  if (
    !membership ||
    membership.vault.workspaceId !== workspaceId ||
    membership.vault.isArchived
  ) {
    return null;
  }
  return membership;
}

export async function listVaultItemsAction(
  rawInput: unknown
): Promise<
  ActionResult<{ items: VaultItemDTO[]; nextCursor: string | null; expiresAt: number }>
> {
  try {
    const user = await requireAuth();
    const workspaceId = resolveVaultWorkspaceId(user.workspaceId);
    const expiresAt = await refreshZkVaultSession(user.id, workspaceId);
    if (!expiresAt) {
      return { ok: false, error: 'Vault is locked. Please unlock first.' };
    }

    const parsed = fetchVaultItemsSchema.safeParse(rawInput);
    if (!parsed.success) {
      return { ok: false, error: 'Invalid vault query parameters.' };
    }

    const { vaultId, cursor, limit } = parsed.data;

    let allowedVaultIds: string[] = [];
    if (vaultId === 'all') {
      const memberships = await prisma.vaultMember.findMany({
        where: {
          userId: user.id,
          vault: {
            workspaceId,
            isArchived: false,
          },
        },
        select: { vaultId: true },
      });
      allowedVaultIds = memberships.map((m) => m.vaultId);
      if (allowedVaultIds.length === 0) {
        return { ok: true, data: { items: [], nextCursor: null, expiresAt } };
      }
    } else {
      const membership = await requireVaultMembership(user.id, vaultId, workspaceId);
      if (!membership) {
        return { ok: false, error: 'Forbidden: no access to this vault.' };
      }
      allowedVaultIds = [vaultId];
    }

    const rows = await prisma.vaultItem.findMany({
      where: {
        vaultId: { in: allowedVaultIds },
        deletedAt: null,
      },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });

    const hasMore = rows.length > limit;
    const slice = hasMore ? rows.slice(0, limit) : rows;
    const nextCursor = hasMore ? slice[slice.length - 1]?.id ?? null : null;

    return {
      ok: true,
      data: {
        items: slice.map(serializeVaultItem),
        nextCursor,
        expiresAt,
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to fetch vault items.'),
    };
  }
}

export async function createVaultItemAction(
  rawInput: unknown
): Promise<ActionResult<{ item: VaultItemDTO; expiresAt: number }>> {
  try {
    const user = await requireAuth();
    const workspaceId = resolveVaultWorkspaceId(user.workspaceId);
    const expiresAt = await refreshZkVaultSession(user.id, workspaceId);
    if (!expiresAt) {
      return { ok: false, error: 'Vault is locked. Please unlock first.' };
    }

    const parsed = vaultItemEnvelopeSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid encrypted item payload.',
      };
    }

    const input = parsed.data;
    const membership = await requireVaultMembership(user.id, input.vaultId, workspaceId);
    if (!membership) {
      return { ok: false, error: 'Forbidden: no access to this vault.' };
    }
    if (membership.role === 'VIEWER') {
      return { ok: false, error: 'Forbidden: read-only vault permission.' };
    }

    if (input.aad !== `v1:${input.vaultId}`) {
      return { ok: false, error: 'Invalid envelope AAD binding.' };
    }

    const created = await prisma.vaultItem.create({
      data: {
        vaultId: input.vaultId,
        createdById: user.id,
        itemType: input.itemType,
        favorite: input.favorite,
        encryptedPayload: input.encryptedPayload,
        payloadIv: input.payloadIv,
        payloadTag: input.payloadTag,
        wrappedItemKey: input.wrappedItemKey,
        keyIv: input.keyIv,
        keyTag: input.keyTag,
        aad: input.aad,
        keyVersion: input.keyVersion,
        legacySourceId: input.legacySourceId ?? null,
      },
    });

    await recordVaultAuditEvent({
      workspaceId,
      vaultId: input.vaultId,
      actorId: user.id,
      eventType: 'ITEM_CREATED',
      targetId: created.id,
      metadata: { itemType: created.itemType },
    });

    return {
      ok: true,
      data: { item: serializeVaultItem(created), expiresAt },
    };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to create encrypted item.'),
    };
  }
}

export async function updateVaultItemAction(
  rawInput: unknown
): Promise<ActionResult<{ item: VaultItemDTO; expiresAt: number }>> {
  try {
    const user = await requireAuth();
    const workspaceId = resolveVaultWorkspaceId(user.workspaceId);
    const expiresAt = await refreshZkVaultSession(user.id, workspaceId);
    if (!expiresAt) {
      return { ok: false, error: 'Vault is locked. Please unlock first.' };
    }

    const parsed = updateVaultItemSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid encrypted item payload.',
      };
    }

    const input = parsed.data;
    const membership = await requireVaultMembership(user.id, input.vaultId, workspaceId);
    if (!membership) {
      return { ok: false, error: 'Forbidden: no access to this vault.' };
    }
    if (membership.role === 'VIEWER') {
      return { ok: false, error: 'Forbidden: read-only vault permission.' };
    }

    if (input.aad !== `v1:${input.vaultId}`) {
      return { ok: false, error: 'Invalid envelope AAD binding.' };
    }

    const existing = await prisma.vaultItem.findFirst({
      where: { id: input.itemId, vaultId: input.vaultId, deletedAt: null },
    });
    if (!existing) {
      return { ok: false, error: 'Vault item not found.' };
    }

    const updated = await prisma.$transaction(async (tx) => {
      const latestVersion = await tx.vaultItemVersion.findFirst({
        where: { itemId: existing.id },
        orderBy: { versionNumber: 'desc' },
        select: { versionNumber: true },
      });
      await tx.vaultItemVersion.create({
        data: {
          itemId: existing.id,
          vaultId: existing.vaultId,
          createdById: user.id,
          versionNumber: (latestVersion?.versionNumber ?? 0) + 1,
          itemType: existing.itemType,
          encryptedPayload: existing.encryptedPayload,
          payloadIv: existing.payloadIv,
          payloadTag: existing.payloadTag,
          wrappedItemKey: existing.wrappedItemKey,
          keyIv: existing.keyIv,
          keyTag: existing.keyTag,
          aad: existing.aad,
          keyVersion: existing.keyVersion,
        },
      });

      return tx.vaultItem.update({
        where: { id: existing.id },
        data: {
          itemType: input.itemType,
          favorite: input.favorite,
          encryptedPayload: input.encryptedPayload,
          payloadIv: input.payloadIv,
          payloadTag: input.payloadTag,
          wrappedItemKey: input.wrappedItemKey,
          keyIv: input.keyIv,
          keyTag: input.keyTag,
          aad: input.aad,
          keyVersion: input.keyVersion,
        },
      });
    });

    await recordVaultAuditEvent({
      workspaceId,
      vaultId: input.vaultId,
      actorId: user.id,
      eventType: 'ITEM_UPDATED',
      targetId: updated.id,
      metadata: { itemType: updated.itemType },
    });

    return {
      ok: true,
      data: { item: serializeVaultItem(updated), expiresAt },
    };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to update encrypted item.'),
    };
  }
}

export async function deleteVaultItemAction(
  rawInput: unknown
): Promise<ActionResult<{ expiresAt: number }>> {
  try {
    const user = await requireAuth();
    const workspaceId = resolveVaultWorkspaceId(user.workspaceId);
    const expiresAt = await refreshZkVaultSession(user.id, workspaceId);
    if (!expiresAt) {
      return { ok: false, error: 'Vault is locked. Please unlock first.' };
    }

    const parsed = deleteVaultItemSchema.safeParse(rawInput);
    if (!parsed.success) {
      return { ok: false, error: 'Invalid delete request.' };
    }

    const { itemId, vaultId } = parsed.data;
    const membership = await requireVaultMembership(user.id, vaultId, workspaceId);
    if (!membership) {
      return { ok: false, error: 'Forbidden: no access to this vault.' };
    }
    if (!membership.canDeleteItems || membership.role === 'VIEWER') {
      return { ok: false, error: 'Forbidden: item deletion not permitted.' };
    }

    const existing = await prisma.vaultItem.findFirst({
      where: { id: itemId, vaultId, deletedAt: null },
    });
    if (!existing) {
      return { ok: false, error: 'Vault item not found.' };
    }

    await prisma.vaultItem.update({
      where: { id: existing.id },
      data: { deletedAt: new Date() },
    });

    await recordVaultAuditEvent({
      workspaceId,
      vaultId,
      actorId: user.id,
      eventType: 'ITEM_DELETED',
      targetId: existing.id,
      metadata: { softDeleted: true },
    });

    return { ok: true, data: { expiresAt } };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to delete vault item.'),
    };
  }
}

export async function toggleVaultItemFavoriteAction(
  rawInput: unknown
): Promise<ActionResult<{ itemId: string; favorite: boolean; expiresAt: number }>> {
  try {
    const user = await requireAuth();
    const workspaceId = resolveVaultWorkspaceId(user.workspaceId);
    const expiresAt = await refreshZkVaultSession(user.id, workspaceId);
    if (!expiresAt) {
      return { ok: false, error: 'Vault is locked. Please unlock first.' };
    }

    const parsed = toggleFavoriteItemSchema.safeParse(rawInput);
    if (!parsed.success) {
      return { ok: false, error: 'Invalid favorite update.' };
    }

    const { itemId, vaultId, favorite } = parsed.data;
    const membership = await requireVaultMembership(user.id, vaultId, workspaceId);
    if (!membership) {
      return { ok: false, error: 'Forbidden: no access to this vault.' };
    }
    if (membership.role === 'VIEWER') {
      return { ok: false, error: 'Forbidden: read-only vault permission.' };
    }

    const existing = await prisma.vaultItem.findFirst({
      where: { id: itemId, vaultId, deletedAt: null },
      select: { id: true },
    });
    if (!existing) {
      return { ok: false, error: 'Vault item not found.' };
    }

    await prisma.vaultItem.update({
      where: { id: existing.id },
      data: { favorite },
    });

    return { ok: true, data: { itemId, favorite, expiresAt } };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to update favorite status.'),
    };
  }
}
