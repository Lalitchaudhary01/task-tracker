const DEFAULT_FORBIDDEN_KEY_FRAGMENTS = [
  'token',
  'secret',
  'password',
  'passphrase',
  'privatekey',
  'apikey',
  'authorization',
  'cookie',
  'filebytes',
  'documentcontent',
  'rawcontent',
  'encryptionkey',
  'authproof',
  'recoverykey',
  'recoveryproof',
  'rawkey',
  'encryptedpayload',
  'wrappedkey',
  'wrappeditemkey',
  'cvv',
  'cardnumber',
  'recoverycode',
  'otpcode',
  'passcode',
  'otpauth',
] as const;

const EXACT_FORBIDDEN_KEYS = new Set(['dek', 'otp', 'totp']);

export function isForbiddenAuditKey(key: string): boolean {
  const lower = key.toLowerCase();
  const normalized = lower.replace(/[-_]/g, '');
  if (EXACT_FORBIDDEN_KEYS.has(normalized)) return true;
  return DEFAULT_FORBIDDEN_KEY_FRAGMENTS.some((frag) =>
    normalized.includes(frag)
  );
}

export function sanitizeAuditString(val: string): string {
  return val
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/=]+/gi, 'Bearer [REDACTED]')
    .replace(/ya29\.[A-Za-z0-9\-._~+/=]+/g, '[REDACTED_ACCESS_TOKEN]')
    .replace(/1\/\/[A-Za-z0-9\-._~+/=]+/g, '[REDACTED_REFRESH_TOKEN]')
    .replace(
      /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
      '[REDACTED_PRIVATE_KEY]'
    );
}

export interface SanitizeAuditOptions {
  maxDepth?: number;
  truncatedMarker?: unknown;
}

function sanitizeValueInternal(
  value: unknown,
  depth: number,
  maxDepth: number,
  truncatedMarker: unknown
): unknown {
  if (depth > maxDepth) return truncatedMarker;
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') return sanitizeAuditString(value);
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) {
    return value
      .slice(0, 50)
      .map((item) =>
        sanitizeValueInternal(item, depth + 1, maxDepth, truncatedMarker)
      );
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (isForbiddenAuditKey(k)) continue;
      const cleaned = sanitizeValueInternal(
        v,
        depth + 1,
        maxDepth,
        truncatedMarker
      );
      if (cleaned !== undefined) {
        out[k] = cleaned;
      }
    }
    return out;
  }
  return String(value);
}

export function sanitizeSharedAuditMetadata(
  input?: Record<string, unknown>,
  options: SanitizeAuditOptions = {}
): Record<string, unknown> {
  if (!input) return {};
  const maxDepth = options.maxDepth ?? 5;
  const truncatedMarker =
    'truncatedMarker' in options ? options.truncatedMarker : '[TRUNCATED]';
  return (
    (sanitizeValueInternal(
      input,
      0,
      maxDepth,
      truncatedMarker
    ) as Record<string, unknown>) ?? {}
  );
}
