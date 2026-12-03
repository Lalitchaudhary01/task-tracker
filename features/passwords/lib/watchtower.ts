import type { DecryptedVaultItem } from '../types';
import { estimatePasswordStrength } from './password-generator';

export interface WatchtowerIssueItem {
  item: DecryptedVaultItem;
  reason: string;
  breachCount?: number;
  daysOld?: number;
  daysUntilExpiry?: number;
}

export interface WatchtowerReport {
  securityScore: number;
  totalAnalyzed: number;
  weakPasswords: WatchtowerIssueItem[];
  reusedGroups: Array<{ items: DecryptedVaultItem[] }>;
  reusedItemCount: number;
  oldPasswords: WatchtowerIssueItem[];
  missing2FA: WatchtowerIssueItem[];
  expiringCredentials: WatchtowerIssueItem[];
  incompleteCredentials: WatchtowerIssueItem[];
  compromisedPasswords: WatchtowerIssueItem[];
  recommendations: string[];
}

const OLD_PASSWORD_DAYS = 180;
const EXPIRING_SOON_DAYS = 30;

function extractPrimaryPassword(item: DecryptedVaultItem): string | null {
  const p = item.payload;
  switch (p.type) {
    case 'login':
    case 'database':
      return p.password || null;
    case 'wifi':
      return p.securityType === 'Open' ? null : p.password || null;
    case 'api_key':
      return p.apiSecret || p.apiKey || null;
    case 'ssh_key':
      return p.passphrase || null;
    default:
      return null;
  }
}

function parseExpiryDate(raw?: string): Date | null {
  const trimmed = raw?.trim() ?? '';
  if (!trimmed) return null;

  // Support MM/YY or MM/YYYY (credit cards)
  const mmYy = trimmed.match(/^(\d{1,2})\s*\/\s*(\d{2}|\d{4})$/);
  if (mmYy) {
    const month = Number(mmYy[1]);
    let year = Number(mmYy[2]);
    if (year < 100) year += 2000;
    if (month >= 1 && month <= 12) {
      // End of expiration month
      return new Date(Date.UTC(year, month, 0, 23, 59, 59));
    }
  }

  // Support YYYY-MM-DD
  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed;
  }
  return null;
}

/**
 * Pure local Watchtower analysis over already-decrypted items.
 * Never transmits plaintext secrets to the application server.
 */
export function analyzeVaultHealth(
  items: DecryptedVaultItem[],
  nowMs = Date.now(),
  breachMap?: Map<string, number>
): WatchtowerReport {
  const weakPasswords: WatchtowerIssueItem[] = [];
  const oldPasswords: WatchtowerIssueItem[] = [];
  const missing2FA: WatchtowerIssueItem[] = [];
  const expiringCredentials: WatchtowerIssueItem[] = [];
  const incompleteCredentials: WatchtowerIssueItem[] = [];
  const compromisedPasswords: WatchtowerIssueItem[] = [];

  const reuseBuckets = new Map<string, DecryptedVaultItem[]>();

  for (const item of items) {
    const p = item.payload;
    const primaryPw = extractPrimaryPassword(item);

    if (primaryPw) {
      const strength = estimatePasswordStrength(primaryPw);
      if (strength.score <= 2) {
        weakPasswords.push({
          item,
          reason: `${strength.label} (${strength.entropyBits} bits entropy)`,
        });
      }

      const bucket = reuseBuckets.get(primaryPw) ?? [];
      bucket.push(item);
      reuseBuckets.set(primaryPw, bucket);

      const updatedMs = new Date(item.updatedAt).getTime();
      if (!Number.isNaN(updatedMs)) {
        const daysOld = Math.floor((nowMs - updatedMs) / (1000 * 60 * 60 * 24));
        if (daysOld >= OLD_PASSWORD_DAYS) {
          oldPasswords.push({
            item,
            daysOld,
            reason: `Last rotated ${daysOld} days ago`,
          });
        }
      }

      const breachCount = breachMap?.get(item.id) ?? 0;
      if (breachCount > 0) {
        compromisedPasswords.push({
          item,
          breachCount,
          reason: `Seen ${breachCount.toLocaleString()} time(s) in known breaches`,
        });
      }
    }

    if (p.type === 'login' && (!p.totpSecret || !p.totpSecret.trim())) {
      missing2FA.push({
        item,
        reason: 'No TOTP authenticator code configured',
      });
    }

    // Expiring cards or API keys
    const expDate =
      p.type === 'card'
        ? parseExpiryDate(p.expiryDate)
        : p.type === 'api_key'
        ? parseExpiryDate(p.expirationDate)
        : null;
    if (expDate) {
      const daysUntilExpiry = Math.ceil((expDate.getTime() - nowMs) / (1000 * 60 * 60 * 24));
      if (daysUntilExpiry <= EXPIRING_SOON_DAYS) {
        expiringCredentials.push({
          item,
          daysUntilExpiry,
          reason:
            daysUntilExpiry < 0
              ? `Expired ${Math.abs(daysUntilExpiry)} day(s) ago`
              : daysUntilExpiry === 0
              ? 'Expires today'
              : `Expires in ${daysUntilExpiry} day(s)`,
        });
      }
    }

    // Incomplete credentials
    const missingFields: string[] = [];
    if (p.type === 'login') {
      if (!p.username?.trim() && !p.email?.trim()) missingFields.push('username/email');
      if (!p.password) missingFields.push('password');
    } else if (p.type === 'card') {
      if (!p.cardNumber?.trim()) missingFields.push('card number');
      if (!p.cvv?.trim()) missingFields.push('CVV');
      if (!p.expiryDate?.trim()) missingFields.push('expiration date');
    } else if (p.type === 'api_key') {
      if (!p.apiKey?.trim()) missingFields.push('API key');
      if (!p.apiSecret?.trim()) missingFields.push('API secret');
    } else if (p.type === 'database') {
      if (!p.host?.trim()) missingFields.push('host');
      if (!p.password) missingFields.push('password');
    } else if (p.type === 'wifi') {
      if (!p.networkName?.trim()) missingFields.push('SSID');
      if (p.securityType !== 'Open' && !p.password) missingFields.push('password');
    }
    if (missingFields.length > 0) {
      incompleteCredentials.push({
        item,
        reason: `Missing ${missingFields.join(', ')}`,
      });
    }
  }

  const reusedGroups = Array.from(reuseBuckets.values())
    .filter((group) => group.length >= 2)
    .map((group) => ({ items: group }));

  const reusedItemCount = reusedGroups.reduce((acc, g) => acc + g.items.length, 0);

  let score = 100;
  if (items.length > 0) {
    score -= compromisedPasswords.length * 25;
    score -= weakPasswords.length * 12;
    score -= reusedGroups.length * 14;
    score -= oldPasswords.length * 5;
    score -= missing2FA.length * 4;
    score -= expiringCredentials.length * 8;
    score -= incompleteCredentials.length * 5;
  }
  const securityScore = Math.max(0, Math.min(100, Math.round(score)));

  const recommendations: string[] = [];
  if (compromisedPasswords.length > 0) {
    recommendations.push(
      `Rotate ${compromisedPasswords.length} compromised credential(s) immediately.`
    );
  }
  if (reusedGroups.length > 0) {
    recommendations.push(
      `Replace reused passwords across ${reusedItemCount} items with unique generated credentials.`
    );
  }
  if (weakPasswords.length > 0) {
    recommendations.push(
      `Strengthen ${weakPasswords.length} weak password(s) using the Cryptographic Generator.`
    );
  }
  if (missing2FA.length > 0) {
    recommendations.push(
      `Add TOTP 2FA secrets to ${missing2FA.length} login item(s) for stronger account protection.`
    );
  }
  if (expiringCredentials.length > 0) {
    recommendations.push(
      `Renew ${expiringCredentials.length} expiring or expired card(s) / API key(s).`
    );
  }
  if (oldPasswords.length > 0) {
    recommendations.push(
      `Rotate ${oldPasswords.length} credential(s) older than ${OLD_PASSWORD_DAYS} days.`
    );
  }
  if (recommendations.length === 0 && items.length > 0) {
    recommendations.push('Great security posture — keep 2FA enabled and run periodic breach checks.');
  }

  return {
    securityScore,
    totalAnalyzed: items.length,
    weakPasswords,
    reusedGroups,
    reusedItemCount,
    oldPasswords,
    missing2FA,
    expiringCredentials,
    incompleteCredentials,
    compromisedPasswords,
    recommendations,
  };
}

