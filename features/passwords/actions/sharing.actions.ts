'use server';

import { createHash } from 'node:crypto';
import { prisma } from '@/lib/prisma';
import { getActionErrorMessage, requireAuth } from '@/lib/rbac';
import { NotificationDispatcherService } from '@/features/notifications/services';
import type { ActionResult } from '@/types';
import {
  accessExternalShareSchema,
  createExternalShareSchema,
  createInternalShareSchema,
  revokeShareSchema,
  updateSharedItemPayloadSchema,
} from '../schemas';
import { recordVaultAuditEvent } from '../lib/audit';
import {
  findActiveVaultItemInTx,
  findValidInitializedWorkspaceUsers,
  refreshZkVaultSession,
  resolveVaultWorkspaceId,
} from '../repositories/vault.repository';
import type {
  ExternalSharePayloadResponse,
  SharedWithMeItemDTO,
  SharePermission,
  VaultItemType,
  VaultShareDTO,
} from '../types';

function sha256HexServer(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

export async function createInternalShareAction(
  rawInput: unknown
): Promise<ActionResult<{ share: VaultShareDTO; expiresAt: number }>> {
  try {
    const user = await requireAuth();
    const workspaceId = resolveVaultWorkspaceId(user.workspaceId);
    const sessionExp = await refreshZkVaultSession(user.id, workspaceId);
    if (!sessionExp) {
      return { ok: false, error: 'Vault is locked. Please unlock first.' };
    }

    const parsed = createInternalShareSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid internal share payload.',
      };
    }

    const input = parsed.data;
    const membership = await prisma.vaultMember.findUnique({
      where: { vaultId_userId: { vaultId: input.vaultId, userId: user.id } },
      include: { vault: { select: { workspaceId: true, isArchived: true } } },
    });
    if (
      !membership ||
      membership.vault.workspaceId !== workspaceId ||
      membership.vault.isArchived ||
      membership.role === 'VIEWER'
    ) {
      return { ok: false, error: 'Forbidden: insufficient permission to share item.' };
    }

    const item = await prisma.vaultItem.findFirst({
      where: { id: input.itemId, vaultId: input.vaultId, deletedAt: null },
      select: { id: true },
    });
    if (!item) {
      return { ok: false, error: 'Vault item not found.' };
    }

    const recipientIds = input.recipients.map((r) => r.userId);
    const validUsers = await findValidInitializedWorkspaceUsers(
      workspaceId,
      recipientIds
    );
    if (validUsers.length !== recipientIds.length) {
      return {
        ok: false,
        error: 'All recipients must be active workspace users with initialized vaults.',
      };
    }

    const expiresAtDate =
      input.expiresInHours && input.expiresInHours > 0
        ? new Date(Date.now() + input.expiresInHours * 60 * 60 * 1000)
        : null;

    const created = await prisma.vaultShare.create({
      data: {
        workspaceId,
        kind: 'INTERNAL',
        vaultId: input.vaultId,
        sourceItemId: input.itemId,
        createdById: user.id,
        permission: input.permission,
        expiresAt: expiresAtDate,
        recipients: {
          create: input.recipients.map((r) => ({
            userId: r.userId,
            teamId: r.teamId ?? null,
            wrappedKey: r.wrappedKey,
            wrappingAlg: 'RSA-OAEP-256',
          })),
        },
      },
      include: {
        recipients: {
          include: {
            user: { select: { id: true, name: true, email: true } },
          },
        },
      },
    });

    await recordVaultAuditEvent({
      workspaceId,
      vaultId: input.vaultId,
      actorId: user.id,
      eventType: 'ITEM_SHARED',
      targetId: created.id,
      metadata: {
        kind: 'INTERNAL',
        permission: input.permission,
        recipientCount: created.recipients.length,
      },
    });

    await NotificationDispatcherService.dispatch({
      workspaceId,
      recipientIds: created.recipients.map((r) => r.user.id),
      actorId: user.id,
      category: 'SECURITY',
      eventType: 'SECURITY_VAULT_ITEM_SHARED',
      severity: 'INFO',
      title: 'Encrypted vault item shared with you',
      message: `${user.name} shared an encrypted Password Vault item (${created.permission} access). Open Password Vault to view.`,
      link: '/dashboard/passwords',
      targetId: created.id,
      targetType: 'vault_share',
    });

    return {
      ok: true,
      data: {
        share: {
          id: created.id,
          kind: 'INTERNAL',
          vaultId: created.vaultId,
          sourceItemId: created.sourceItemId,
          permission: created.permission as SharePermission,
          recipientEmailRestriction: created.recipientEmailRestriction,
          oneTimeAccess: created.oneTimeAccess,
          accessCount: created.accessCount,
          expiresAt: created.expiresAt ? created.expiresAt.toISOString() : null,
          revokedAt: created.revokedAt ? created.revokedAt.toISOString() : null,
          createdAt: created.createdAt.toISOString(),
          recipients: created.recipients.map((r) => ({
            userId: r.user.id,
            name: r.user.name,
            email: r.user.email,
            teamId: r.teamId,
          })),
        },
        expiresAt: sessionExp,
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to share item internally.'),
    };
  }
}

