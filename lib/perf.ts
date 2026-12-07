const DEFAULT_SLOW_ACTION_MS = Number(process.env.PERF_SLOW_ACTION_MS || 800);
const DEFAULT_SLOW_QUERY_MS = Number(process.env.PERF_SLOW_QUERY_MS || 500);

export interface PerfSample {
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
  } = {}
): void {
  const category = options.category ?? 'action';
  const ok = options.ok ?? true;
  const roundedMs = Math.round(durationMs * 10) / 10;

  const buffer = getPerfBuffer();
  buffer.push({
    operation,
    durationMs: roundedMs,
    ok,
    category,
    timestamp: new Date().toISOString(),
  });
  if (buffer.length > MAX_PERF_SAMPLES) {
    buffer.splice(0, buffer.length - MAX_PERF_SAMPLES);
  }

  const threshold = getSlowThresholdMs(category);
  const debugEnabled = process.env.PERF_LOGS === 'true';

  if (roundedMs >= threshold) {
    console.warn(
      `[perf:slow:${category}] ${operation} took ${roundedMs}ms (threshold=${threshold}ms, ok=${ok})`
    );
  } else if (debugEnabled) {
    console.info(
      `[perf:${category}] ${operation} took ${roundedMs}ms (ok=${ok})`
    );
  }
}

export async function measurePerf<T>(
  operation: string,
  fn: () => Promise<T>,
  category: PerfSample['category'] = 'action'
): Promise<T> {
  const start = performance.now();
  let ok = true;
  try {
    return await fn();
  } catch (err) {
    ok = false;
    throw err;
  } finally {
    recordPerfMetric(operation, performance.now() - start, { category, ok });
  }
}

export function getRecentPerfSamples(): PerfSample[] {
  return [...getPerfBuffer()];
}
