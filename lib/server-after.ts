const TRANSIENT_SOCKET_CODES = new Set([
  'P1001',
  'P1017',
]);

/**
 * Identifies fast-failing connection drops/resets safe for a single bounded retry.
 * Intentionally EXCLUDES `P2024` (pool timeout) and "too many connections" errors
 * so pool exhaustion never amplifies a 20s pool wait into 60s of request blocking.
 */
export function isTransientDbError(err: unknown): boolean {
  if (!err || typeof err !== 'object') {
    return (
      typeof err === 'string' &&
      /server has closed the connection|ECONNRESET|EPIPE/i.test(err)
    );
  }
  const candidate = err as { code?: unknown; message?: unknown };
  if (typeof candidate.code === 'string' && TRANSIENT_SOCKET_CODES.has(candidate.code)) {
    return true;
  }
  if (typeof candidate.message === 'string') {
    return /server has closed the connection|connection(?:s)? (?:reset|closed|terminated)|ECONNRESET|EPIPE/i.test(
      candidate.message
    );
  }
  return false;
}

function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Single bounded retry (default maxAttempts=2, 25ms backoff) strictly for
 * individual leaf writes on fast-failing socket resets (`P1001`/`P1017`/`ECONNRESET`).
 * Never wrap multi-operation `Promise.all` blocks so partial failures cannot
 * trigger duplicate sibling writes.
 */
export async function runWithDbRetry<T>(
  label: string,
  fn: () => Promise<T>,
  options?: { maxAttempts?: number; baseDelayMs?: number }
): Promise<T> {
  const maxAttempts = Math.max(1, Math.min(2, options?.maxAttempts ?? 2));
  const baseDelayMs = Math.max(10, options?.baseDelayMs ?? 25);

  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (attempt >= maxAttempts || !isTransientDbError(err)) {
        throw err;
      }
      await sleepMs(baseDelayMs);
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error(`[retry:${label}] Exhausted attempts`);
}

/**
 * Executes post-write persistence tasks inline BEFORE the response returns
 * without wrapping the callback in an outer retry loop (leaf helpers manage
 * their own idempotent single retry so sibling operations are never duplicated).
 */
export async function runPostWriteDurably(
  label: string,
  task: () => Promise<void>
): Promise<void> {
  try {
    await task();
  } catch (err) {
    console.error(`[postWrite:${label}] Durable post-write task failed:`, err);
  }
}

export async function runAfterResponseSafely(
  label: string,
  task: () => Promise<void>
): Promise<void> {
  await runPostWriteDurably(label, task);
}
