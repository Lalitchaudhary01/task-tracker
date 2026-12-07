import type { AnalyticsDataSourceStatus } from '../types';

export function getDataSourceStatusBadgeMeta(
  status: AnalyticsDataSourceStatus
): {
  label: string;
  className: string;
} {
  switch (status) {
    case 'AVAILABLE':
      return {
        label: 'Available',
        className: 'border-emerald-200 bg-emerald-50 text-emerald-700',
      };
    case 'PARTIALLY_AVAILABLE':
      return {
        label: 'Partially Available',
        className: 'border-amber-200 bg-amber-50 text-amber-800',
      };
    case 'EXTERNAL_INTEGRATION_REQUIRED':
      return {
        label: 'External Integration Required',
        className: 'border-indigo-200 bg-indigo-50 text-[#5249C9]',
      };
    case 'NOT_IMPLEMENTED':
    default:
      return {
        label: 'Not Implemented',
        className: 'border-slate-200 bg-slate-100 text-slate-600',
      };
  }
}

export function formatFiscalYearLabel(startMonth: number): string {
  const months = [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
  ];
  const safeIndex = Math.max(0, Math.min(11, Math.floor(startMonth) - 1));
  const endIndex = (safeIndex + 11) % 12;
  return `${months[safeIndex]} – ${months[endIndex]}`;
}

export function formatInrCurrencyPaise(
  paise: number,
  currency = 'INR',
  options: { compact?: boolean; decimals?: number } = {}
): string {
  const value = paise / 100;
  const decimals = options.decimals ?? (paise % 100 === 0 ? 0 : 2);

  if (options.compact && Math.abs(value) >= 100000) {
    try {
      return new Intl.NumberFormat('en-IN', {
        style: 'currency',
        currency,
        notation: 'compact',
        maximumFractionDigits: 2,
      }).format(value);
    } catch {
      // Fall through to standard formatting
    }
  }

  try {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency,
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    }).format(value);
  } catch {
    return `${currency} ${value.toFixed(decimals)}`;
  }
}

export function formatIntegerCount(value: number): string {
  return new Intl.NumberFormat('en-IN', {
    maximumFractionDigits: 0,
  }).format(Math.round(value));
}

export function formatPercentValue(value: number, decimals = 1): string {
  return `${value.toFixed(decimals)}%`;
}

export function formatIsoMonthLabel(monthKey: string): string {
  const [yStr, mStr] = monthKey.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  if (!y || !m || m < 1 || m > 12) return monthKey;
  const dt = new Date(Date.UTC(y, m - 1, 1));
  return new Intl.DateTimeFormat('en-IN', {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(dt);
}
