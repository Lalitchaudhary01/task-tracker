import type {
  ScheduledReportDeliveryChannel,
  ScheduledReportFormat,
  ScheduledReportFrequency,
  ScheduledReportQuarterTiming,
  ScheduledReportRecipientType,
  ScheduledReportSourceType,
} from '../types';

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_24H_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

const WEEKDAY_MAP: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

export interface ZonedDateTimeParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  weekday: number;
}

export function isValidIanaTimeZone(timezone: string): boolean {
  if (!timezone || timezone.length > 64) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

export function parseRunTime(runTime: string): { hour: number; minute: number } {
  const match = TIME_24H_RE.exec(runTime.trim());
  if (!match) {
    throw new Error(`Invalid HH:mm runTime "${runTime}".`);
  }
  return {
    hour: Number(match[1]),
    minute: Number(match[2]),
  };
}

export function parseIsoDateParts(isoDate: string): {
  year: number;
  month: number;
  day: number;
} {
  if (!ISO_DATE_RE.test(isoDate)) {
    throw new Error(`Invalid YYYY-MM-DD date "${isoDate}".`);
  }
  const [y, m, d] = isoDate.split('-').map(Number);
  return { year: y, month: m, day: d };
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function formatIsoDateParts(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function addCalendarDays(
  year: number,
  month: number,
  day: number,
  deltaDays: number
): { year: number; month: number; day: number } {
  const dt = new Date(Date.UTC(year, month - 1, day + deltaDays));
  return {
    year: dt.getUTCFullYear(),
    month: dt.getUTCMonth() + 1,
    day: dt.getUTCDate(),
  };
}

export function getZonedParts(date: Date, timezone: string): ZonedDateTimeParts {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    weekday: 'short',
    hourCycle: 'h23',
  });
  const parts = formatter.formatToParts(date);
  const lookup: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      lookup[part.type] = part.value;
    }
  }
  return {
    year: Number(lookup.year),
    month: Number(lookup.month),
    day: Number(lookup.day),
    hour: Number(lookup.hour) % 24,
    minute: Number(lookup.minute),
    second: Number(lookup.second),
    weekday: WEEKDAY_MAP[lookup.weekday] ?? 0,
  };
}

/**
 * Converts wall-clock date/time in an IANA timezone into a deterministic UTC Date.
 * Uses bounded fixed-point refinement so DST offsets and half-hour zones (e.g. Asia/Kolkata +05:30)
 * resolve cleanly without local server timezone dependencies.
 */
export function zonedWallTimeToUtc(params: {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  timezone: string;
}): Date {
  const { year, month, day, hour, minute, timezone } = params;
  const targetWallMs = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  let guessMs = targetWallMs;

  for (let i = 0; i < 4; i++) {
    const actual = getZonedParts(new Date(guessMs), timezone);
    const actualWallMs = Date.UTC(
      actual.year,
      actual.month - 1,
      actual.day,
      actual.hour,
      actual.minute,
      0,
      0
    );
    const diffMs = targetWallMs - actualWallMs;
    if (diffMs === 0) break;
    guessMs += diffMs;
  }

  return new Date(guessMs);
}

function compareYmd(
  a: { year: number; month: number; day: number },
  b: { year: number; month: number; day: number }
): number {
  if (a.year !== b.year) return a.year - b.year;
  if (a.month !== b.month) return a.month - b.month;
  return a.day - b.day;
}

export interface ComputeNextRunParams {
  frequency: ScheduledReportFrequency;
  timezone: string;
  runTime: string;
  dayOfWeek?: number | null;
  dayOfMonth?: number | null;
  quarterTiming?: ScheduledReportQuarterTiming;
  startDate: string;
  endDate?: string | null;
  referenceNow?: Date;
}

/**
 * Computes the next scheduled UTC execution timestamp strictly after `referenceNow`
 * and not earlier than `startDate` @ `runTime` in `timezone`.
 * Returns `null` if `endDate` is reached or exhausted.
 */