/**
 * Computes uppercase SHA-1 hex digest locally via Web Crypto for HIBP k-anonymity lookup.
 */
export async function sha1UpperHex(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await globalThis.crypto.subtle.digest('SHA-1', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
}

export function parseHibpRangeResponse(body: string, suffixUpper: string): number {
  const lines = body.split(/\r?\n/);
  for (const line of lines) {
    const [hashSuffix, countStr] = line.trim().split(':');
    if (hashSuffix?.toUpperCase() === suffixUpper) {
      const parsed = Number(countStr);
      return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
    }
  }
  return 0;
}

export interface BreachCheckResult {
  breachMap: Map<string, number>;
  checkedCount: number;
  failedPrefixes: number;
  prefixesSent: string[];
}

/**
 * Have I Been Pwned k-Anonymity check:
 * - Never sends complete passwords or complete SHA-1 hashes.
 * - Sends ONLY the first 5 hex characters (prefix) to `/range/{prefix}`.
 * - Compares the 35-character suffix locally in browser memory.
 */
export async function checkPasswordBreachesKAnonymity(
  items: DecryptedVaultItem[],
  fetchImpl: typeof fetch = globalThis.fetch
): Promise<BreachCheckResult> {
  const breachMap = new Map<string, number>();
  const prefixCache = new Map<string, string>();
  const prefixesSent: string[] = [];
  let checkedCount = 0;
  let failedPrefixes = 0;

  for (const item of items) {
    const pw = extractPrimaryPassword(item);
    if (!pw) continue;

    const fullHash = await sha1UpperHex(pw);
    const prefix = fullHash.slice(0, 5);
    const suffix = fullHash.slice(5);

    let rangeBody = prefixCache.get(prefix);
    if (rangeBody === undefined) {
      try {
        const response = await fetchImpl(
          `https://api.pwnedpasswords.com/range/${prefix}`,
          {
            method: 'GET',
            headers: {
              'Add-Padding': 'true',
            },
          }
        );
        if (!response.ok) {
          failedPrefixes += 1;
          continue;
        }
        rangeBody = await response.text();
        prefixCache.set(prefix, rangeBody);
        prefixesSent.push(prefix);
      } catch {
        failedPrefixes += 1;
        continue;
      }
    }

    checkedCount += 1;
    const count = parseHibpRangeResponse(rangeBody, suffix);
    if (count > 0) {
      breachMap.set(item.id, count);
    }
  }

  return {
    breachMap,
    checkedCount,
    failedPrefixes,
    prefixesSent,
  };
}
