import {
  createCipheriv,
  createDecipheriv,
  createHash,
  hkdfSync,
  randomBytes,
  randomInt,
} from 'node:crypto';
import * as OTPAuth from 'otpauth';
import QRCode from 'qrcode';
import { hashPassword, verifyPassword } from '@/lib/password';

export const TOTP_ISSUER = 'ArthoVista Vault';
export const TOTP_ALGORITHM = 'SHA1' as const;
export const TOTP_DIGITS = 6 as const;
export const TOTP_PERIOD_SECONDS = 30 as const;
export const TOTP_CLOCK_SKEW_WINDOW = 1 as const; // Allows ±1 step (±30s)
export const TOTP_CHALLENGE_TTL_SECONDS = 300; // 5 minutes
export const TOTP_RECOVERY_CODE_COUNT = 10;

const RECOVERY_CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

export interface TotpEncryptionStatus {
  configured: boolean;
  reason?: string;
}

function parseConfiguredTotpKeyBytes(raw: string): Buffer | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Accept 64-char hex, >=43 char base64 encoding 32+ bytes, or >=32 byte UTF-8 passphrase
  if (/^[0-9a-fA-F]{64,}$/.test(trimmed) && trimmed.length % 2 === 0) {
    const hexBuf = Buffer.from(trimmed, 'hex');
    if (hexBuf.length >= 32) return hexBuf;
  }

  if (/^[A-Za-z0-9+/=_-]{43,}$/.test(trimmed)) {
    try {
      const normalized = trimmed.replace(/-/g, '+').replace(/_/g, '/');
      const b64Buf = Buffer.from(normalized, 'base64');
      if (b64Buf.length >= 32) return b64Buf;
    } catch {
      // fall through to utf8 length check
    }
  }

  const utf8Buf = Buffer.from(trimmed, 'utf8');
  if (utf8Buf.length >= 32) return utf8Buf;
  return null;
}

/**
 * Inspects TOTP_ENCRYPTION_KEY strictly with NO hardcoded fallback.
 */
export function inspectTotpEncryptionConfig(
  envValue = process.env.TOTP_ENCRYPTION_KEY
): TotpEncryptionStatus {
  if (!envValue || !envValue.trim()) {
    return {
      configured: false,
      reason:
        'Authenticator MFA is unavailable: TOTP_ENCRYPTION_KEY is not configured on the server.',
    };
  }
  const keyBytes = parseConfiguredTotpKeyBytes(envValue);
  if (!keyBytes) {
    return {
      configured: false,
      reason:
        'Authenticator MFA configuration is invalid: TOTP_ENCRYPTION_KEY must decode to at least 32 bytes.',
    };
  }
  return { configured: true };
}

function deriveTotpAesKey(envValue = process.env.TOTP_ENCRYPTION_KEY): Buffer {
  const status = inspectTotpEncryptionConfig(envValue);
  const rawBytes = envValue ? parseConfiguredTotpKeyBytes(envValue) : null;
  if (!status.configured || !rawBytes) {
    throw new Error(
      status.reason ||
        'TOTP_ENCRYPTION_KEY environment variable must be configured.'
    );
  }
  return Buffer.from(
    hkdfSync(
      'sha256',
      rawBytes,
      'arthovista-totp-secret-encryption-v1',
      'aes-256-gcm',
      32
    )
  );
}

function buildTotpAad(userId: string, workspaceId: string): Buffer {
  return Buffer.from(`totp-v1:${workspaceId}:${userId}`, 'utf8');
}

export function encryptTotpSecretForUser(params: {
  secretBase32: string;
  userId: string;
  workspaceId: string;
  encryptionKeyOverride?: string;
}): {
  encryptedSecret: string;
  secretIv: string;
  secretTag: string;
} {
  const key = deriveTotpAesKey(params.encryptionKeyOverride);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(buildTotpAad(params.userId, params.workspaceId));
  const encrypted = Buffer.concat([
    cipher.update(params.secretBase32, 'utf8'),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return {
    encryptedSecret: encrypted.toString('base64'),
    secretIv: iv.toString('base64'),
    secretTag: tag.toString('base64'),
  };
}

export function decryptTotpSecretForUser(params: {
  encryptedSecret: string;
  secretIv: string;
  secretTag: string;
  userId: string;
  workspaceId: string;
  encryptionKeyOverride?: string;
}): string {
  const key = deriveTotpAesKey(params.encryptionKeyOverride);
  const iv = Buffer.from(params.secretIv, 'base64');
  const tag = Buffer.from(params.secretTag, 'base64');
  const encrypted = Buffer.from(params.encryptedSecret, 'base64');
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAAD(buildTotpAad(params.userId, params.workspaceId));
  decipher.setAuthTag(tag);
  const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
  return decrypted.toString('utf8');
}

export function generateServerTotpSecretBase32(): string {
  const bytes = randomBytes(20);
  const ab = bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength
  );
  return new OTPAuth.Secret({ buffer: ab }).base32;
}

export function createTotpInstance(params: {
  secretBase32: string;
  accountEmail: string;
  issuer?: string;
}): OTPAuth.TOTP {
  return new OTPAuth.TOTP({
    issuer: params.issuer || TOTP_ISSUER,
    label: params.accountEmail,
    algorithm: TOTP_ALGORITHM,
    digits: TOTP_DIGITS,
    period: TOTP_PERIOD_SECONDS,
    secret: OTPAuth.Secret.fromBase32(params.secretBase32),
  });
}

export function buildTotpOtpAuthUri(params: {
  secretBase32: string;
  accountEmail: string;
  issuer?: string;
}): string {
  return createTotpInstance(params).toString();
}

export async function generateTotpQrDataUrl(otpAuthUri: string): Promise<string> {
  return QRCode.toDataURL(otpAuthUri, {
    width: 220,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#0f172a',
      light: '#ffffff',
    },
  });
}