export function computeNextRunAt(params: ComputeNextRunParams): Date | null {
  if (!isValidIanaTimeZone(params.timezone)) {
    throw new Error(`Invalid IANA timezone "${params.timezone}".`);
  }

  const { hour, minute } = parseRunTime(params.runTime);
  const startParts = parseIsoDateParts(params.startDate);
  const endParts = params.endDate ? parseIsoDateParts(params.endDate) : null;
  if (endParts && compareYmd(startParts, endParts) > 0) {
    return null;
  }

  const now = params.referenceNow ?? new Date();
  const nowZoned = getZonedParts(now, params.timezone);
  const startUtc = zonedWallTimeToUtc({
    ...startParts,
    hour,
    minute,
    timezone: params.timezone,
  });

  const endUtcBound = endParts
    ? zonedWallTimeToUtc({
        ...endParts,
        hour: 23,
        minute: 59,
        timezone: params.timezone,
      })
    : null;

  // Baseline wall date is at least max(todayInTz, startDate)
  const baseDate =
    compareYmd(
      { year: nowZoned.year, month: nowZoned.month, day: nowZoned.day },
      startParts
    ) >= 0
      ? { year: nowZoned.year, month: nowZoned.month, day: nowZoned.day }
      : startParts;

  const isEligible = (candidate: Date): boolean => {
    if (candidate.getTime() <= now.getTime()) return false;
    if (candidate.getTime() < startUtc.getTime()) return false;
    if (endUtcBound && candidate.getTime() > endUtcBound.getTime()) return false;
    return true;
  };

  if (params.frequency === 'DAILY') {
    for (let offset = 0; offset <= 3660; offset++) {
      const ymd = addCalendarDays(baseDate.year, baseDate.month, baseDate.day, offset);
      if (endParts && compareYmd(ymd, endParts) > 0) return null;
      const candidate = zonedWallTimeToUtc({
        ...ymd,
        hour,
        minute,
        timezone: params.timezone,
      });
      if (isEligible(candidate)) return candidate;
    }
    return null;
  }

  if (params.frequency === 'WEEKLY') {
    const targetDow =
      typeof params.dayOfWeek === 'number' &&
      params.dayOfWeek >= 0 &&
      params.dayOfWeek <= 6
        ? params.dayOfWeek
        : 1;
    for (let offset = 0; offset <= 3660; offset++) {
      const ymd = addCalendarDays(baseDate.year, baseDate.month, baseDate.day, offset);
      if (endParts && compareYmd(ymd, endParts) > 0) return null;
      const dow = new Date(Date.UTC(ymd.year, ymd.month - 1, ymd.day)).getUTCDay();
      if (dow !== targetDow) continue;
      const candidate = zonedWallTimeToUtc({
        ...ymd,
        hour,
        minute,
        timezone: params.timezone,
      });
      if (isEligible(candidate)) return candidate;
    }
    return null;
  }

  if (params.frequency === 'MONTHLY') {
    const requestedDay =
      typeof params.dayOfMonth === 'number' &&
      params.dayOfMonth >= 1 &&
      params.dayOfMonth <= 31
        ? params.dayOfMonth
        : 1;

    for (let monthOffset = 0; monthOffset <= 120; monthOffset++) {
      const totalMonths = baseDate.year * 12 + (baseDate.month - 1) + monthOffset;
      const year = Math.floor(totalMonths / 12);
      const month = (totalMonths % 12) + 1;
      const clampedDay = Math.min(requestedDay, daysInMonth(year, month));
      const ymd = { year, month, day: clampedDay };
      if (endParts && compareYmd(ymd, endParts) > 0) return null;

      const candidate = zonedWallTimeToUtc({
        ...ymd,
        hour,
        minute,
        timezone: params.timezone,
      });
      if (isEligible(candidate)) return candidate;
    }
    return null;
  }

  // QUARTERLY: calendar quarters (Jan/Apr/Jul/Oct start or Mar/Jun/Sep/Dec end)
  const timing = params.quarterTiming ?? 'QUARTER_START';
  const startMonths = [1, 4, 7, 10];
  const endMonths = [3, 6, 9, 12];
  const targetMonths = timing === 'QUARTER_END' ? endMonths : startMonths;

  for (let monthOffset = 0; monthOffset <= 120; monthOffset++) {
    const totalMonths = baseDate.year * 12 + (baseDate.month - 1) + monthOffset;
    const year = Math.floor(totalMonths / 12);
    const month = (totalMonths % 12) + 1;
    if (!targetMonths.includes(month)) continue;
    const day = timing === 'QUARTER_END' ? daysInMonth(year, month) : 1;
    const ymd = { year, month, day };
    if (endParts && compareYmd(ymd, endParts) > 0) return null;

    const candidate = zonedWallTimeToUtc({
      ...ymd,
      hour,
      minute,
      timezone: params.timezone,
    });
    if (isEligible(candidate)) return candidate;
  }

  return null;
}

export function buildCronExecutionKey(scheduledFor: Date): string {
  return `CRON:${scheduledFor.toISOString()}`;
}

export function computeRetryDelayMinutes(nextRetryAttempt: number): number {
  if (nextRetryAttempt <= 1) return 5;
  if (nextRetryAttempt === 2) return 15;
  return 45;
}

export function buildDuplicateScheduleSignature(params: {
  reportType: ScheduledReportSourceType;
  reportKey?: string | null;
  savedReportId?: string | null;
  frequency: ScheduledReportFrequency;
  timezone: string;
  runTime: string;
  dayOfWeek?: number | null;
  dayOfMonth?: number | null;
  quarterTiming?: ScheduledReportQuarterTiming;
  deliveryChannel: ScheduledReportDeliveryChannel;
  exportFormat: ScheduledReportFormat;
  recipients: Array<{
    recipientType: ScheduledReportRecipientType;
    userId?: string | null;
    email?: string | null;
  }>;
}): string {
  const sourcePart =
    params.reportType === 'STANDARD_MIS'
      ? `MIS:${params.reportKey ?? ''}`
      : `CUSTOM:${params.savedReportId ?? ''}`;

  const timingPart =
    params.frequency === 'WEEKLY'
      ? `DOW:${params.dayOfWeek ?? ''}`
      : params.frequency === 'MONTHLY'
        ? `DOM:${params.dayOfMonth ?? ''}`
        : params.frequency === 'QUARTERLY'
          ? `QT:${params.quarterTiming ?? 'QUARTER_START'}`
          : 'DAILY';

  const recipientPart = params.recipients
    .map((r) =>
      r.recipientType === 'WORKSPACE_USER'
        ? `U:${r.userId ?? ''}`
        : `E:${(r.email ?? '').trim().toLowerCase()}`
    )
    .sort()
    .join(',');

  return [
    sourcePart,
    params.frequency,
    timingPart,
    params.timezone,
    params.runTime,
    params.deliveryChannel,
    params.exportFormat,
    recipientPart,
  ].join('|');
}
