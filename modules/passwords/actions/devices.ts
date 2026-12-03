'use server';

import { cookies } from 'next/headers';
import { prisma } from '@/lib/prisma';
import { getActionErrorMessage, requireAuth } from '@/lib/rbac';
import type { ActionResult } from '@/types';
import { revokeDeviceSchema } from '../schemas';
import { recordVaultAuditEvent } from '../lib/audit';
import {
  clearZkVaultSessionCookie,
  getZkVaultSessionExpiry,
  setZkVaultSessionCookie,
  ZK_DEVICE_COOKIE_NAME,
} from '../lib/session';
import type { VaultDeviceDTO } from '../types';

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

export async function listVaultDevicesAction(): Promise<ActionResult<VaultDeviceDTO[]>> {
  try {
    const user = await requireAuth();
    const expiresAt = await refreshSessionOrFail(user.id);
    if (!expiresAt) {
      return { ok: false, error: 'Vault is locked. Please unlock first.' };
    }

    const cookieStore = await cookies();
    const currentDeviceToken = cookieStore.get(ZK_DEVICE_COOKIE_NAME)?.value ?? '';

    const devices = await prisma.vaultDevice.findMany({
      where: { userId: user.id, workspaceId: WORKSPACE_ID },
      orderBy: { lastActiveAt: 'desc' },
      take: 25,
    });

    return {
      ok: true,
      data: devices.map((d) => ({
        id: d.id,
        deviceLabel: d.deviceLabel,
        userAgent: d.userAgent,
        lastActiveAt: d.lastActiveAt.toISOString(),
        revokedAt: d.revokedAt ? d.revokedAt.toISOString() : null,
        createdAt: d.createdAt.toISOString(),
        isCurrent: Boolean(currentDeviceToken && d.deviceToken === currentDeviceToken),
      })),
    };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to load vault sessions.'),
    };
  }
}

export async function revokeVaultDeviceAction(
  rawInput: unknown
): Promise<ActionResult<{ deviceId: string; revokedSelf: boolean }>> {
  try {
    const user = await requireAuth();
    const expiresAt = await refreshSessionOrFail(user.id);
    if (!expiresAt) {
      return { ok: false, error: 'Vault is locked. Please unlock first.' };
    }

    const parsed = revokeDeviceSchema.safeParse(rawInput);
    if (!parsed.success) {
      return { ok: false, error: 'Invalid device revocation request.' };
    }

    const device = await prisma.vaultDevice.findFirst({
      where: { id: parsed.data.deviceId, userId: user.id },
    });
    if (!device) {
      return { ok: false, error: 'Device session not found.' };
    }

    await prisma.vaultDevice.update({
      where: { id: device.id },
      data: { revokedAt: new Date() },
    });

    const cookieStore = await cookies();
    const currentDeviceToken = cookieStore.get(ZK_DEVICE_COOKIE_NAME)?.value ?? '';
    const revokedSelf = Boolean(currentDeviceToken && device.deviceToken === currentDeviceToken);
    if (revokedSelf) {
      await clearZkVaultSessionCookie();
    }

    await recordVaultAuditEvent({
      workspaceId: WORKSPACE_ID,
      actorId: user.id,
      eventType: 'DEVICE_REVOKED',
      targetId: device.id,
      metadata: { deviceLabel: device.deviceLabel },
    });

    return { ok: true, data: { deviceId: device.id, revokedSelf } };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to revoke device session.'),
    };
  }
}
