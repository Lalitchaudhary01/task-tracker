import { createHash } from 'node:crypto';
import { headers } from 'next/headers';

export interface LoginRateLimitResult {
  allowed: boolean;
  retryAfterSeconds: number;
  backend: 'redis-rest' | 'memory-fallback';
}

const WINDOW_MS = 10 * 60_000;
const WINDOW_SECONDS = Math.ceil(WINDOW_MS / 1000);
const MAX_ATTEMPTS_PER_ACCOUNT_CTX = 8;
const MAX_ATTEMPTS_PER_IP = 30;

/**
 * Single-instance in-memory sliding-window store used ONLY when a distributed Redis
 * REST backend (`RATE_LIMIT_REDIS_REST_URL` / `UPSTASH_REDIS_REST_URL`) is not
 * configured. Limitation: counters reset on cold restart and are not shared across
 * horizontally scaled server instances.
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
    // Outside request context (e.g. CLI tests)
    return 'test-context';
  }
}

function getRedisConfig(): { url: string; token: string } | null {
  const url =
    process.env.RATE_LIMIT_REDIS_REST_URL ?? process.env.UPSTASH_REDIS_REST_URL;
  const token =
    process.env.RATE_LIMIT_REDIS_REST_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;
  return { url: url.replace(/\/$/, ''), token };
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

function incrementMemoryKey(key: string, now = Date.now()): { count: number; resetAt: number } {
  const existing = memoryStore.get(key);
  if (!existing || now >= existing.resetAt) {
    const fresh = { count: 1, resetAt: now + WINDOW_MS };
    memoryStore.set(key, fresh);
    return fresh;
  }
  existing.count += 1;
  return existing;
}

async function redisCommand(
  cfg: { url: string; token: string },
  command: Array<string | number>
): Promise<unknown> {
  const res = await fetch(cfg.url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(command),
    cache: 'no-store',
  });
  if (!res.ok) {
    throw new Error(`Redis REST failed with status ${res.status}`);
  }
  const data = (await res.json()) as { result?: unknown };
  return data.result;
}

function buildKeys(normalizedEmail: string, fingerprint: string) {
  const acctHash = hashContextValue(normalizedEmail);
  return {
    accountContextKey: `rl:login:acct:${acctHash}:${fingerprint}`,
    ipKey: `rl:login:ip:${fingerprint}`,
  };
}

export async function checkLoginThrottle(
  normalizedEmail: string,
  fingerprint?: string
): Promise<LoginRateLimitResult> {
  const fp = fingerprint ?? (await getLoginRequestFingerprint());
  const { accountContextKey, ipKey } = buildKeys(normalizedEmail, fp);
  const cfg = getRedisConfig();

  if (cfg) {
    try {
      const [acctRaw, ipRaw, acctTtlRaw] = await Promise.all([
        redisCommand(cfg, ['GET', accountContextKey]),
        redisCommand(cfg, ['GET', ipKey]),
        redisCommand(cfg, ['TTL', accountContextKey]),
      ]);
      const acctCount = Number(acctRaw ?? 0);
      const ipCount = Number(ipRaw ?? 0);
      const allowed =
        acctCount < MAX_ATTEMPTS_PER_ACCOUNT_CTX && ipCount < MAX_ATTEMPTS_PER_IP;
      return {
        allowed,
        retryAfterSeconds: Math.max(60, Number(acctTtlRaw ?? WINDOW_SECONDS)),
        backend: 'redis-rest',
      };
    } catch {
      // Explicit fallback to local memory store if Redis REST is unreachable
    }
  }

  const now = Date.now();
  const acctCount = readMemoryCount(accountContextKey, now);
  const ipCount = readMemoryCount(ipKey, now);
  const entry = memoryStore.get(accountContextKey) ?? memoryStore.get(ipKey);
  const retryAfterSeconds = entry
    ? Math.max(1, Math.ceil((entry.resetAt - now) / 1000))
    : WINDOW_SECONDS;

  return {
    allowed: acctCount < MAX_ATTEMPTS_PER_ACCOUNT_CTX && ipCount < MAX_ATTEMPTS_PER_IP,
    retryAfterSeconds,
    backend: 'memory-fallback',
  };
}

export async function recordLoginFailure(
  normalizedEmail: string,
  fingerprint?: string
): Promise<void> {
  const fp = fingerprint ?? (await getLoginRequestFingerprint());
  const { accountContextKey, ipKey } = buildKeys(normalizedEmail, fp);
  const cfg = getRedisConfig();

  if (cfg) {
    try {
      await Promise.all([
        redisCommand(cfg, ['INCR', accountContextKey]).then((count) =>
          Number(count) === 1
            ? redisCommand(cfg, ['EXPIRE', accountContextKey, WINDOW_SECONDS])
            : undefined
        ),
        redisCommand(cfg, ['INCR', ipKey]).then((count) =>
          Number(count) === 1
            ? redisCommand(cfg, ['EXPIRE', ipKey, WINDOW_SECONDS])
            : undefined
        ),
      ]);
      return;
    } catch {
      // Fall back to in-memory tracking below
    }
  }

  const now = Date.now();
  incrementMemoryKey(accountContextKey, now);
  incrementMemoryKey(ipKey, now);
}

export async function clearLoginThrottle(
  normalizedEmail: string,
  fingerprint?: string
): Promise<void> {
  const fp = fingerprint ?? (await getLoginRequestFingerprint());
  const { accountContextKey } = buildKeys(normalizedEmail, fp);
  memoryStore.delete(accountContextKey);

  const cfg = getRedisConfig();
  if (cfg) {
    try {
      await redisCommand(cfg, ['DEL', accountContextKey]);
    } catch {
      // Non-fatal
    }
  }
}

export function resetInMemoryLoginThrottleForTests(): void {
  memoryStore.clear();
}
