import { AsyncLocalStorage } from 'node:async_hooks';

const DEFAULT_SLOW_ACTION_MS = Number(process.env.PERF_SLOW_ACTION_MS || 800);
const DEFAULT_SLOW_QUERY_MS = Number(process.env.PERF_SLOW_QUERY_MS || 500);

export interface PerfBreakdown {
  traceId?: string;
  requestId?: string;
  route?: string;
  dbConnectionDurationMs?: number;
  queryDurationMs?: number;
  queryCount?: number;
  authVerificationDurationMs?: number;
  rbacDurationMs?: number;
  serviceDurationMs?: number;
  serializationDurationMs?: number;
  cacheHit?: boolean;
  coldWarm?: 'cold' | 'warm';
}

export interface PerfTraceContext {
  traceId: string;
  requestId: string;
  route?: string;
}

const globalForPerfTrace = globalThis as unknown as {
  __arthovistaPerfTraceStorage?: AsyncLocalStorage<PerfTraceContext>;
};

function getPerfTraceStorage(): AsyncLocalStorage<PerfTraceContext> {
  if (!globalForPerfTrace.__arthovistaPerfTraceStorage) {
    globalForPerfTrace.__arthovistaPerfTraceStorage =
      new AsyncLocalStorage<PerfTraceContext>();
  }
  return globalForPerfTrace.__arthovistaPerfTraceStorage;
}

let perfSeq = 0;

export function createPerfRequestId(): string {
  perfSeq = (perfSeq + 1) >>> 0;
  const micros = Math.floor(performance.now() * 1000);
  return `${micros.toString(36)}-${perfSeq.toString(36)}`.slice(-8).padStart(8, '0');
}

export function getPerfTraceContext(): PerfTraceContext | undefined {
  return getPerfTraceStorage().getStore();
}

export function runWithPerfTrace<T>(
  input: { traceId?: string; requestId?: string; route?: string },
  fn: () => Promise<T>
): Promise<T> {
  const existing = getPerfTraceStorage().getStore();
  const nextContext: PerfTraceContext = {
    traceId: input.traceId || existing?.traceId || createPerfRequestId(),
    requestId: input.requestId || existing?.requestId || createPerfRequestId(),
    route: input.route || existing?.route,
  };
  return getPerfTraceStorage().run(nextContext, fn);
}

export interface PerfSample extends PerfBreakdown {
  operation: string;
  durationMs: number;
  ok: boolean;
  category:
    | 'auth'
    | 'dashboard'
    | 'action'
    | 'query'
    | 'cache'
    | 'external'
    | 'api';
  timestamp: string;
}

const MAX_PERF_SAMPLES = 200;

const globalForPerf = globalThis as unknown as {
  __arthovistaPerfSamples?: PerfSample[];
  __arthovistaPerfSeenOps?: Set<string>;
};

function getPerfBuffer(): PerfSample[] {
  if (!globalForPerf.__arthovistaPerfSamples) {
    globalForPerf.__arthovistaPerfSamples = [];
  }
  return globalForPerf.__arthovistaPerfSamples;
}

function classifyColdWarm(
  operation: string,
  explicit?: 'cold' | 'warm'
): 'cold' | 'warm' {
  if (explicit) return explicit;
  if (!globalForPerf.__arthovistaPerfSeenOps) {
    globalForPerf.__arthovistaPerfSeenOps = new Set();
  }
  const seen = globalForPerf.__arthovistaPerfSeenOps;
  if (!seen.has(operation)) {
    seen.add(operation);
    return 'cold';
  }
  return 'warm';
}

function roundMs(value: number | undefined): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
  return Math.round(value * 10) / 10;
}

function formatBreakdownSummary(breakdown?: PerfBreakdown): string {
  if (!breakdown) return '';
  const parts: string[] = [];
  if (breakdown.coldWarm) parts.push(`state=${breakdown.coldWarm}`);
  if (breakdown.traceId) parts.push(`trace=${breakdown.traceId}`);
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
  if (typeof breakdown.serviceDurationMs === 'number') {
    parts.push(`svcMs=${roundMs(breakdown.serviceDurationMs)}`);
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
  const store = getPerfTraceStorage().getStore();
  const b: PerfBreakdown = {
    ...(store?.traceId ? { traceId: store.traceId } : {}),
    ...(store?.requestId ? { requestId: store.requestId } : {}),
    ...(store?.route ? { route: store.route } : {}),
    ...(options.breakdown ?? {}),
  };
  const coldWarm = classifyColdWarm(operation, b.coldWarm);

  const sample: PerfSample = {
    operation,
    durationMs: roundedMs,
    ok,
    category,
    coldWarm,
    timestamp: new Date().toISOString(),
    ...(b.traceId ? { traceId: b.traceId } : {}),
    ...(b.requestId ? { requestId: b.requestId } : {}),
    ...(b.route ? { route: b.route } : {}),
    ...(typeof b.dbConnectionDurationMs === 'number'
      ? { dbConnectionDurationMs: roundMs(b.dbConnectionDurationMs) }
      : {}),
    ...(typeof b.queryDurationMs === 'number'
      ? { queryDurationMs: roundMs(b.queryDurationMs) }
      : {}),
    ...(typeof b.queryCount === 'number' ? { queryCount: b.queryCount } : {}),
    ...(typeof b.authVerificationDurationMs === 'number'
      ? { authVerificationDurationMs: roundMs(b.authVerificationDurationMs) }
      : {}),
    ...(typeof b.rbacDurationMs === 'number'
      ? { rbacDurationMs: roundMs(b.rbacDurationMs) }
      : {}),
    ...(typeof b.serviceDurationMs === 'number'
      ? { serviceDurationMs: roundMs(b.serviceDurationMs) }
      : {}),
    ...(typeof b.serializationDurationMs === 'number'
      ? { serializationDurationMs: roundMs(b.serializationDurationMs) }
      : {}),
    ...(typeof b.cacheHit === 'boolean' ? { cacheHit: b.cacheHit } : {}),
  };

  const buffer = getPerfBuffer();
  buffer.push(sample);
  if (buffer.length > MAX_PERF_SAMPLES) {
    buffer.splice(0, buffer.length - MAX_PERF_SAMPLES);
  }

  const threshold = getSlowThresholdMs(category);
  const debugEnabled = process.env.PERF_LOGS === 'true';
  const detail = formatBreakdownSummary({ ...b, coldWarm });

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
  const existing = getPerfTraceStorage().getStore();
  if (!existing) {
    const initialContext: PerfTraceContext = {
      traceId: createPerfRequestId(),
      requestId: createPerfRequestId(),
      route: typeof breakdown === 'object' ? breakdown?.route : undefined,
    };
    return getPerfTraceStorage().run(initialContext, () =>
      measurePerf(operation, fn, category, breakdown)
    );
  }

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

export const withPerf = measurePerf;

export function getRecentPerfSamples(): PerfSample[] {
  return [...getPerfBuffer()];
}
