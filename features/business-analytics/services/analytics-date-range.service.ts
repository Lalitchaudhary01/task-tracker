import type {
  AnalyticsDateRange,
  AnalyticsDateRangePreset,
} from '../types';

export interface ResolveDateRangeInput {
  preset?: AnalyticsDateRangePreset;
  startDate?: string;
  endDate?: string;
  timezone?: string;
  comparePreviousPeriod?: boolean;
  fiscalYearStartMonth?: number;
  referenceDate?: Date;
}

const MS_PER_DAY = 86_400_000;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function formatIsoDateUTC(date: Date): string {
  return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(
    date.getUTCDate()
  )}`;
}

export function parseIsoDateUTC(isoDate: string): Date {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function addDaysUTC(date: Date, deltaDays: number): Date {
  return new Date(date.getTime() + deltaDays * MS_PER_DAY);
}

/**
 * Resolves calendar dates anchored to the workspace timezone's current local day,
 * represented cleanly in ISO `YYYY-MM-DD` for deterministic aggregation queries.
 */
function getTodayPartsInTimezone(
  referenceDate: Date,
  timezone: string
): { year: number; month: number; day: number } {
  try {
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    const parts = formatter.formatToParts(referenceDate);
    const year = Number(parts.find((p) => p.type === 'year')?.value);
    const month = Number(parts.find((p) => p.type === 'month')?.value);
    const day = Number(parts.find((p) => p.type === 'day')?.value);
    if (year && month && day) {
      return { year, month, day };
    }
  } catch {
    // Fallback cleanly to UTC if an invalid timezone string is supplied
  }
  return {
    year: referenceDate.getUTCFullYear(),
    month: referenceDate.getUTCMonth() + 1,
    day: referenceDate.getUTCDate(),
  };
}

export function resolveAnalyticsDateRange(
  input: ResolveDateRangeInput = {}
): AnalyticsDateRange {
  const preset: AnalyticsDateRangePreset = input.preset ?? 'THIS_MONTH';
  const timezone = input.timezone || 'Asia/Kolkata';
  const comparePreviousPeriod = input.comparePreviousPeriod ?? true;
  const fiscalYearStartMonth = Math.min(
    12,
    Math.max(1, input.fiscalYearStartMonth ?? 4)
  );
  const referenceDate = input.referenceDate ?? new Date();

  const today = getTodayPartsInTimezone(referenceDate, timezone);
  const todayUtc = new Date(Date.UTC(today.year, today.month - 1, today.day));

  let startUtc: Date;
  let endUtc: Date = todayUtc;

  switch (preset) {
    case 'LAST_7_DAYS': {
      startUtc = addDaysUTC(todayUtc, -6);
      break;
    }
    case 'LAST_30_DAYS': {
      startUtc = addDaysUTC(todayUtc, -29);
      break;
    }
    case 'THIS_MONTH': {
      startUtc = new Date(Date.UTC(today.year, today.month - 1, 1));
      break;
    }
    case 'LAST_MONTH': {
      startUtc = new Date(Date.UTC(today.year, today.month - 2, 1));
      endUtc = new Date(Date.UTC(today.year, today.month - 1, 0));
      break;
    }
    case 'THIS_QUARTER': {
      const quarterStartMonth = Math.floor((today.month - 1) / 3) * 3 + 1;
      startUtc = new Date(Date.UTC(today.year, quarterStartMonth - 1, 1));
      break;
    }
    case 'THIS_FY': {
      const fyStartYear =
        today.month >= fiscalYearStartMonth ? today.year : today.year - 1;
      startUtc = new Date(Date.UTC(fyStartYear, fiscalYearStartMonth - 1, 1));
      break;
    }
    case 'CUSTOM': {
      if (!input.startDate || !input.endDate) {
        throw new Error('CUSTOM date range requires startDate and endDate.');
      }
      startUtc = parseIsoDateUTC(input.startDate);
      endUtc = parseIsoDateUTC(input.endDate);
      if (startUtc.getTime() > endUtc.getTime()) {
        throw new Error('startDate cannot be later than endDate.');
      }
      break;
    }
  }

  const startDate = formatIsoDateUTC(startUtc);
  const endDate = formatIsoDateUTC(endUtc);

  let previousStartDate: string | undefined;
  let previousEndDate: string | undefined;

  if (comparePreviousPeriod) {
    const spanDays =
      Math.round((endUtc.getTime() - startUtc.getTime()) / MS_PER_DAY) + 1;
    const prevEndUtc = addDaysUTC(startUtc, -1);
    const prevStartUtc = addDaysUTC(prevEndUtc, -(spanDays - 1));
    previousStartDate = formatIsoDateUTC(prevStartUtc);
    previousEndDate = formatIsoDateUTC(prevEndUtc);
  }

  return {
    preset,
    startDate,
    endDate,
    timezone,
    comparePreviousPeriod,
    ...(previousStartDate ? { previousStartDate } : {}),
    ...(previousEndDate ? { previousEndDate } : {}),
  };
}
