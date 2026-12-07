import { createHash } from 'node:crypto';
import { headers } from 'next/headers';

export interface LoginRateLimitResult {
  allowed: boolean;
  retryAfterSeconds: number;
  backend: 'memory';
}

const WINDOW_MS = 10 * 60_000;
const WINDOW_SECONDS = Math.ceil(WINDOW_MS / 1000);
const MAX_ATTEMPTS_PER_ACCOUNT_CTX = 8;
const MAX_ATTEMPTS_PER_IP = 30;
const MAX_REGISTRATIONS_PER_IP = 15;
const MAX_STORE_KEYS = 2000;

/**
 * Process-local sliding-window auth throttle (Next.js + PostgreSQL architecture,
 * zero external Redis/cache dependencies).
 */
const memoryStore = new Map<string, { count: number; resetAt: number }>();

function hashContextValue(value: string): string {
  return createHash('sha256').update(value).digest('hex').slice(0, 16);
}

export async function getLoginRequestFingerprint(): Promise<string> {
  try {
    const hdrs = await headers();
    const forwardedFor = hdrs.get('x-forwarded-for')?.split(',')[0]?.trim();
    const realIp = hdrs.get('x-real-ip')?.trim();
    const userAgent = hdrs.get('user-agent')?.trim() ?? 'unknown-ua';
    const rawIp = forwardedFor || realIp || 'local';
    return hashContextValue(`${rawIp}|${userAgent.slice(0, 80)}`);
  } catch {
    return 'test-context';
  }
}

function readMemoryCount(key: string, now = Date.now()): number {
  const entry = memoryStore.get(key);
  if (!entry) return 0;
  if (now >= entry.resetAt) {
    memoryStore.delete(key);
    return 0;
  }
  return entry.count;
}

function incrementMemoryKey(
  key: string,
  now = Date.now()
): { count: number; resetAt: number } {
  const existing = memoryStore.get(key);
  if (!existing || now >= existing.resetAt) {
    if (memoryStore.size >= MAX_STORE_KEYS) {
      const oldestKey = memoryStore.keys().next().value;
      if (oldestKey) memoryStore.delete(oldestKey);
    }
    const fresh = { count: 1, resetAt: now + WINDOW_MS };
    memoryStore.set(key, fresh);
    return fresh;
  }
  existing.count += 1;
  return existing;
}

function buildLoginKeys(normalizedEmail: string, fingerprint: string) {
  const acctHash = hashContextValue(normalizedEmail);
  return {
    accountContextKey: `rl:login:acct:${acctHash}:${fingerprint}`,
    ipKey: `rl:login:ip:${fingerprint}`,
  };
}

function buildRegistrationKey(fingerprint: string): string {
  return `rl:reg:ip:${fingerprint}`;
}

export async function checkLoginThrottle(
  normalizedEmail: string,
  fingerprint?: string
): Promise<LoginRateLimitResult> {
  const fp = fingerprint ?? (await getLoginRequestFingerprint());
  const { accountContextKey, ipKey } = buildLoginKeys(normalizedEmail, fp);
  const now = Date.now();
  const acctCount = readMemoryCount(accountContextKey, now);
  const ipCount = readMemoryCount(ipKey, now);
  const entry = memoryStore.get(accountContextKey) ?? memoryStore.get(ipKey);
  const retryAfterSeconds = entry
    ? Math.max(1, Math.ceil((entry.resetAt - now) / 1000))
    : WINDOW_SECONDS;

  return {
    allowed:
      acctCount < MAX_ATTEMPTS_PER_ACCOUNT_CTX && ipCount < MAX_ATTEMPTS_PER_IP,
    retryAfterSeconds,
    backend: 'memory',
  };
}

export async function recordLoginFailure(
  normalizedEmail: string,
  fingerprint?: string
): Promise<void> {
  const fp = fingerprint ?? (await getLoginRequestFingerprint());
  const { accountContextKey, ipKey } = buildLoginKeys(normalizedEmail, fp);
  const now = Date.now();
  incrementMemoryKey(accountContextKey, now);
  incrementMemoryKey(ipKey, now);
}

export async function clearLoginThrottle(
  normalizedEmail: string,
  fingerprint?: string
): Promise<void> {
  const fp = fingerprint ?? (await getLoginRequestFingerprint());
  const { accountContextKey } = buildLoginKeys(normalizedEmail, fp);
  memoryStore.delete(accountContextKey);
}

export async function checkRegistrationThrottle(
  fingerprint?: string
): Promise<LoginRateLimitResult> {
  const fp = fingerprint ?? (await getLoginRequestFingerprint());
  const regKey = buildRegistrationKey(fp);
  const now = Date.now();
  const count = readMemoryCount(regKey, now);
  const entry = memoryStore.get(regKey);
  const retryAfterSeconds = entry
    ? Math.max(1, Math.ceil((entry.resetAt - now) / 1000))
    : WINDOW_SECONDS;

  return {
    allowed: count < MAX_REGISTRATIONS_PER_IP,
    retryAfterSeconds,
    backend: 'memory',
  };
}

export async function recordRegistrationAttempt(
  fingerprint?: string
): Promise<void> {
  const fp = fingerprint ?? (await getLoginRequestFingerprint());
  incrementMemoryKey(buildRegistrationKey(fp), Date.now());
}

export function resetInMemoryLoginThrottleForTests(): void {
  memoryStore.clear();
}