export function getTotpTimeStep(
  nowMs = Date.now(),
  periodSeconds = TOTP_PERIOD_SECONDS
): number {
  return Math.floor(nowMs / 1000 / periodSeconds);
}

export type VerifyTotpResult =
  | {
      valid: true;
      matchedStep: number;
      delta: number;
    }
  | {
      valid: false;
      reason: 'INVALID_FORMAT' | 'INVALID_OR_EXPIRED' | 'REPLAY_DETECTED';
      matchedStep?: number;
    };

export function verifyTotpToken(params: {
  secretBase32: string;
  token: string;
  nowMs?: number;
  window?: number;
  lastAcceptedTimeStep?: number | null;
}): VerifyTotpResult {
  const cleaned = params.token.trim();
  if (!/^\d{6}$/.test(cleaned)) {
    return { valid: false, reason: 'INVALID_FORMAT' };
  }

  const nowMs = params.nowMs ?? Date.now();
  const window = params.window ?? TOTP_CLOCK_SKEW_WINDOW;
  const totp = new OTPAuth.TOTP({
    issuer: TOTP_ISSUER,
    label: 'vault',
    algorithm: TOTP_ALGORITHM,
    digits: TOTP_DIGITS,
    period: TOTP_PERIOD_SECONDS,
    secret: OTPAuth.Secret.fromBase32(params.secretBase32),
  });

  const delta = totp.validate({
    token: cleaned,
    timestamp: nowMs,
    window,
  });

  if (delta === null) {
    return { valid: false, reason: 'INVALID_OR_EXPIRED' };
  }

  const currentStep = getTotpTimeStep(nowMs, TOTP_PERIOD_SECONDS);
  const matchedStep = currentStep + delta;

  if (
    params.lastAcceptedTimeStep !== null &&
    params.lastAcceptedTimeStep !== undefined &&
    matchedStep <= params.lastAcceptedTimeStep
  ) {
    return { valid: false, reason: 'REPLAY_DETECTED', matchedStep };
  }

  return { valid: true, matchedStep, delta };
}

export function normalizeRecoveryCode(raw: string): string {
  return raw.trim().replace(/[\s-]+/g, '').toUpperCase();
}

export function generateTotpRecoveryCodes(
  count = TOTP_RECOVERY_CODE_COUNT
): string[] {
  const codes: string[] = [];
  for (let i = 0; i < count; i++) {
    let raw = '';
    for (let j = 0; j < 12; j++) {
      raw += RECOVERY_CODE_ALPHABET[randomInt(0, RECOVERY_CODE_ALPHABET.length)];
    }
    codes.push(`${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`);
  }
  return codes;
}

export function hashTotpRecoveryCode(rawCode: string): string {
  const normalized = normalizeRecoveryCode(rawCode);
  return hashPassword(normalized);
}

export function verifyTotpRecoveryCode(
  rawCode: string,
  storedHash: string
): boolean {
  const normalized = normalizeRecoveryCode(rawCode);
  if (normalized.length < 8) return false;
  return verifyPassword(normalized, storedHash);
}

export type TotpChallengePurpose = 'LOGIN_OTP' | 'ENROLL_OTP' | 'ENROLL_ACK';

export function generateChallengeNonce(): string {
  return randomBytes(32).toString('base64url');
}

export function hashChallengeNonce(nonce: string): string {
  return createHash('sha256').update(nonce, 'utf8').digest('hex');
}

export function buildPurposeChallengeHash(
  purpose: TotpChallengePurpose,
  nonce: string
): string {
  return hashChallengeNonce(`${purpose}:${nonce}`);
}
