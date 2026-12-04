import type {
  FinanceCurrencyFormat,
  PaymentInstallmentStatus,
  PaymentScheduleStatus,
} from '../types';

const MONEY_PATTERN = /^\d{1,12}(?:\.\d{1,2})?$/;
const PERCENT_PATTERN = /^\d{1,3}(?:\.\d{1,2})?$/;
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Parses a decimal string or number into integer minor units (paise/cents)
 * without floating-point rounding drift. Rejects negatives and >2 decimal places.
 */
export function parseDecimalToPaise(input: string | number): number {
  const raw =
    typeof input === 'number'
      ? Number.isFinite(input)
        ? String(input)
        : ''
      : input.trim();

  if (!MONEY_PATTERN.test(raw)) {
    throw new Error(
      'Amount must be a valid non-negative number with at most 2 decimal places.'
    );
  }

  const [wholePart, fracPart = ''] = raw.split('.');
  const paddedFrac = (fracPart + '00').slice(0, 2);
  const whole = Number.parseInt(wholePart, 10);
  const frac = Number.parseInt(paddedFrac, 10);
  const paise = whole * 100 + frac;

  if (!Number.isSafeInteger(paise)) {
    throw new Error('Monetary value exceeds safe precision bounds.');
  }

  return paise;
}

export function paiseToDecimalString(paise: number): string {
  if (!Number.isSafeInteger(paise) || paise < 0) {
    throw new Error('Minor unit value must be a non-negative safe integer.');
  }
  const whole = Math.floor(paise / 100);
  const frac = String(paise % 100).padStart(2, '0');
  return `${whole}.${frac}`;
}

export function parsePercentToBps(input: string | number): number {
  const raw =
    typeof input === 'number'
      ? Number.isFinite(input)
        ? String(input)
        : ''
      : input.trim();

  if (!PERCENT_PATTERN.test(raw)) {
    throw new Error(
      'Percentage must be a valid number between 0.01 and 100.00 (up to 2 decimal places).'
    );
  }

  const [wholePart, fracPart = ''] = raw.split('.');
  const paddedFrac = (fracPart + '00').slice(0, 2);
  const bps = Number.parseInt(wholePart, 10) * 100 + Number.parseInt(paddedFrac, 10);
  if (bps < 1 || bps > 10000) {
    throw new Error('Percentage must be between 0.01% and 100.00%.');
  }
  return bps;
}

export function bpsToPercentString(bps: number): string {
  const clamped = Math.max(0, Math.min(10000, Math.round(bps)));
  const whole = Math.floor(clamped / 100);
  const frac = String(clamped % 100).padStart(2, '0');
  return `${whole}.${frac}`;
}

export function formatCurrencyPaise(
  paise: number,
  currency = 'INR',
  locale: FinanceCurrencyFormat = 'en-IN'
): string {
  const str = paiseToDecimalString(Math.max(0, paise));
  const value = Number(str);
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(value);
  } catch {
    return `${currency} ${str}`;
  }
}

export function isValidIsoDateString(value: string): boolean {
  if (!ISO_DATE_PATTERN.test(value)) return false;
  const [y, m, d] = value.split('-').map((v) => Number.parseInt(v, 10));
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function getTodayIsoDateInTimezone(
  timezone = 'Asia/Kolkata'
): string {
  const ianaTz = timezone.includes('Asia/Kolkata')
    ? 'Asia/Kolkata'
    : timezone.includes('UTC')
      ? 'UTC'
      : 'Asia/Kolkata';

  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: ianaTz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const d = parts.find((p) => p.type === 'day')?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // Fall back to UTC YYYY-MM-DD
  }
  return new Date().toISOString().slice(0, 10);
}

export interface ValidatedInstallmentPlanItem {
  sequenceNumber: number;
  name: string;
  description: string;
  percentageBps: number;
  amountPaise: number;
  dueDate: string;
  milestoneReference: string | null;
}

/**
 * Allocates exact integer minor units across percentage shares, placing any sub-paisa
 * remainder on the final installment so the sum strictly equals totalDealPaise.
 */
export function allocateAmountsFromPercentages(
  totalDealPaise: number,
  percentagesBps: number[]
): number[] {
  if (!Number.isSafeInteger(totalDealPaise) || totalDealPaise <= 0) {
    throw new Error('Total deal value must be greater than zero.');
  }
  if (percentagesBps.length === 0) {
    throw new Error('At least one installment is required.');
  }

  const totalBps = percentagesBps.reduce((acc, v) => acc + v, 0);
  if (totalBps !== 10000) {
    throw new Error(
      `Installment percentages must total exactly 100.00% (currently ${bpsToPercentString(totalBps)}%).`
    );
  }

  const allocated: number[] = [];
  let running = 0;

  for (let i = 0; i < percentagesBps.length; i++) {
    const isLast = i === percentagesBps.length - 1;
    if (isLast) {
      const remainder = totalDealPaise - running;
      if (remainder <= 0) {
        throw new Error('Final installment allocation must be greater than zero.');
      }
      allocated.push(remainder);
    } else {
      const part = Math.floor((totalDealPaise * percentagesBps[i]) / 10000);
      if (part <= 0) {
        throw new Error('Every installment amount must be greater than zero.');
      }
      allocated.push(part);
      running += part;
    }
  }

  return allocated;
}

