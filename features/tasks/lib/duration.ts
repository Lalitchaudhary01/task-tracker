export type ParsedEstimatedDuration =
  | { ok: true; minutes: number | null }
  | { ok: false; error: string };

export const MIN_ESTIMATED_MINUTES = 1;
export const MAX_ESTIMATED_MINUTES = 1440;

const DURATION_FORMAT_ERROR =
  'Enter duration in minutes or hours (e.g., 45, 45m, 2h, 1.5h, or 1h 30m).';

/**
 * Parses flexible user-entered task duration strings (minutes, hours, h:mm, or bare numbers)
 * into whole integer minutes within [1, 1440], or null when blank.
 */
export function parseEstimatedDurationToMinutes(
  raw: string
): ParsedEstimatedDuration {
  const trimmed = raw.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!trimmed) {
    return { ok: true, minutes: null };
  }

  let totalMinutes: number | null = null;

  // 1. Bare numeric input defaults to minutes (supports decimals rounded to nearest minute)
  if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
    totalMinutes = Math.round(Number(trimmed));
  } else {
    // 2. Clock notation H:MM (e.g. 1:30 -> 90m)
    const clockMatch = /^(\d+):([0-5]\d)$/.exec(trimmed);
    if (clockMatch) {
      const hours = Number(clockMatch[1]);
      const mins = Number(clockMatch[2]);
      totalMinutes = hours * 60 + mins;
    } else {
      // 3. Compound or single unit expressions: "2h", "1.5 hours", "45m", "1h 30m", "2 hrs 15 mins"
      const tokenRegex =
        /(\d+(?:\.\d+)?)\s*(hours?|hrs?|h|minutes?|mins?|m)(?![a-z])/g;
      let match: RegExpExecArray | null;
      let matchedChars = '';
      let sum = 0;

      while ((match = tokenRegex.exec(trimmed)) !== null) {
        const value = Number(match[1]);
        const unit = match[2];
        if (!Number.isFinite(value)) {
          return { ok: false, error: DURATION_FORMAT_ERROR };
        }
        if (unit.startsWith('h')) {
          sum += value * 60;
        } else {
          sum += value;
        }
        matchedChars += match[0];
      }

      const normalizedInput = trimmed.replace(/[\s,]+/g, '');
      const normalizedMatched = matchedChars.replace(/\s+/g, '');
      if (
        normalizedMatched.length > 0 &&
        normalizedMatched === normalizedInput
      ) {
        totalMinutes = Math.round(sum);
      }
    }
  }

  if (totalMinutes === null || !Number.isFinite(totalMinutes)) {
    return { ok: false, error: DURATION_FORMAT_ERROR };
  }

  if (totalMinutes < MIN_ESTIMATED_MINUTES) {
    return {
      ok: false,
      error: 'Estimated time must be at least 1 minute.',
    };
  }

  if (totalMinutes > MAX_ESTIMATED_MINUTES) {
    return {
      ok: false,
      error: 'Estimated time cannot exceed 24 hours (1440 minutes).',
    };
  }

  return { ok: true, minutes: totalMinutes };
}

/**
 * Formats integer minutes into compact human-readable form (e.g. 45 -> "45m", 120 -> "2h", 90 -> "1h 30m").
 */
export function formatEstimatedMinutes(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  if (safe < 60) {
    return `${safe}m`;
  }
  const hours = Math.floor(safe / 60);
  const rem = safe % 60;
  return rem === 0 ? `${hours}h` : `${hours}h ${rem}m`;
}
