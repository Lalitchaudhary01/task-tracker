import { headers } from 'next/headers';
import { prisma } from '@/lib/prisma';
import { recordVaultAuditEvent } from './audit';
import {
  clearVaultTotpChallengeCookie,
  getOrCreateVaultDeviceToken,
  setZkVaultSessionCookie,
  summarizeUserAgent,
} from './session';
import type { VaultIconName, VaultRole, VaultSummaryDTO } from '../types';

export async function revokeOpenTotpChallenges(
  userId: string,
  workspaceId: string
): Promise<void> {
  await prisma.vaultTotpChallenge.updateMany({
    where: {
      userId,
      workspaceId,
      consumedAt: null,
    },
    data: { consumedAt: new Date() },
  });
}

export async function completeServerVaultUnlock(params: {
  userId: string;
  workspaceId: string;
  inactivityMinutes: number;
  method: 'TOTP' | 'RECOVERY_CODE';
}): Promise<{
  vaults: VaultSummaryDTO[];
  archivedVaults: VaultSummaryDTO[];
  expiresAt: number;
  inactivityMinutes: number;
}> {
  const { userId, workspaceId, inactivityMinutes } = params;

  const memberships = await prisma.vaultMember.findMany({
    where: {
      userId,
      vault: {
        workspaceId,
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
            where: { userId },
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

  const totpSecurity = await prisma.userTotpSecurity.findUnique({
    where: { userId },
    select: { isEnabled: true, workspaceId: true },
  });
  if (!totpSecurity?.isEnabled || totpSecurity.workspaceId !== workspaceId) {
    throw new Error('Authenticator MFA enrollment is required before unlocking the vault.');
  }

  const expiresAt = await setZkVaultSessionCookie(
    userId,
    workspaceId,
    inactivityMinutes,
    {
      mfaVerified: true,
      issuedAtMs: Date.now(),
    }
  );
  await clearVaultTotpChallengeCookie();

  const [deviceToken, hdrs] = await Promise.all([
    getOrCreateVaultDeviceToken(),
    headers(),
  ]);
  const userAgent = (hdrs.get('user-agent') ?? '').slice(0, 250);

  await prisma.vaultDevice.upsert({
    where: { deviceToken },
    create: {
      userId,
      workspaceId,
      deviceToken,
      deviceLabel: summarizeUserAgent(userAgent),
      userAgent,
      lastActiveAt: new Date(),
    },
    update: {
      userId,
      deviceLabel: summarizeUserAgent(userAgent),
      userAgent,
      lastActiveAt: new Date(),
      revokedAt: null,
    },
  });

  await recordVaultAuditEvent({
    workspaceId,
    vaultId: vaults[0]?.id ?? null,
    actorId: userId,
    eventType: 'VAULT_UNLOCKED',
    metadata: {
      vaultCount: vaults.length,
      mfaMethod: params.method,
    },
  });

  return {
    vaults,
    archivedVaults,
    expiresAt,
    inactivityMinutes,
  };
}
