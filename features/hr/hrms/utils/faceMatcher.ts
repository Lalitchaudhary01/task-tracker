import { BIOMETRIC_LIMITS } from '../config';

export interface FaceMatchResult {
  matched: boolean;
  distance: number;
  topKAvg: number;
  confidence: number;
  threshold: number;
}

/**
 * L2-normalizes a 128-dimensional embedding vector.
 * Returns null if the input does not match expected length or contains invalid numbers.
 */
export function normalizeDescriptor(raw: number[]): number[] | null {
  if (!Array.isArray(raw) || raw.length !== BIOMETRIC_LIMITS.descriptorLength) {
    return null;
  }

  let sumSq = 0;
  for (let i = 0; i < raw.length; i += 1) {
    const val = raw[i];
    if (typeof val !== 'number' || !Number.isFinite(val)) {
      return null;
    }
    sumSq += val * val;
  }

  if (sumSq === 0) return null;
  const norm = Math.sqrt(sumSq);
  return raw.map((val) => val / norm);
}

export function euclideanDistance(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  let sum = 0;
  for (let i = 0; i < len; i += 1) {
    const diff = a[i] - b[i];
    sum += diff * diff;
  }
  return Math.sqrt(sum);
}

export function parseStoredDescriptors(jsonText: string): number[][] {
  try {
    const parsed: unknown = JSON.parse(jsonText);
    if (!Array.isArray(parsed)) return [];
    const valid: number[][] = [];
    for (const item of parsed) {
      if (Array.isArray(item)) {
        const normalized = normalizeDescriptor(item as number[]);
        if (normalized) valid.push(normalized);
      }
    }
    return valid;
  } catch {
    return [];
  }
}

/**
 * Server-side 128-D face descriptor matcher preserving the source multi-sample logic:
 * - Pass when minDistance <= threshold (default 0.35), OR
 * - Pass when top-2 average <= threshold * 1.08 (0.38) if minDistance <= threshold, OR
 * - Pass strict single match when minDistance <= threshold * 0.86 (0.30).
 */
export function matchFaceDescriptors(
  candidateRaw: number[],
  storedDescriptors: number[][],
  threshold = 0.35
): FaceMatchResult {
  const candidate = normalizeDescriptor(candidateRaw);
  if (!candidate || storedDescriptors.length === 0) {
    return {
      matched: false,
      distance: 1,
      topKAvg: 1,
      confidence: 0,
      threshold,
    };
  }

  const distances: number[] = [];
  for (const storedRaw of storedDescriptors) {
    const stored = normalizeDescriptor(storedRaw);
    if (!stored) continue;
    distances.push(euclideanDistance(candidate, stored));
  }

  if (distances.length === 0) {
    return {
      matched: false,
      distance: 1,
      topKAvg: 1,
      confidence: 0,
      threshold,
    };
  }

  distances.sort((x, y) => x - y);
  const minDistance = distances[0];
  const topK = distances.slice(0, Math.min(BIOMETRIC_LIMITS.topKMatchCount, distances.length));
  const topKAvg = topK.reduce((acc, d) => acc + d, 0) / topK.length;

  const matched =
    distances.length === 1
      ? minDistance <= threshold
      : (minDistance <= threshold && topKAvg <= threshold * BIOMETRIC_LIMITS.topKAverageMultiplier) ||
        minDistance <= threshold * BIOMETRIC_LIMITS.strictSingleDistanceMultiplier;

  const confidence = Math.max(0, Math.min(100, Math.round((1 - minDistance) * 100)));

  return {
    matched,
    distance: Number(minDistance.toFixed(4)),
    topKAvg: Number(topKAvg.toFixed(4)),
    confidence,
    threshold,
  };
}
