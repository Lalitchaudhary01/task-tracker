import { prisma } from '@/lib/prisma';
import type { Prisma } from '@prisma/client';
import { getZkVaultSessionExpiry, setZkVaultSessionCookie } from '../lib/session';

export function resolveVaultWorkspaceId(workspaceId?: string | null): string {
  return workspaceId || 'default';
}

export async function refreshZkVaultSession(
  userId: string,
  workspaceId: string
): Promise<number | null> {
  const existing = await getZkVaultSessionExpiry(userId, workspaceId);
  if (!existing) return null;
  const account = await prisma.vaultAccount.findUnique({
    where: { userId },
    select: { inactivityMinutes: true },
  });
  return setZkVaultSessionCookie(
    userId,
    workspaceId,
    account?.inactivityMinutes ?? 15
  );
}

export async function findShareableWorkspaceUsers(workspaceId: string) {
  return prisma.user.findMany({
    where: {
      workspaceId,
      status: 'ACTIVE',
      deletedAt: null,
    },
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
}

export async function findValidInitializedWorkspaceUsers(
  workspaceId: string,
  userIds: string[]
) {
  if (userIds.length === 0) return [];
  return prisma.user.findMany({
    where: {
      id: { in: userIds },
      workspaceId,
      status: 'ACTIVE',
      deletedAt: null,
      vaultAccount: { workspaceId, publicKey: { not: '' } },
    },
    select: { id: true, name: true, email: true },
  });
}

export async function revokeUserVaultDevicesInTx(
  tx: Prisma.TransactionClient,
  userId: string
) {
  return tx.vaultDevice.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export async function findActiveVaultItemInTx(
  tx: Prisma.TransactionClient,
  itemId: string,
  vaultId: string
) {
  return tx.vaultItem.findFirst({
    where: { id: itemId, vaultId, deletedAt: null },
  });
}
