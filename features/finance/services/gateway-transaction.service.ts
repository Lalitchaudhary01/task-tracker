import { prisma } from '@/lib/prisma';
import type { ListTransactionsQueryInput } from '../schemas/reconciliation.schema';
import type {
  FinanceAccessContextDTO,
  FinanceProfileDTO,
  GatewayTransactionsResponseDTO,
  UnifiedTransactionItemDTO,
} from '../types';
import {
  formatCurrencyPaise,
  parseDecimalToPaise,
} from './payment-calculation.service';
import { inspectRazorpayConfig } from './razorpay.service';

export async function listUnifiedTransactionsForWorkspace(
  context: FinanceAccessContextDTO,
  profile: FinanceProfileDTO,
  query: ListTransactionsQueryInput
): Promise<GatewayTransactionsResponseDTO> {
  const razorpayStatus = inspectRazorpayConfig();
  const locale = profile.currencyFormat;

  const [manualRows, gatewayRows, refundRows] = await Promise.all([
    prisma.manualPaymentRecord.findMany({
      where: { workspaceId: context.workspaceId },
      include: {
        client: { select: { name: true } },
        paymentSchedule: { select: { id: true, scheduleReference: true } },
        paymentInstallment: {
          select: { id: true, installmentReference: true, name: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.paymentTransaction.findMany({
      where: { workspaceId: context.workspaceId },
      include: {
        client: { select: { name: true } },
        paymentSchedule: { select: { id: true, scheduleReference: true } },
        paymentInstallment: {
          select: { id: true, installmentReference: true, name: true },
        },
        refunds: {
          where: {
            status: { in: ['REQUESTED', 'APPROVED', 'PROCESSING', 'PROCESSED'] },
          },
          select: { amount: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.paymentRefund.findMany({
      where: { workspaceId: context.workspaceId },
      include: {
        client: { select: { name: true } },
        paymentSchedule: { select: { id: true, scheduleReference: true } },
        paymentInstallment: {
          select: { id: true, installmentReference: true, name: true },
        },
        paymentTransaction: { select: { razorpayPaymentId: true } },
      },
      orderBy: { createdAt: 'desc' },
    }),
  ]);

  const manualItems: UnifiedTransactionItemDTO[] = manualRows.map((m) => {
    const amountPaise = parseDecimalToPaise(m.amount.toString());
    return {
      id: m.id,
      workspaceId: m.workspaceId,
      internalReference: m.paymentReference,
      entryType: 'MANUAL',
      paymentSource: 'MANUAL',
      clientId: m.clientId,
      clientName: m.client.name,
      scheduleId: m.paymentScheduleId,
      scheduleReference: m.paymentSchedule.scheduleReference,
      installmentId: m.paymentInstallmentId,
      installmentReference: m.paymentInstallment.installmentReference,
      installmentName: m.paymentInstallment.name,
      amount: m.amount.toString(),
      amountPaise,
      amountDisplay: formatCurrencyPaise(amountPaise, m.currency, locale),
      refundableRemainingPaise: 0,
      refundableRemainingDisplay: formatCurrencyPaise(0, m.currency, locale),
      currency: m.currency,
      paymentMethod: m.paymentMethod,
      status: m.verificationStatus,
      razorpayPaymentId: null,
      razorpayOrderId: null,
      razorpayPaymentLinkId: null,
      razorpayRefundId: null,
      referenceNumber: m.referenceNumber || m.paymentReference,
      occurredAt: m.paymentDate,
      createdAt: m.createdAt.toISOString(),
    };
  });

  const gatewayItems: UnifiedTransactionItemDTO[] = gatewayRows.map((g) => {
    const amountPaise = parseDecimalToPaise(g.amount.toString());
    const allocatedRefunds = g.refunds.reduce(
      (s, r) => s + parseDecimalToPaise(r.amount.toString()),
      0
    );
    const refundableRemainingPaise =
      g.gatewayStatus === 'CAPTURED'
        ? Math.max(0, amountPaise - allocatedRefunds)
        : 0;

    return {
      id: g.id,
      workspaceId: g.workspaceId,
      internalReference: g.internalReference,
      entryType: 'RAZORPAY',
      paymentSource: 'RAZORPAY',
      clientId: g.clientId,
      clientName: g.client.name,
      scheduleId: g.paymentScheduleId,
      scheduleReference: g.paymentSchedule.scheduleReference,
      installmentId: g.paymentInstallmentId,
      installmentReference: g.paymentInstallment.installmentReference,
      installmentName: g.paymentInstallment.name,
      amount: g.amount.toString(),
      amountPaise,
      amountDisplay: formatCurrencyPaise(amountPaise, g.currency, locale),
      refundableRemainingPaise,
      refundableRemainingDisplay: formatCurrencyPaise(
        refundableRemainingPaise,
        g.currency,
        locale
      ),
      currency: g.currency,
      paymentMethod: g.paymentMethod.toUpperCase(),
      status: g.gatewayStatus,
      razorpayPaymentId: g.razorpayPaymentId,
      razorpayOrderId: g.razorpayOrderId,
      razorpayPaymentLinkId: g.razorpayPaymentLinkId,
      razorpayRefundId: null,
      referenceNumber: g.razorpayPaymentId,
      occurredAt: (g.capturedAt ?? g.createdAt).toISOString().slice(0, 10),
      createdAt: g.createdAt.toISOString(),
    };
  });

  const refundItems: UnifiedTransactionItemDTO[] = refundRows.map((r) => {
    const amountPaise = parseDecimalToPaise(r.amount.toString());
    return {
      id: r.id,
      workspaceId: r.workspaceId,
      internalReference: r.refundReference,
      entryType: 'REFUND',
      paymentSource: 'RAZORPAY',
      clientId: r.clientId,
      clientName: r.client.name,
      scheduleId: r.paymentScheduleId,
      scheduleReference: r.paymentSchedule.scheduleReference,
      installmentId: r.paymentInstallmentId,
      installmentReference: r.paymentInstallment.installmentReference,
      installmentName: r.paymentInstallment.name,
      amount: r.amount.toString(),
      amountPaise,
      amountDisplay: formatCurrencyPaise(amountPaise, r.currency, locale),
      refundableRemainingPaise: 0,
      refundableRemainingDisplay: formatCurrencyPaise(0, r.currency, locale),
      currency: r.currency,
      paymentMethod: 'REFUND',
      status: r.status,
      razorpayPaymentId: r.paymentTransaction.razorpayPaymentId,
      razorpayOrderId: null,
      razorpayPaymentLinkId: null,
      razorpayRefundId: r.razorpayRefundId,
      referenceNumber: r.razorpayRefundId || r.refundReference,
      occurredAt: (r.processedAt ?? r.createdAt).toISOString().slice(0, 10),
      createdAt: r.createdAt.toISOString(),
    };
  });

  let unified = [...gatewayItems, ...manualItems, ...refundItems].sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt)
  );

  if (query.entryType !== 'ALL') {
    unified = unified.filter((i) => i.entryType === query.entryType);
  }
  if (query.status !== 'ALL') {
    unified = unified.filter((i) => i.status === query.status);
  }
  const q = query.search.trim().toLowerCase();
  if (q) {
    unified = unified.filter(
      (i) =>
        i.internalReference.toLowerCase().includes(q) ||
        i.clientName.toLowerCase().includes(q) ||
        i.scheduleReference.toLowerCase().includes(q) ||
        i.installmentReference.toLowerCase().includes(q) ||
        i.referenceNumber.toLowerCase().includes(q)
    );
  }

  const onlineCapturedPaise = gatewayRows
    .filter((g) => g.gatewayStatus === 'CAPTURED')
    .reduce((s, g) => s + parseDecimalToPaise(g.amount.toString()), 0);
  const manualVerifiedPaise = manualRows
    .filter((m) => m.verificationStatus === 'VERIFIED')
    .reduce((s, m) => s + parseDecimalToPaise(m.amount.toString()), 0);
  const refundsProcessedPaise = refundRows
    .filter((r) => r.status === 'PROCESSED')
    .reduce((s, r) => s + parseDecimalToPaise(r.amount.toString()), 0);
  const failedGatewayCount = gatewayRows.filter(
    (g) => g.gatewayStatus === 'FAILED'
  ).length;

  const currency = profile.defaultCurrency || 'INR';
  const totalCount = unified.length;
  const start = (query.page - 1) * query.pageSize;

  return {
    context,
    profile,
    razorpayStatus,
    items: unified.slice(start, start + query.pageSize),
    totalCount,
    page: query.page,
    pageSize: query.pageSize,
    summary: {
      onlineCapturedPaise,
      onlineCapturedDisplay: formatCurrencyPaise(
        onlineCapturedPaise,
        currency,
        locale
      ),
      manualVerifiedPaise,
      manualVerifiedDisplay: formatCurrencyPaise(
        manualVerifiedPaise,
        currency,
        locale
      ),
      refundsProcessedPaise,
      refundsProcessedDisplay: formatCurrencyPaise(
        refundsProcessedPaise,
        currency,
        locale
      ),
      failedGatewayCount,
    },
  };
}
