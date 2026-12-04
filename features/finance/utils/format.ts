import type {
  FinanceCurrencyFormat,
  FinanceEffectiveRole,
  RazorpayIntegrationStatus,
} from '../types';

export function formatFinanceCurrencyZero(
  currency = 'INR',
  locale: FinanceCurrencyFormat = 'en-IN'
): string {
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(0);
  } catch {
    return `${currency} 0.00`;
  }
}

export function formatFinanceRoleDisplay(role: FinanceEffectiveRole): string {
  switch (role) {
    case 'ADMIN_OVERSIGHT':
      return 'Admin Oversight';
    case 'FINANCE_ADMIN':
      return 'Finance Admin';
    case 'FINANCE_EXECUTIVE':
      return 'Finance Executive';
    case 'FINANCE_VIEWER':
      return 'Finance Viewer';
  }
}

export function formatRazorpayStatusLabel(
  status: string | RazorpayIntegrationStatus
): string {
  switch (status) {
    case 'TEST_MODE':
    case 'CONFIGURED_TEST':
      return 'Connected (Test Mode)';
    case 'LIVE_MODE':
    case 'CONFIGURED_LIVE':
      return 'Connected (Live Mode)';
    case 'CONFIGURATION_REQUIRED':
      return 'Configuration required';
    case 'CONNECTION_ERROR':
      return 'Connection error';
    case 'NOT_CONFIGURED':
    default:
      return 'Not configured';
  }
}

export const FISCAL_MONTH_LABELS: Array<{ value: number; label: string }> = [
  { value: 1, label: 'January (Jan – Dec)' },
  { value: 4, label: 'April (Apr – Mar / India FY)' },
  { value: 7, label: 'July (Jul – Jun)' },
  { value: 10, label: 'October (Oct – Sep)' },
];
