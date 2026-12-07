import { cache } from 'react';
import { prisma } from '@/lib/prisma';
import { recordAuditLog } from '@/lib/audit';
import type { AuthUser } from '@/lib/rbac';
import { DEFAULT_FINANCE_WORKSPACE_ID } from '../constants/navigation';
import type { UpdateFinanceProfileInput } from '../schemas/finance-settings.schema';
import type {
  FinanceCurrencyFormat,
  FinanceDateFormat,
  FinancePaymentMethod,
  FinanceProfileDTO,
  RazorpayIntegrationStatus,
} from '../types';
import { formatRazorpayStatusLabel } from '../utils/format';
import { inspectRazorpayConfig } from './razorpay.service';
import { updateRazorpayStatusForWorkspace } from '../repositories';

const ALLOWED_PAYMENT_METHODS = new Set<FinancePaymentMethod>([
  'UPI',
  'BANK_TRANSFER',
  'CARD',
  'RAZORPAY_LINK',
  'CHEQUE',
]);

export function parseSupportedPaymentMethods(rawJson: string): FinancePaymentMethod[] {
  try {
    const parsed = JSON.parse(rawJson);
    if (Array.isArray(parsed)) {
      const valid = parsed.filter(
        (item): item is FinancePaymentMethod =>
          typeof item === 'string' &&
          ALLOWED_PAYMENT_METHODS.has(item as FinancePaymentMethod)
      );
      if (valid.length > 0) return valid;
    }
  } catch {
    // Fall back to default placeholder methods if DB JSON is malformed
  }
  return ['UPI', 'BANK_TRANSFER', 'CARD', 'RAZORPAY_LINK'];
}

export function serializeFinanceProfile(row: {
  id: string;
  workspaceId: string;
  legalBusinessName: string;
  defaultCurrency: string;
  currencyFormat: string;
  timezone: string;
  dateFormat: string;
  fiscalYearStartMonth: number;
  supportedMethodsJson: string;
  razorpayStatus: string;
  remindersEnabled: boolean;
  defaultPaymentTerms: string;
  updatedAt: Date;
}): FinanceProfileDTO {
  const currencyFormat: FinanceCurrencyFormat =
    row.currencyFormat === 'en-US' ? 'en-US' : 'en-IN';
  const dateFormat: FinanceDateFormat =
    row.dateFormat === 'DD/MM/YYYY' ||
    row.dateFormat === 'YYYY-MM-DD' ||
    row.dateFormat === 'MMM D, YYYY'
      ? row.dateFormat
      : 'DD MMM YYYY';
  const liveConfig = inspectRazorpayConfig();
  const razorpayStatus: RazorpayIntegrationStatus =
    liveConfig.status !== 'NOT_CONFIGURED'
      ? liveConfig.status
      : row.razorpayStatus === 'TEST_MODE' ||
          row.razorpayStatus === 'LIVE_MODE' ||
          row.razorpayStatus === 'CONFIGURATION_REQUIRED' ||
          row.razorpayStatus === 'CONNECTION_ERROR'
        ? (row.razorpayStatus as RazorpayIntegrationStatus)
        : row.razorpayStatus === 'CONFIGURED_TEST'
          ? 'TEST_MODE'
          : row.razorpayStatus === 'CONFIGURED_LIVE'
            ? 'LIVE_MODE'
            : 'NOT_CONFIGURED';

  return {
    id: row.id,
    workspaceId: row.workspaceId,
    legalBusinessName: row.legalBusinessName,
    defaultCurrency: row.defaultCurrency || 'INR',
    currencyFormat,
    timezone: row.timezone,
    dateFormat,
    fiscalYearStartMonth: row.fiscalYearStartMonth || 4,
    supportedMethods: parseSupportedPaymentMethods(row.supportedMethodsJson),
    razorpayStatus,
    razorpayStatusLabel: formatRazorpayStatusLabel(razorpayStatus),
    remindersEnabled: row.remindersEnabled,
    defaultPaymentTerms: row.defaultPaymentTerms,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export const getOrInitializeFinanceProfile = cache(
  async (
    workspaceId = DEFAULT_FINANCE_WORKSPACE_ID
  ): Promise<FinanceProfileDTO> => {
    const existing = await prisma.financeProfile.findUnique({
      where: { workspaceId },
    });

    if (existing) {
      return serializeFinanceProfile(existing);
    }

    const workspaceSettings = await prisma.workspaceSettings.findUnique({
      where: { id: workspaceId },
      select: {
        workspaceName: true,
        timezone: true,
      },
    });

    const created = await prisma.financeProfile.create({
      data: {
        workspaceId,
        legalBusinessName: workspaceSettings?.workspaceName || 'ArthoVista Workspace',
        defaultCurrency: 'INR',
        currencyFormat: 'en-IN',
        timezone: workspaceSettings?.timezone || 'Asia/Kolkata (IST, UTC+05:30)',
        dateFormat: 'DD MMM YYYY',
        fiscalYearStartMonth: 4,
        supportedMethodsJson: JSON.stringify([
          'UPI',
          'BANK_TRANSFER',
          'CARD',
          'RAZORPAY_LINK',
        ]),
        razorpayStatus: 'NOT_CONFIGURED',
        remindersEnabled: false,
        defaultPaymentTerms: 'Net 15 Days',
      },
    });

    return serializeFinanceProfile(created);
  }
);

export async function saveFinanceProfileSettings(
  actor: AuthUser,
  input: UpdateFinanceProfileInput
): Promise<FinanceProfileDTO> {
  await getOrInitializeFinanceProfile(input.workspaceId);

  const uniqueMethods = Array.from(new Set(input.supportedMethods));

  const updated = await prisma.financeProfile.update({
    where: { workspaceId: input.workspaceId },
    data: {
      legalBusinessName: input.legalBusinessName,
      defaultCurrency: input.defaultCurrency,
      currencyFormat: input.currencyFormat,
      timezone: input.timezone,
      dateFormat: input.dateFormat,
      fiscalYearStartMonth: input.fiscalYearStartMonth,
      supportedMethodsJson: JSON.stringify(uniqueMethods),
      remindersEnabled: input.remindersEnabled,
      defaultPaymentTerms: input.defaultPaymentTerms,
      updatedById: actor.id,
    },
  });

  await recordAuditLog({
    actor,
    action: 'finance.profile.updated',
    targetType: 'FINANCE_PROFILE',
    targetId: updated.id,
    targetLabel: updated.legalBusinessName,
    metadata: {
      workspaceId: input.workspaceId,
      defaultCurrency: updated.defaultCurrency,
      currencyFormat: updated.currencyFormat,
      timezone: updated.timezone,
      dateFormat: updated.dateFormat,
      fiscalYearStartMonth: updated.fiscalYearStartMonth,
      remindersEnabled: updated.remindersEnabled,
      supportedMethods: uniqueMethods,
    },
  });

  return serializeFinanceProfile(updated);
}

export async function recordRazorpayConnectionCheck(
  actor: AuthUser,
  workspaceId: string,
  result: { status: RazorpayIntegrationStatus; reachable: boolean }
): Promise<void> {
  await updateRazorpayStatusForWorkspace(workspaceId, result.status);

  await recordAuditLog({
    actor,
    action: 'finance.gateway.connection_tested',
    targetType: 'PAYMENT_GATEWAY',
    targetId: workspaceId,
    targetLabel: `Razorpay status check: ${result.status}`,
    metadata: {
      workspaceId,
      status: result.status,
      reachable: result.reachable,
    },
  });
}
