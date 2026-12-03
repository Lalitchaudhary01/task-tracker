import * as OTPAuth from 'otpauth';
import type { DecryptedVaultPayload } from '../types';

export interface TotpConfig {
  secret: string;
  issuer?: string;
  account?: string;
  algorithm?: 'SHA1' | 'SHA256' | 'SHA512';
  digits?: 6 | 8;
  period?: number;
}

export interface TotpTokenState {
  code: string;
  formattedCode: string;
  remainingSeconds: number;
  period: number;
  progressPct: number;
  issuer: string;
  account: string;
  algorithm: 'SHA1' | 'SHA256' | 'SHA512';
  digits: 6 | 8;
}

export function normalizeBase32Secret(raw: string): string {
  return raw.trim().replace(/\s+/g, '').replace(/-/g, '').toUpperCase();
}

export function parseTotpInput(input: string): TotpConfig {
  const trimmed = input.trim();
  if (!trimmed) {
    throw new Error('TOTP secret or otpauth URI is required.');
  }

  if (trimmed.toLowerCase().startsWith('otpauth://')) {
    const parsed = OTPAuth.URI.parse(trimmed);
    if (!(parsed instanceof OTPAuth.TOTP)) {
      throw new Error('Only TOTP (otpauth://totp/...) URIs are supported.');
    }
    const alg = parsed.algorithm.toUpperCase();
    const algorithm: 'SHA1' | 'SHA256' | 'SHA512' =
      alg === 'SHA256' || alg === 'SHA512' ? alg : 'SHA1';
    const digits: 6 | 8 = parsed.digits === 8 ? 8 : 6;
    const period = parsed.period > 0 ? parsed.period : 30;

    return {
      secret: parsed.secret.base32,
      issuer: parsed.issuer || undefined,
      account: parsed.label || undefined,
      algorithm,
      digits,
      period,
    };
  }

  const normalized = normalizeBase32Secret(trimmed);
  if (!/^[A-Z2-7]+=*$/.test(normalized) || normalized.replace(/=+$/, '').length < 8) {
    throw new Error('Invalid Base32 TOTP secret.');
  }

  // Validate secret decoding via OTPAuth
  const secretObj = OTPAuth.Secret.fromBase32(normalized);
  return {
    secret: secretObj.base32,
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
  };
}

export function isValidTotpSecret(raw?: string): boolean {
  if (!raw || !raw.trim()) return false;
  try {
    parseTotpInput(raw);
    return true;
  } catch {
    return false;
  }
}

export function generateTotpToken(
  config: TotpConfig,
  nowMs = Date.now()
): TotpTokenState {
  const algorithm = config.algorithm ?? 'SHA1';
  const digits = config.digits === 8 ? 8 : 6;
  const period = config.period && config.period > 0 ? config.period : 30;
  const normalizedSecret = normalizeBase32Secret(config.secret);

  const totp = new OTPAuth.TOTP({
    issuer: config.issuer || 'ArthoVista',
    label: config.account || 'Account',
    algorithm,
    digits,
    period,
    secret: OTPAuth.Secret.fromBase32(normalizedSecret),
  });

  const code = totp.generate({ timestamp: nowMs });
  const epochSec = Math.floor(nowMs / 1000);
  const elapsed = epochSec % period;
  const remainingSeconds = period - elapsed;
  const progressPct = Math.round((remainingSeconds / period) * 100);

  const formattedCode =
    digits === 6
      ? `${code.slice(0, 3)} ${code.slice(3)}`
      : `${code.slice(0, 4)} ${code.slice(4)}`;

  return {
    code,
    formattedCode,
    remainingSeconds,
    period,
    progressPct,
    issuer: config.issuer || '',
    account: config.account || '',
    algorithm,
    digits,
  };
}

export function extractTotpConfigFromPayload(
  payload: DecryptedVaultPayload
): TotpConfig | null {
  if (!payload.totpSecret || !payload.totpSecret.trim()) return null;
  return {
    secret: payload.totpSecret,
    issuer: payload.totpIssuer || payload.title,
    account: payload.totpAccount || payload.username || payload.email || '',
    algorithm: payload.totpAlgorithm ?? 'SHA1',
    digits: payload.totpDigits ?? 6,
    period: payload.totpPeriod ?? 30,
  };
}