export async function createExternalShareAction(
  rawInput: unknown
): Promise<ActionResult<{ share: VaultShareDTO; expiresAt: number }>> {
  try {
    const user = await requireAuth();
    const workspaceId = resolveVaultWorkspaceId(user.workspaceId);
    const sessionExp = await refreshZkVaultSession(user.id, workspaceId);
    if (!sessionExp) {
      return { ok: false, error: 'Vault is locked. Please unlock first.' };
    }

    const parsed = createExternalShareSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid external share payload.',
      };
    }

    const input = parsed.data;
    const membership = await prisma.vaultMember.findUnique({
      where: { vaultId_userId: { vaultId: input.vaultId, userId: user.id } },
      include: { vault: { select: { workspaceId: true, isArchived: true } } },
    });
    if (
      !membership ||
      membership.vault.workspaceId !== workspaceId ||
      membership.vault.isArchived ||
      membership.role === 'VIEWER'
    ) {
      return { ok: false, error: 'Forbidden: insufficient permission to create share link.' };
    }

    const item = await prisma.vaultItem.findFirst({
      where: { id: input.itemId, vaultId: input.vaultId, deletedAt: null },
      select: { id: true },
    });
    if (!item) {
      return { ok: false, error: 'Vault item not found.' };
    }

    const expiresAtDate = new Date(Date.now() + input.expiresInHours * 60 * 60 * 1000);
    const created = await prisma.vaultShare.create({
      data: {
        workspaceId,
        kind: 'EXTERNAL',
        vaultId: input.vaultId,
        sourceItemId: input.itemId,
        createdById: user.id,
        permission: 'VIEW',
        shareTokenHash: input.shareTokenHash.toLowerCase(),
        encryptedSnapshot: input.encryptedSnapshot,
        snapshotIv: input.snapshotIv,
        snapshotTag: input.snapshotTag,
        recipientEmailRestriction: input.recipientEmailRestriction?.toLowerCase() ?? null,
        oneTimeAccess: input.oneTimeAccess,
        expiresAt: expiresAtDate,
      },
    });

    await recordVaultAuditEvent({
      workspaceId,
      vaultId: input.vaultId,
      actorId: user.id,
      eventType: 'ITEM_SHARED',
      targetId: created.id,
      metadata: {
        kind: 'EXTERNAL',
        oneTimeAccess: input.oneTimeAccess,
        hasEmailRestriction: Boolean(input.recipientEmailRestriction),
      },
    });

    return {
      ok: true,
      data: {
        share: {
          id: created.id,
          kind: 'EXTERNAL',
          vaultId: created.vaultId,
          sourceItemId: created.sourceItemId,
          permission: 'VIEW',
          recipientEmailRestriction: created.recipientEmailRestriction,
          oneTimeAccess: created.oneTimeAccess,
          accessCount: created.accessCount,
          expiresAt: created.expiresAt ? created.expiresAt.toISOString() : null,
          revokedAt: null,
          createdAt: created.createdAt.toISOString(),
          recipients: [],
        },
        expiresAt: sessionExp,
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to create external share link.'),
    };
  }
}

