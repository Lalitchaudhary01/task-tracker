import { prisma } from '@/lib/prisma';
import { getZkVaultSessionExpiry } from '../lib/session';
import type { VaultRole } from '../types';

export const VAULT_WORKSPACE_ID = 'default';

export async function requireActiveVaultSession(userId: string): Promise<number> {
  const exp = await getZkVaultSessionExpiry(userId, VAULT_WORKSPACE_ID);
  if (!exp) {
    throw new Error('Vault is locked. Please unlock first.');
  }
  return exp;
}

export async function assertVaultAccess(
  vaultId: string,
  userId: string,
  allowedRoles?: VaultRole[]
) {
  const membership = await prisma.vaultMember.findUnique({
    where: { vaultId_userId: { vaultId, userId } },
    include: { vault: true },
  });

  if (!membership || membership.vault.workspaceId !== VAULT_WORKSPACE_ID) {
    throw new Error('Forbidden: vault membership required.');
  }

  if (allowedRoles && !allowedRoles.includes(membership.role as VaultRole)) {
    throw new Error('Forbidden: insufficient vault permissions.');
  }

  return membership;
}
