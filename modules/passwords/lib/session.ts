import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';
import { prisma } from '@/lib/prisma';

export const ZK_VAULT_COOKIE_NAME = 'arthovista_zk_unlock';
export const ZK_DEVICE_COOKIE_NAME = 'arthovista_zk_device';

function getSessionSecret(): string {
  const secret = process.env.AUTH_SECRET;
  if (secret && secret.trim().length > 0) {
    return secret;
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error('AUTH_SECRET environment variable must be configured.');
  }
  return 'local-dev-only-session-key';
}

interface ZkUnlockSessionPayload {
  userId: string;
  workspaceId: string;
  exp: number;
}

function signPayload(encoded: string): string {
  return createHmac('sha256', `${getSessionSecret()}:zk-unlock-session`)
    .update(encoded)
    .digest('base64url');
}

export async function setZkVaultSessionCookie(
  userId: string,
  workspaceId: string,
  ttlMinutes = 15
): Promise<number> {
  const ttlSeconds = Math.max(60, Math.min(7200, ttlMinutes * 60));
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const payload: ZkUnlockSessionPayload = { userId, workspaceId, exp };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = signPayload(encoded);
  const cookieStore = await cookies();
  cookieStore.set(ZK_VAULT_COOKIE_NAME, `${encoded}.${sig}`, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure: process.env.NODE_ENV === 'production',
    maxAge: ttlSeconds,
  });
  return exp;
}

export async function clearZkVaultSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(ZK_VAULT_COOKIE_NAME);
}

export function summarizeUserAgent(ua: string): string {
  const lower = ua.toLowerCase();
  const browser = lower.includes('edg/')
    ? 'Edge'
    : lower.includes('chrome/')
    ? 'Chrome'
    : lower.includes('firefox/')
    ? 'Firefox'
    : lower.includes('safari/')
    ? 'Safari'
    : 'Browser';
  const os = lower.includes('ipad')
    ? 'iPadOS'
    : lower.includes('iphone')
    ? 'iOS'
    : lower.includes('mac os')
    ? 'macOS'
    : lower.includes('windows')
    ? 'Windows'
    : lower.includes('linux')
    ? 'Linux'
    : 'Device';
  return `${browser} on ${os}`;
}

export async function getOrCreateVaultDeviceToken(): Promise<string> {
  const cookieStore = await cookies();
  const existing = cookieStore.get(ZK_DEVICE_COOKIE_NAME)?.value;
  if (existing && existing.length >= 16) {
    return existing;
  }
  const fresh = randomUUID();
  cookieStore.set(ZK_DEVICE_COOKIE_NAME, fresh, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 60 * 60 * 24 * 365,
  });
  return fresh;
}

export async function getZkVaultSessionExpiry(
  userId: string,
  workspaceId = 'default'
): Promise<number | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(ZK_VAULT_COOKIE_NAME)?.value;
  if (!token || !token.includes('.')) return null;

  const [encoded, sig] = token.split('.');
  if (!encoded || !sig) return null;

  try {
    const expectedSig = signPayload(encoded);
    const sigBuf = Buffer.from(sig);
    const expectedBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expectedBuf.length || !timingSafeEqual(sigBuf, expectedBuf)) {
      return null;
    }

    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    ) as ZkUnlockSessionPayload;
    if (
      parsed.userId !== userId ||
      parsed.workspaceId !== workspaceId ||
      typeof parsed.exp !== 'number'
    ) {
      return null;
    }
    if (parsed.exp <= Math.floor(Date.now() / 1000)) {
      return null;
    }

    // Check if the current device session has been explicitly revoked.
    const deviceToken = cookieStore.get(ZK_DEVICE_COOKIE_NAME)?.value;
    if (deviceToken) {
      const device = await prisma.vaultDevice.findUnique({
        where: { deviceToken },
        select: { userId: true, revokedAt: true },
      });
      if (device && device.userId === userId && device.revokedAt !== null) {
        return null;
      }
    }

    return parsed.exp;
  } catch {
    return null;
  }
}

/**
 * Progressive rate-limiting for failed Master Password / Secret Key unlock attempts.
 */
export function computeLockoutDurationMs(failedAttempts: number): number | null {
  if (failedAttempts < 5) return null;
  if (failedAttempts < 8) return 30 * 1000; // 30s
  if (failedAttempts < 11) return 2 * 60 * 1000; // 2m
  return 15 * 60 * 1000; // 15m
}
