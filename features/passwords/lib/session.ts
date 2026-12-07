import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';
import { prisma } from '@/lib/prisma';
import type { TotpChallengePurpose } from './totp-server';

export const ZK_VAULT_COOKIE_NAME = 'arthovista_zk_unlock';
export const ZK_DEVICE_COOKIE_NAME = 'arthovista_zk_device';
export const ZK_TOTP_CHALLENGE_COOKIE_NAME = 'arthovista_zk_totp_challenge';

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

export interface ZkUnlockSessionPayload {
  userId: string;
  workspaceId: string;
  exp: number;
  iat?: number;
  mfaVerified?: boolean;
}

export interface ZkTotpChallengePayload {
  challengeId: string;
  userId: string;
  workspaceId: string;
  tokenVersion: number;
  challengeNonce: string;
  purpose: TotpChallengePurpose;
  exp: number;
}

function signPayload(encoded: string): string {
  return createHmac('sha256', `${getSessionSecret()}:zk-unlock-session`)
    .update(encoded)
    .digest('base64url');
}

function signTotpChallengePayload(
  encoded: string,
  purpose: TotpChallengePurpose
): string {
  return createHmac('sha256', `${getSessionSecret()}:zk-totp-challenge-v2:${purpose}`)
    .update(encoded)
    .digest('base64url');
}

export async function setVaultTotpChallengeCookie(params: {
  challengeId: string;
  userId: string;
  workspaceId: string;
  tokenVersion: number;
  challengeNonce: string;
  purpose?: TotpChallengePurpose;
  ttlSeconds?: number;
}): Promise<number> {
  const ttlSeconds = Math.max(60, Math.min(600, params.ttlSeconds ?? 300));
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const purpose: TotpChallengePurpose = params.purpose ?? 'LOGIN_OTP';
  const payload: ZkTotpChallengePayload = {
    challengeId: params.challengeId,
    userId: params.userId,
    workspaceId: params.workspaceId,
    tokenVersion: params.tokenVersion,
    challengeNonce: params.challengeNonce,
    purpose,
    exp,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = signTotpChallengePayload(encoded, purpose);
  const cookieStore = await cookies();
  cookieStore.set(ZK_TOTP_CHALLENGE_COOKIE_NAME, `${encoded}.${sig}`, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure: process.env.NODE_ENV === 'production',
    maxAge: ttlSeconds,
  });
  return exp;
}

export async function getVerifiedVaultTotpChallengeCookie(
  expectedUserId: string,
  expectedWorkspaceId = 'default',
  expectedTokenVersion?: number,
  expectedPurpose: TotpChallengePurpose = 'LOGIN_OTP'
): Promise<ZkTotpChallengePayload | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(ZK_TOTP_CHALLENGE_COOKIE_NAME)?.value;
  if (!token || !token.includes('.')) return null;

  const [encoded, sig] = token.split('.');
  if (!encoded || !sig) return null;

  try {
    const expectedSig = signTotpChallengePayload(encoded, expectedPurpose);
    const sigBuf = Buffer.from(sig);
    const expectedBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expectedBuf.length || !timingSafeEqual(sigBuf, expectedBuf)) {
      return null;
    }

    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    ) as ZkTotpChallengePayload;

    if (
      !parsed.challengeId ||
      parsed.userId !== expectedUserId ||
      parsed.workspaceId !== expectedWorkspaceId ||
      parsed.purpose !== expectedPurpose ||
      typeof parsed.tokenVersion !== 'number' ||
      (expectedTokenVersion !== undefined &&
        parsed.tokenVersion !== expectedTokenVersion) ||
      !parsed.challengeNonce ||
      typeof parsed.exp !== 'number'
    ) {
      return null;
    }
    if (parsed.exp <= Math.floor(Date.now() / 1000)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function clearVaultTotpChallengeCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(ZK_TOTP_CHALLENGE_COOKIE_NAME);
}

