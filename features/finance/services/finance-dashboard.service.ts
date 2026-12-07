import { measurePerf } from '@/lib/perf';
import { prisma } from '@/lib/prisma';
import type {
  FinanceAccessContextDTO,
  FinanceActivityEventDTO,
  FinanceOverviewDTO,
  FinanceProfileDTO,
  FinanceSummaryCardDTO,
  PaymentScheduleSummaryDTO,
} from '../types';
import { getOrInitializeFinanceProfile } from './finance-profile.service';
import {
  deriveInstallmentCalculation,
  formatCurrencyPaise,
  getTodayIsoDateInTimezone,
  parseDecimalToPaise,
} from './payment-calculation.service';
import { serializePaymentScheduleSummary } from './payment-schedule.service';
import { inspectRazorpayConfig } from './razorpay.service';
import { diffIsoDays } from './collection.service';

export interface OverviewAggregationInput {
  profile: Pick<
    FinanceProfileDTO,
    'defaultCurrency' | 'currencyFormat' | 'timezone'
  >;
  schedulesCount: number;
  totalDealPaise: number;
  totalReceivedPaise: number;
  onlineReceivedPaise: number;
  onlineThisMonthPaise: number;
  manualReceivedPaise: number;
  outstandingPaise: number;
  overduePaise: number;
  overdueCount: number;
  upcomingCount: number;
  upcomingPaise: number;
  partiallyPaidCount: number;
  partiallyPaidRemainingPaise: number;
  pendingLinksCount: number;
  expiredLinksCount: number;
  failedGatewayCount: number;
  refundsPendingCount: number;
  refundsProcessedPaise: number;
  reconciliationOpenCount: number;
}

export function buildOverviewSummaryCards(
  agg: OverviewAggregationInput
): FinanceSummaryCardDTO[] {
  const { profile } = agg;
  const currency = profile.defaultCurrency || 'INR';
  const locale = profile.currencyFormat;
  const hasSchedules = agg.schedulesCount > 0;

  return [
    {
      key: 'total_deal_value',
      label: 'Total Scheduled Deal Value',
      valueDisplay: formatCurrencyPaise(agg.totalDealPaise, currency, locale),
      statusLabel: hasSchedules ? `${agg.schedulesCount} active` : 'Zero records',
      helperText: hasSchedules
        ? 'Aggregated across active, partially paid, and completed workspace schedules.'
        : 'Create an active client payment schedule to track deal values.',
      configured: true,
      targetPhase: 2,
    },
    {
      key: 'amount_received',
      label: 'Net Verified Amount Received',
      valueDisplay: formatCurrencyPaise(agg.totalReceivedPaise, currency, locale),
      statusLabel:
        agg.totalReceivedPaise > 0 ? 'Manual + Gateway net' : 'Zero settled',
      helperText:
        'Manual verified receipts + captured Razorpay payments minus processed refunds (never double-counted).',
      configured: true,
      targetPhase: 3,
    },
    {
      key: 'online_received',
      label: 'Online Payments (Razorpay)',
      valueDisplay: formatCurrencyPaise(agg.onlineReceivedPaise, currency, locale),
      statusLabel: `This month: ${formatCurrencyPaise(agg.onlineThisMonthPaise, currency, locale)}`,
      helperText: `${agg.failedGatewayCount} failed gateway payment${agg.failedGatewayCount === 1 ? '' : 's'} logged separately (never added to totals).`,
      configured: true,
      targetPhase: 3,
    },
    {
      key: 'manual_received',
      label: 'Manual Payments Verified',
      valueDisplay: formatCurrencyPaise(agg.manualReceivedPaise, currency, locale),
      statusLabel: 'Verified entries',
      helperText:
        'Bank transfers, UPI, cheque, or cash settlements verified by authorized accounts reviewers.',
      configured: true,
      targetPhase: 2,
    },
    {
      key: 'outstanding_amount',
      label: 'Outstanding Balance',
      valueDisplay: formatCurrencyPaise(agg.outstandingPaise, currency, locale),
      statusLabel:
        agg.overdueCount > 0
          ? `${agg.overdueCount} overdue (${formatCurrencyPaise(agg.overduePaise, currency, locale)})`
          : 'No overdue',
      helperText: `${agg.upcomingCount} upcoming/due (${formatCurrencyPaise(agg.upcomingPaise, currency, locale)}) • ${agg.partiallyPaidCount} partial (${formatCurrencyPaise(agg.partiallyPaidRemainingPaise, currency, locale)}).`,
      configured: true,
      targetPhase: 2,
    },
    {
      key: 'pending_payment_links',
      label: 'Payment Links & Refunds',
      valueDisplay: `${agg.pendingLinksCount} Active Links`,
      statusLabel: `${agg.expiredLinksCount} expired • ${agg.refundsPendingCount} refunds pending`,
      helperText: `Processed refunds: ${formatCurrencyPaise(agg.refundsProcessedPaise, currency, locale)} • Open reconciliation issues: ${agg.reconciliationOpenCount}.`,
      configured: true,
      targetPhase: 3,
    },
  ];
}

