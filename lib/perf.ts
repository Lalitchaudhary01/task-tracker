const DEFAULT_SLOW_ACTION_MS = Number(process.env.PERF_SLOW_ACTION_MS || 800);
const DEFAULT_SLOW_QUERY_MS = Number(process.env.PERF_SLOW_QUERY_MS || 500);

export interface PerfBreakdown {
  requestId?: string;
  route?: string;
  dbConnectionDurationMs?: number;
  queryDurationMs?: number;
  queryCount?: number;
  authVerificationDurationMs?: number;
  rbacDurationMs?: number;
  serializationDurationMs?: number;
  cacheHit?: boolean;
}

export interface PerfSample extends PerfBreakdown {
  operation: string;
  durationMs: number;
  ok: boolean;
  category: 'auth' | 'dashboard' | 'action' | 'query' | 'cache' | 'external';
  timestamp: string;
}

const MAX_PERF_SAMPLES = 100;

const globalForPerf = globalThis as unknown as {
  __arthovistaPerfSamples?: PerfSample[];
};

function getPerfBuffer(): PerfSample[] {
  if (!globalForPerf.__arthovistaPerfSamples) {
    globalForPerf.__arthovistaPerfSamples = [];
  }
  return globalForPerf.__arthovistaPerfSamples;
}

function roundMs(value: number | undefined): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
  return Math.round(value * 10) / 10;
}

function formatBreakdownSummary(breakdown?: PerfBreakdown): string {
  if (!breakdown) return '';
  const parts: string[] = [];
  if (breakdown.requestId) parts.push(`req=${breakdown.requestId}`);
  if (breakdown.route) parts.push(`route=${breakdown.route}`);
  if (typeof breakdown.queryCount === 'number') parts.push(`queries=${breakdown.queryCount}`);
  if (typeof breakdown.queryDurationMs === 'number') {
    parts.push(`queryMs=${roundMs(breakdown.queryDurationMs)}`);
  }
  if (typeof breakdown.dbConnectionDurationMs === 'number') {
    parts.push(`dbConnMs=${roundMs(breakdown.dbConnectionDurationMs)}`);
  }
  if (typeof breakdown.authVerificationDurationMs === 'number') {
    parts.push(`jwtMs=${roundMs(breakdown.authVerificationDurationMs)}`);
  }
  if (typeof breakdown.rbacDurationMs === 'number') {
    parts.push(`rbacMs=${roundMs(breakdown.rbacDurationMs)}`);
  }
  if (typeof breakdown.serializationDurationMs === 'number') {
    parts.push(`serMs=${roundMs(breakdown.serializationDurationMs)}`);
  }
  if (typeof breakdown.cacheHit === 'boolean') {
    parts.push(`cacheHit=${breakdown.cacheHit}`);
  }
  return parts.length > 0 ? `, ${parts.join(', ')}` : '';
}

export function getSlowThresholdMs(
  category: PerfSample['category']
): number {
  return category === 'query' || category === 'external'
    ? DEFAULT_SLOW_QUERY_MS
    : DEFAULT_SLOW_ACTION_MS;
}

export function recordPerfMetric(
  operation: string,
  durationMs: number,
  options: {
    category?: PerfSample['category'];
    ok?: boolean;
    breakdown?: PerfBreakdown;
  } = {}
): void {
  const category = options.category ?? 'action';
  const ok = options.ok ?? true;
  const roundedMs = Math.round(durationMs * 10) / 10;
  const b = options.breakdown;

  const sample: PerfSample = {
    operation,
    durationMs: roundedMs,
    ok,
    category,
    timestamp: new Date().toISOString(),
    ...(b?.requestId ? { requestId: b.requestId } : {}),
    ...(b?.route ? { route: b.route } : {}),
    ...(typeof b?.dbConnectionDurationMs === 'number'
      ? { dbConnectionDurationMs: roundMs(b.dbConnectionDurationMs) }
      : {}),
    ...(typeof b?.queryDurationMs === 'number'
      ? { queryDurationMs: roundMs(b.queryDurationMs) }
      : {}),
    ...(typeof b?.queryCount === 'number' ? { queryCount: b.queryCount } : {}),
    ...(typeof b?.authVerificationDurationMs === 'number'
      ? { authVerificationDurationMs: roundMs(b.authVerificationDurationMs) }
      : {}),
    ...(typeof b?.rbacDurationMs === 'number'
      ? { rbacDurationMs: roundMs(b.rbacDurationMs) }
      : {}),
    ...(typeof b?.serializationDurationMs === 'number'
      ? { serializationDurationMs: roundMs(b.serializationDurationMs) }
      : {}),
    ...(typeof b?.cacheHit === 'boolean' ? { cacheHit: b.cacheHit } : {}),
  };

  const buffer = getPerfBuffer();
  buffer.push(sample);
  if (buffer.length > MAX_PERF_SAMPLES) {
    buffer.splice(0, buffer.length - MAX_PERF_SAMPLES);
  }

  const threshold = getSlowThresholdMs(category);
  const debugEnabled = process.env.PERF_LOGS === 'true';
  const detail = formatBreakdownSummary(b);

  if (roundedMs >= threshold) {
    console.warn(
      `[perf:slow:${category}] ${operation} took ${roundedMs}ms (threshold=${threshold}ms, ok=${ok}${detail})`
    );
  } else if (debugEnabled) {
    console.info(
      `[perf:${category}] ${operation} took ${roundedMs}ms (ok=${ok}${detail})`
    );
  }
}

export async function measurePerf<T>(
  operation: string,
  fn: () => Promise<T>,
  category: PerfSample['category'] = 'action',
  breakdown?: PerfBreakdown | (() => PerfBreakdown | undefined)
): Promise<T> {
  const start = performance.now();
  let ok = true;
  try {
    return await fn();
  } catch (err) {
    ok = false;
    throw err;
  } finally {
    const resolvedBreakdown =
      typeof breakdown === 'function' ? breakdown() : breakdown;
    recordPerfMetric(operation, performance.now() - start, {
      category,
      ok,
      breakdown: resolvedBreakdown,
    });
  }
}

export function getRecentPerfSamples(): PerfSample[] {
  return [...getPerfBuffer()];
}