export function validateZkSessionState(params: {
  payload: ZkUnlockSessionPayload | null;
  expectedUserId: string;
  expectedWorkspaceId: string;
  nowSec?: number;
  device?: { userId: string; revokedAt: Date | null } | null;
  totpSecurity?: {
    workspaceId: string;
    isEnabled: boolean;
    enrolledAt: Date | null;
  } | null;
}): { valid: boolean; exp: number | null; reason?: string } {
  const { payload, expectedUserId, expectedWorkspaceId } = params;
  const nowSec = params.nowSec ?? Math.floor(Date.now() / 1000);

  if (
    !payload ||
    payload.userId !== expectedUserId ||
    payload.workspaceId !== expectedWorkspaceId ||
    typeof payload.exp !== 'number'
  ) {
    return { valid: false, exp: null, reason: 'INVALID_PAYLOAD' };
  }

  if (payload.exp <= nowSec) {
    return { valid: false, exp: null, reason: 'EXPIRED' };
  }

  if (
    params.device &&
    params.device.userId === expectedUserId &&
    params.device.revokedAt !== null
  ) {
    return { valid: false, exp: null, reason: 'DEVICE_REVOKED' };
  }

  // Mandatory Authenticator MFA: no unlocked vault session is valid unless TOTP is
  // enrolled for this workspace, MFA was verified, and the token post-dates enrollment.
  if (
    !params.totpSecurity?.isEnabled ||
    params.totpSecurity.workspaceId !== expectedWorkspaceId
  ) {
    return { valid: false, exp: null, reason: 'MFA_ENROLLMENT_REQUIRED' };
  }
  if (!payload.mfaVerified) {
    return { valid: false, exp: null, reason: 'MFA_REQUIRED' };
  }
  if (
    !params.totpSecurity.enrolledAt ||
    !payload.iat ||
    payload.iat < params.totpSecurity.enrolledAt.getTime()
  ) {
    return { valid: false, exp: null, reason: 'PRE_TOTP_ENROLLMENT_SESSION' };
  }

  return { valid: true, exp: payload.exp };
}

async function readVerifiedRawUnlockPayload(): Promise<ZkUnlockSessionPayload | null> {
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

    return JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    ) as ZkUnlockSessionPayload;
  } catch {
    return null;
  }
}

export async function setZkVaultSessionCookie(
  userId: string,
  workspaceId: string,
  ttlMinutes = 15,
  options?: {
    mfaVerified?: boolean;
    issuedAtMs?: number;
  }
): Promise<number> {
  const ttlSeconds = Math.max(60, Math.min(7200, ttlMinutes * 60));
  const nowMs = Date.now();
  const exp = Math.floor(nowMs / 1000) + ttlSeconds;

  let mfaVerified = options?.mfaVerified;
  let iat = options?.issuedAtMs;

  // Preserve original mfaVerified & iat across sliding-window refreshes so a refresh
  // never upgrades a non-MFA session nor extends past TOTP re-enrollment invalidation.
  if (mfaVerified === undefined || iat === undefined) {
    const existing = await readVerifiedRawUnlockPayload().catch(() => null);
    if (
      existing &&
      existing.userId === userId &&
      existing.workspaceId === workspaceId
    ) {
      if (mfaVerified === undefined) mfaVerified = Boolean(existing.mfaVerified);
      if (iat === undefined) iat = existing.iat ?? nowMs;
    }
  }

  const payload: ZkUnlockSessionPayload = {
    userId,
    workspaceId,
    exp,
    iat: iat ?? nowMs,
    mfaVerified: Boolean(mfaVerified),
  };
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
  const parsed = await readVerifiedRawUnlockPayload();
  if (!parsed) return null;

  const cookieStore = await cookies();
  const deviceToken = cookieStore.get(ZK_DEVICE_COOKIE_NAME)?.value;

  const [device, totpSecurity] = await Promise.all([
    deviceToken
      ? prisma.vaultDevice.findUnique({
          where: { deviceToken },
          select: { userId: true, revokedAt: true },
        })
      : Promise.resolve(null),
    prisma.userTotpSecurity.findUnique({
      where: { userId },
      select: { workspaceId: true, isEnabled: true, enrolledAt: true },
    }),
  ]);

  const check = validateZkSessionState({
    payload: parsed,
    expectedUserId: userId,
    expectedWorkspaceId: workspaceId,
    device,
    totpSecurity,
  });

  return check.valid ? check.exp : null;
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