export async function loadFinanceOverviewData(
  context: FinanceAccessContextDTO
): Promise<FinanceOverviewDTO> {
  return measurePerf(
    'finance:overview',
    async () => {
      const profile = await getOrInitializeFinanceProfile(context.workspaceId);
  const razorpayStatus = inspectRazorpayConfig();
  const todayDate = getTodayIsoDateInTimezone(profile.timezone);
  const monthStart = new Date(
    Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1)
  );

  const [
    activeFinanceUsersCount,
    pendingVerificationCount,
    scheduleRows,
    gatewayTxRows,
    linkRows,
    refundRows,
    reconciliationOpenCount,
    milestoneRows,
    reminderJobRows,
    contractRows,
    auditRows,
  ] = await Promise.all([
    prisma.financeModuleAccess.count({
      where: { workspaceId: context.workspaceId, isActive: true },
    }),
    prisma.manualPaymentRecord.count({
      where: {
        workspaceId: context.workspaceId,
        verificationStatus: 'PENDING_VERIFICATION',
      },
    }),
    prisma.paymentSchedule.findMany({
      where: { workspaceId: context.workspaceId },
      include: {
        client: { select: { name: true, code: true, industry: true } },
        project: { select: { name: true } },
        assignedEmployee: { select: { name: true } },
        createdBy: { select: { name: true } },
        installments: {
          orderBy: { sequenceNumber: 'asc' },
          include: {
            manualPayments: {
              select: { amount: true, verificationStatus: true },
            },
            transactions: {
              select: { amount: true, gatewayStatus: true },
            },
            refunds: {
              select: { amount: true, status: true },
            },
          },
        },
        manualPayments: {
          select: { amount: true, verificationStatus: true },
        },
        transactions: {
          select: { amount: true, gatewayStatus: true },
        },
        refunds: {
          select: { amount: true, status: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.paymentTransaction.findMany({
      where: { workspaceId: context.workspaceId },
      select: { amount: true, gatewayStatus: true, capturedAt: true, createdAt: true },
    }),
    prisma.financePaymentLink.findMany({
      where: { workspaceId: context.workspaceId },
      select: { status: true },
    }),
    prisma.paymentRefund.findMany({
      where: { workspaceId: context.workspaceId },
      select: { amount: true, status: true },
    }),
    prisma.paymentReconciliationIssue.count({
      where: {
        workspaceId: context.workspaceId,
        status: { in: ['OPEN', 'INVESTIGATING'] },
      },
    }),
    prisma.projectMilestone.findMany({
      where: { workspaceId: context.workspaceId },
      select: { status: true, releaseState: true },
    }),
    prisma.financeReminderJob.findMany({
      where: { workspaceId: context.workspaceId },
      select: { status: true },
    }),
    prisma.financeContract.findMany({
      where: { workspaceId: context.workspaceId },
      select: {
        status: true,
        contractValue: true,
        mismatchResolved: true,
        paymentSchedule: { select: { totalAmount: true, currency: true } },
        currency: true,
      },
    }),
    prisma.auditLog.findMany({
      where: {
        targetType: {
          in: [
            'FINANCE_PROFILE',
            'FINANCE_ACCESS',
            'PAYMENT_SCHEDULE',
            'PAYMENT_INSTALLMENT',
            'MANUAL_PAYMENT',
            'FINANCE_PAYMENT_LINK',
            'PAYMENT_TRANSACTION',
            'PAYMENT_REFUND',
            'RECONCILIATION_ISSUE',
            'PAYMENT_GATEWAY',
            'PROJECT_MILESTONE',
            'FINANCE_COLLECTION',
            'FINANCE_REMINDER',
            'REMINDER_SETTINGS',
            'CLIENT_COMM_PREF',
            'FINANCE_CONTRACT',
            'FINANCE_CONTRACT_TEMPLATE',
            'FINANCE_REPORT',
          ],
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 14,
      select: {
        id: true,
        action: true,
        targetType: true,
        targetId: true,
        targetLabel: true,
        actorName: true,
        actorEmail: true,
        actorRole: true,
        createdAt: true,
      },
    }),
  ]);

  let nonCancelledSchedulesCount = 0;
  let totalDealPaise = 0;
  let totalReceivedPaise = 0;
  let manualReceivedPaise = 0;
  let overduePaise = 0;
  let overdueCount = 0;
  let upcomingCount = 0;
  let upcomingPaise = 0;
  let partiallyPaidCount = 0;
  let partiallyPaidRemainingPaise = 0;
  let dueTodayCount = 0;
  let dueNext7DaysCount = 0;

  for (const sch of scheduleRows) {
    if (sch.status === 'CANCELLED' || sch.status === 'DRAFT') {
      continue;
    }
    nonCancelledSchedulesCount += 1;
    totalDealPaise += parseDecimalToPaise(sch.totalAmount.toString());

    for (const inst of sch.installments) {
      const scheduledPaise = parseDecimalToPaise(inst.amount.toString());
      let verifiedManual = 0;
      let pendingManual = 0;

      for (const p of inst.manualPayments) {
        const pPaise = parseDecimalToPaise(p.amount.toString());
        if (p.verificationStatus === 'VERIFIED') verifiedManual += pPaise;
        else if (p.verificationStatus === 'PENDING_VERIFICATION')
          pendingManual += pPaise;
      }

      const verifiedGateway = inst.transactions
        .filter((t) => t.gatewayStatus === 'CAPTURED')
        .reduce((s, t) => s + parseDecimalToPaise(t.amount.toString()), 0);
      const processedRefunds = inst.refunds
        .filter((r) => r.status === 'PROCESSED')
        .reduce((s, r) => s + parseDecimalToPaise(r.amount.toString()), 0);

      const instNetPaid = Math.max(
        0,
        verifiedManual + verifiedGateway - processedRefunds
      );

      manualReceivedPaise += verifiedManual;
      totalReceivedPaise += instNetPaid;

      const calc = deriveInstallmentCalculation({
        scheduledPaise,
        verifiedPaidPaise: instNetPaid,
        pendingPaise: pendingManual,
        scheduleStatus: sch.status as 'ACTIVE' | 'PARTIALLY_PAID' | 'COMPLETED',
        dueDate: inst.dueDate,
        todayDate,
      });

      if (calc.overduePaise > 0) {
        overdueCount += 1;
        overduePaise += calc.overduePaise;
      }
      if (calc.remainingPaise > 0) {
        const delta = diffIsoDays(todayDate, inst.dueDate);
        if (delta === 0) dueTodayCount += 1;
        if (delta >= 0 && delta <= 7) dueNext7DaysCount += 1;
      }

      if (calc.effectiveStatus === 'UPCOMING' || calc.effectiveStatus === 'DUE') {
        upcomingCount += 1;
        upcomingPaise += calc.remainingPaise;
      } else if (calc.effectiveStatus === 'PARTIALLY_PAID') {
        partiallyPaidCount += 1;
        partiallyPaidRemainingPaise += calc.remainingPaise;
      }
    }
  }

  let onlineReceivedPaise = 0;
  let onlineThisMonthPaise = 0;
  let failedGatewayCount = 0;
  for (const gt of gatewayTxRows) {
    if (gt.gatewayStatus === 'CAPTURED') {
      const amt = parseDecimalToPaise(gt.amount.toString());
      onlineReceivedPaise += amt;
      const capDate = gt.capturedAt ?? gt.createdAt;
      if (capDate >= monthStart) {
        onlineThisMonthPaise += amt;
      }
    } else if (gt.gatewayStatus === 'FAILED') {
      failedGatewayCount += 1;
    }
  }

  const pendingLinksCount = linkRows.filter(
    (l) => l.status === 'CREATED' || l.status === 'PARTIALLY_PAID'
  ).length;
  const expiredLinksCount = linkRows.filter(
    (l) => l.status === 'EXPIRED'
  ).length;
  const refundsPendingCount = refundRows.filter(
    (r) =>
      r.status === 'REQUESTED' ||
      r.status === 'APPROVED' ||
      r.status === 'PROCESSING'
  ).length;
  const refundsProcessedPaise = refundRows
    .filter((r) => r.status === 'PROCESSED')
    .reduce((s, r) => s + parseDecimalToPaise(r.amount.toString()), 0);

  const outstandingPaise = Math.max(0, totalDealPaise - totalReceivedPaise);

  const summaryCards = buildOverviewSummaryCards({
    profile,
    schedulesCount: nonCancelledSchedulesCount,
    totalDealPaise,
    totalReceivedPaise,
    onlineReceivedPaise,
    onlineThisMonthPaise,
    manualReceivedPaise,
    outstandingPaise,
    overduePaise,
    overdueCount,
    upcomingCount,
    upcomingPaise,
    partiallyPaidCount,
    partiallyPaidRemainingPaise,
    pendingLinksCount,
    expiredLinksCount,
    failedGatewayCount,
    refundsPendingCount,
    refundsProcessedPaise,
    reconciliationOpenCount,
  });

  const recentSchedules: PaymentScheduleSummaryDTO[] = scheduleRows
    .slice(0, 5)
    .map((row) =>
      serializePaymentScheduleSummary(row, profile.currencyFormat)
    );

  const recentEvents: FinanceActivityEventDTO[] = auditRows.map((row) => ({
    id: row.id,
    action: row.action,
    targetType: row.targetType,
    targetId: row.targetId,
    targetLabel: row.targetLabel,
    actorName: row.actorName,
    actorEmail: row.actorEmail,
    actorRole: row.actorRole,
    createdAt: row.createdAt.toISOString(),
  }));

  const milestoneMetrics = {
    total: milestoneRows.length,
    paymentPending: milestoneRows.filter(
      (m) => m.status === 'PAYMENT_PENDING' || m.releaseState === 'BLOCKED'
    ).length,
    readyForRelease: milestoneRows.filter(
      (m) => m.releaseState === 'READY' || m.status === 'READY_FOR_RELEASE'
    ).length,
    released: milestoneRows.filter(
      (m) => m.releaseState === 'RELEASED' || m.releaseState === 'OVERRIDDEN'
    ).length,
    onHold: milestoneRows.filter((m) => m.status === 'ON_HOLD').length,
  };

  const currency = profile.defaultCurrency || 'INR';
  const collectionMetrics = {
    totalOutstandingDisplay: formatCurrencyPaise(
      outstandingPaise,
      currency,
      profile.currencyFormat
    ),
    totalOverdueDisplay: formatCurrencyPaise(
      overduePaise,
      currency,
      profile.currencyFormat
    ),
    dueTodayCount,
    dueNext7DaysCount,
    remindersSentCount: reminderJobRows.filter((r) =>
      ['SENT', 'ACCEPTED', 'DELIVERED', 'READ'].includes(r.status)
    ).length,
    remindersFailedCount: reminderJobRows.filter((r) => r.status === 'FAILED')
      .length,
  };

  const activeContractValuePaise = contractRows
    .filter((c) => c.status === 'ACTIVE')
    .reduce((s, c) => s + parseDecimalToPaise(c.contractValue.toString()), 0);
  const mismatchCount = contractRows.filter((c) => {
    if (c.mismatchResolved || !c.paymentSchedule) return false;
    const cv = parseDecimalToPaise(c.contractValue.toString());
    const sv = parseDecimalToPaise(c.paymentSchedule.totalAmount.toString());
    return cv !== sv || c.currency !== c.paymentSchedule.currency;
  }).length;
  const contractMetrics = {
    totalContracts: contractRows.length,
    pendingReviewCount: contractRows.filter((c) => c.status === 'PENDING_REVIEW')
      .length,
    activeContractsCount: contractRows.filter((c) => c.status === 'ACTIVE')
      .length,
    activeContractValueDisplay: formatCurrencyPaise(
      activeContractValuePaise,
      currency,
      profile.currencyFormat
    ),
    mismatchCount,
  };

  return {
    context,
    profile,
    razorpayStatus,
    summaryCards,
    activeFinanceUsersCount,
    pendingVerificationCount,
    milestoneMetrics,
    collectionMetrics,
    contractMetrics,
    recentSchedules,
    recentEvents,
  };
    },
    'dashboard',
    { route: '/finance/overview' }
  );
}