export async function listOutgoingSharesAction(): Promise<
  ActionResult<VaultShareDTO[]>
> {
  try {
    const user = await requireAuth();
    const workspaceId = resolveVaultWorkspaceId(user.workspaceId);
    const sessionExp = await refreshZkVaultSession(user.id, workspaceId);
    if (!sessionExp) {
      return { ok: false, error: 'Vault is locked. Please unlock first.' };
    }

    const shares = await prisma.vaultShare.findMany({
      where: {
        workspaceId,
        createdById: user.id,
      },
      include: {
        recipients: {
          include: {
            user: { select: { id: true, name: true, email: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });

    return {
      ok: true,
      data: shares.map((s) => ({
        id: s.id,
        kind: s.kind === 'EXTERNAL' ? 'EXTERNAL' : 'INTERNAL',
        vaultId: s.vaultId,
        sourceItemId: s.sourceItemId,
        permission: s.permission as SharePermission,
        recipientEmailRestriction: s.recipientEmailRestriction,
        oneTimeAccess: s.oneTimeAccess,
        accessCount: s.accessCount,
        expiresAt: s.expiresAt ? s.expiresAt.toISOString() : null,
        revokedAt: s.revokedAt ? s.revokedAt.toISOString() : null,
        createdAt: s.createdAt.toISOString(),
        recipients: s.recipients.map((r) => ({
          userId: r.user.id,
          name: r.user.name,
          email: r.user.email,
          teamId: r.teamId,
        })),
      })),
    };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to load shared links.'),
    };
  }
}

export async function revokeShareAction(
  rawInput: unknown
): Promise<ActionResult<{ shareId: string; expiresAt: number }>> {
  try {
    const user = await requireAuth();
    const workspaceId = resolveVaultWorkspaceId(user.workspaceId);
    const sessionExp = await refreshZkVaultSession(user.id, workspaceId);
    if (!sessionExp) {
      return { ok: false, error: 'Vault is locked. Please unlock first.' };
    }

    const parsed = revokeShareSchema.safeParse(rawInput);
    if (!parsed.success) {
      return { ok: false, error: 'Invalid revoke request.' };
    }

    const share = await prisma.vaultShare.findUnique({
      where: { id: parsed.data.shareId },
    });
    if (!share || share.workspaceId !== workspaceId) {
      return { ok: false, error: 'Share record not found.' };
    }

    const callerMember = await prisma.vaultMember.findUnique({
      where: { vaultId_userId: { vaultId: share.vaultId, userId: user.id } },
    });
    if (share.createdById !== user.id && callerMember?.role !== 'MANAGER') {
      return { ok: false, error: 'Forbidden: cannot revoke this share.' };
    }

    await prisma.vaultShare.update({
      where: { id: share.id },
      data: { revokedAt: new Date() },
    });

    await recordVaultAuditEvent({
      workspaceId,
      vaultId: share.vaultId,
      actorId: user.id,
      eventType: 'SHARE_REVOKED',
      targetId: share.id,
    });

    return { ok: true, data: { shareId: share.id, expiresAt: sessionExp } };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to revoke share.'),
    };
  }
}

export async function listSharedWithMeAction(): Promise<
  ActionResult<{ items: SharedWithMeItemDTO[]; expiresAt: number }>
> {
  try {
    const user = await requireAuth();
    const workspaceId = resolveVaultWorkspaceId(user.workspaceId);
    const sessionExp = await refreshZkVaultSession(user.id, workspaceId);
    if (!sessionExp) {
      return { ok: false, error: 'Vault is locked. Please unlock first.' };
    }

    const now = new Date();
    const recipientRows = await prisma.vaultShareRecipient.findMany({
      where: {
        userId: user.id,
        share: {
          workspaceId,
          kind: 'INTERNAL',
          revokedAt: null,
          OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
          sourceItem: { deletedAt: null },
        },
      },
      include: {
        share: {
          include: {
            createdBy: { select: { name: true, email: true } },
            sourceItem: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    const items: SharedWithMeItemDTO[] = [];
    for (const rec of recipientRows) {
      const src = rec.share.sourceItem;
      if (!src) continue;
      items.push({
        shareId: rec.shareId,
        permission: rec.share.permission as SharePermission,
        expiresAt: rec.share.expiresAt ? rec.share.expiresAt.toISOString() : null,
        sharedByName: rec.share.createdBy.name,
        sharedByEmail: rec.share.createdBy.email,
        wrappedItemKey: rec.wrappedKey,
        wrappingAlg: rec.wrappingAlg,
        item: {
          id: src.id,
          vaultId: src.vaultId,
          itemType: src.itemType as VaultItemType,
          favorite: src.favorite,
          encryptedPayload: src.encryptedPayload,
          payloadIv: src.payloadIv,
          payloadTag: src.payloadTag,
          wrappedItemKey: src.wrappedItemKey,
          keyIv: src.keyIv,
          keyTag: src.keyTag,
          aad: src.aad,
          keyVersion: src.keyVersion,
          legacySourceId: src.legacySourceId,
          createdAt: src.createdAt.toISOString(),
          updatedAt: src.updatedAt.toISOString(),
        },
      });
    }

    return { ok: true, data: { items, expiresAt: sessionExp } };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to load items shared with you.'),
    };
  }
}

export async function updateSharedItemPayloadAction(
  rawInput: unknown
): Promise<ActionResult<{ updatedAt: string; expiresAt: number }>> {
  try {
    const user = await requireAuth();
    const workspaceId = resolveVaultWorkspaceId(user.workspaceId);
    const sessionExp = await refreshZkVaultSession(user.id, workspaceId);
    if (!sessionExp) {
      return { ok: false, error: 'Vault is locked. Please unlock first.' };
    }

    const parsed = updateSharedItemPayloadSchema.safeParse(rawInput);
    if (!parsed.success) {
      return { ok: false, error: 'Invalid shared item update payload.' };
    }

    const input = parsed.data;
    const now = new Date();
    const recipient = await prisma.vaultShareRecipient.findUnique({
      where: { shareId_userId: { shareId: input.shareId, userId: user.id } },
      include: { share: true },
    });

    if (
      !recipient ||
      recipient.share.workspaceId !== workspaceId ||
      recipient.share.kind !== 'INTERNAL' ||
      recipient.share.revokedAt !== null ||
      (recipient.share.expiresAt && recipient.share.expiresAt <= now) ||
      recipient.share.permission !== 'EDIT' ||
      recipient.share.sourceItemId !== input.itemId ||
      recipient.share.vaultId !== input.vaultId
    ) {
      return { ok: false, error: 'Forbidden: edit permission on this share is invalid or expired.' };
    }

    const updated = await prisma.$transaction(async (tx) => {
      const existingItem = await findActiveVaultItemInTx(
        tx,
        input.itemId,
        input.vaultId
      );
      if (!existingItem) {
        return null;
      }
      const latestVersion = await tx.vaultItemVersion.findFirst({
        where: { itemId: existingItem.id },
        orderBy: { versionNumber: 'desc' },
        select: { versionNumber: true },
      });
      await tx.vaultItemVersion.create({
        data: {
          itemId: existingItem.id,
          vaultId: existingItem.vaultId,
          createdById: user.id,
          versionNumber: (latestVersion?.versionNumber ?? 0) + 1,
          itemType: existingItem.itemType,
          encryptedPayload: existingItem.encryptedPayload,
          payloadIv: existingItem.payloadIv,
          payloadTag: existingItem.payloadTag,
          wrappedItemKey: existingItem.wrappedItemKey,
          keyIv: existingItem.keyIv,
          keyTag: existingItem.keyTag,
          aad: existingItem.aad,
          keyVersion: existingItem.keyVersion,
        },
      });
      return tx.vaultItem.update({
        where: { id: input.itemId },
        data: {
          encryptedPayload: input.encryptedPayload,
          payloadIv: input.payloadIv,
          payloadTag: input.payloadTag,
        },
        select: { updatedAt: true },
      });
    });

    if (!updated) {
      return { ok: false, error: 'Shared vault item is deleted or unavailable.' };
    }

    await recordVaultAuditEvent({
      workspaceId,
      vaultId: input.vaultId,
      actorId: user.id,
      eventType: 'ITEM_UPDATED',
      targetId: input.itemId,
      metadata: { viaShareId: input.shareId },
    });

    return {
      ok: true,
      data: { updatedAt: updated.updatedAt.toISOString(), expiresAt: sessionExp },
    };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to update shared item.'),
    };
  }
}

/**
 * Public / recipient endpoint for External E2EE Share Links.
 * Never returns plaintext or original VaultItem rows; returns only the encrypted snapshot
 * whose decryption key resides exclusively in the URL `#fragment`.
 */
export async function accessExternalShareAction(
  rawInput: unknown
): Promise<ActionResult<ExternalSharePayloadResponse>> {
  try {
    const parsed = accessExternalShareSchema.safeParse(rawInput);
    if (!parsed.success) {
      return { ok: false, error: 'Invalid share link token.' };
    }

    const tokenHash = sha256HexServer(parsed.data.token);
    const share = await prisma.vaultShare.findUnique({
      where: { shareTokenHash: tokenHash },
    });

    if (!share || share.kind !== 'EXTERNAL') {
      return { ok: false, error: 'Share link not found.' };
    }
    if (share.revokedAt) {
      return { ok: false, error: 'This share link has been revoked.' };
    }
    if (share.expiresAt && share.expiresAt.getTime() <= Date.now()) {
      return { ok: false, error: 'This share link has expired.' };
    }
    if (share.oneTimeAccess && share.accessCount > 0) {
      return { ok: false, error: 'This one-time share link has already been viewed.' };
    }

    if (share.recipientEmailRestriction) {
      const provided = parsed.data.recipientEmail?.trim().toLowerCase();
      if (!provided) {
        return {
          ok: true,
          data: {
            encryptedSnapshot: '',
            snapshotIv: '',
            snapshotTag: '',
            expiresAt: share.expiresAt ? share.expiresAt.toISOString() : null,
            oneTimeAccess: share.oneTimeAccess,
            requiresEmail: true,
          },
        };
      }
      if (provided !== share.recipientEmailRestriction.toLowerCase()) {
        return { ok: false, error: 'Email address does not match link restriction.' };
      }
    }

    if (share.oneTimeAccess) {
      const updated = await prisma.vaultShare.updateMany({
        where: {
          id: share.id,
          revokedAt: null,
          accessCount: 0,
        },
        data: { accessCount: { increment: 1 } },
      });
      if (updated.count === 0) {
        return { ok: false, error: 'This one-time share link has already been viewed.' };
      }
    } else {
      await prisma.vaultShare.update({
        where: { id: share.id },
        data: { accessCount: { increment: 1 } },
      });
    }

    return {
      ok: true,
      data: {
        encryptedSnapshot: share.encryptedSnapshot,
        snapshotIv: share.snapshotIv,
        snapshotTag: share.snapshotTag,
        expiresAt: share.expiresAt ? share.expiresAt.toISOString() : null,
        oneTimeAccess: share.oneTimeAccess,
        requiresEmail: false,
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to access share link.'),
    };
  }
}