export function validateAndComputeInstallmentPlan(params: {
  totalDealPaise: number;
  entryMode: 'PERCENTAGE' | 'AMOUNT';
  installments: Array<{
    sequenceNumber: number;
    name: string;
    description?: string;
    percentage?: string | number;
    amount?: string | number;
    dueDate: string;
    milestoneReference?: string | null;
  }>;
}): ValidatedInstallmentPlanItem[] {
  const { totalDealPaise, entryMode, installments } = params;

  if (!Number.isSafeInteger(totalDealPaise) || totalDealPaise <= 0) {
    throw new Error('Total agreed deal value must be greater than zero.');
  }
  if (installments.length === 0) {
    throw new Error('Schedule must contain at least one installment.');
  }

  const seenSeq = new Set<number>();
  for (const item of installments) {
    if (!Number.isInteger(item.sequenceNumber) || item.sequenceNumber < 1) {
      throw new Error('Installment sequence number must be a positive integer.');
    }
    if (seenSeq.has(item.sequenceNumber)) {
      throw new Error(
        `Duplicate installment sequence number (${item.sequenceNumber}) is not allowed.`
      );
    }
    seenSeq.add(item.sequenceNumber);

    if (!item.name.trim()) {
      throw new Error(
        `Installment #${item.sequenceNumber} requires a descriptive name.`
      );
    }
    if (!isValidIsoDateString(item.dueDate)) {
      throw new Error(
        `Installment #${item.sequenceNumber} has an invalid due date (${item.dueDate}).`
      );
    }
  }

  const ordered = [...installments].sort(
    (a, b) => a.sequenceNumber - b.sequenceNumber
  );

  if (entryMode === 'PERCENTAGE') {
    const bpsList = ordered.map((item) =>
      parsePercentToBps(item.percentage ?? '')
    );
    const amounts = allocateAmountsFromPercentages(totalDealPaise, bpsList);

    return ordered.map((item, idx) => ({
      sequenceNumber: item.sequenceNumber,
      name: item.name.trim(),
      description: (item.description ?? '').trim(),
      percentageBps: bpsList[idx],
      amountPaise: amounts[idx],
      dueDate: item.dueDate,
      milestoneReference: item.milestoneReference?.trim() || null,
    }));
  }

  const amountList = ordered.map((item) => {
    const paise = parseDecimalToPaise(item.amount ?? '');
    if (paise <= 0) {
      throw new Error(
        `Installment #${item.sequenceNumber} amount must be greater than zero.`
      );
    }
    return paise;
  });

  const sumAmounts = amountList.reduce((acc, v) => acc + v, 0);
  if (sumAmounts !== totalDealPaise) {
    throw new Error(
      `Total installment amount (${paiseToDecimalString(sumAmounts)}) must equal agreed deal value (${paiseToDecimalString(totalDealPaise)}).`
    );
  }

  let runningBps = 0;
  return ordered.map((item, idx) => {
    const isLast = idx === ordered.length - 1;
    const bps = isLast
      ? Math.max(1, 10000 - runningBps)
      : Math.max(1, Math.round((amountList[idx] * 10000) / totalDealPaise));
    runningBps += bps;

    return {
      sequenceNumber: item.sequenceNumber,
      name: item.name.trim(),
      description: (item.description ?? '').trim(),
      percentageBps: bps,
      amountPaise: amountList[idx],
      dueDate: item.dueDate,
      milestoneReference: item.milestoneReference?.trim() || null,
    };
  });
}

export function deriveInstallmentCalculation(params: {
  scheduledPaise: number;
  verifiedPaidPaise: number;
  pendingPaise: number;
  scheduleStatus: PaymentScheduleStatus;
  dueDate: string;
  todayDate: string;
}): {
  remainingPaise: number;
  overduePaise: number;
  completionPercent: number;
  effectiveStatus: PaymentInstallmentStatus;
} {
  const {
    scheduledPaise,
    verifiedPaidPaise,
    scheduleStatus,
    dueDate,
    todayDate,
  } = params;

  if (scheduleStatus === 'CANCELLED') {
    return {
      remainingPaise: 0,
      overduePaise: 0,
      completionPercent: 0,
      effectiveStatus: 'CANCELLED',
    };
  }

  const remainingPaise = Math.max(0, scheduledPaise - verifiedPaidPaise);
  const completionPercent =
    scheduledPaise > 0
      ? Math.min(100, Math.round((verifiedPaidPaise * 100) / scheduledPaise))
      : 0;

  let effectiveStatus: PaymentInstallmentStatus;
  if (verifiedPaidPaise >= scheduledPaise && scheduledPaise > 0) {
    effectiveStatus = 'PAID';
  } else if (verifiedPaidPaise > 0) {
    effectiveStatus = 'PARTIALLY_PAID';
  } else if (dueDate < todayDate) {
    effectiveStatus = 'OVERDUE';
  } else if (dueDate === todayDate) {
    effectiveStatus = 'DUE';
  } else {
    effectiveStatus = 'UPCOMING';
  }

  const overduePaise =
    dueDate < todayDate && remainingPaise > 0 ? remainingPaise : 0;

  return {
    remainingPaise,
    overduePaise,
    completionPercent,
    effectiveStatus,
  };
}

export function deriveScheduleStatus(params: {
  currentStatus: PaymentScheduleStatus;
  installmentStatuses: PaymentInstallmentStatus[];
  totalVerifiedPaidPaise: number;
}): PaymentScheduleStatus {
  const { currentStatus, installmentStatuses, totalVerifiedPaidPaise } = params;
  if (currentStatus === 'CANCELLED' || currentStatus === 'DRAFT') {
    return currentStatus;
  }

  if (
    installmentStatuses.length > 0 &&
    installmentStatuses.every((s) => s === 'PAID')
  ) {
    return 'COMPLETED';
  }

  if (totalVerifiedPaidPaise > 0) {
    return 'PARTIALLY_PAID';
  }

  return 'ACTIVE';
}
