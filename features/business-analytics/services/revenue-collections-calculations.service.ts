import { deriveInstallmentCalculation } from '@/features/finance/services/payment-calculation.service';
import type {
  AnalyticsDateRange,
  ClientCollectionRowDTO,
  ClientRevenueRowDTO,
  FinancialYearComparisonPointDTO,
  FiscalYearTotalRowDTO,
  InstallmentDueRowDTO,
  PaymentAgeingBucketDTO,
  PaymentChannelStatusSummaryDTO,
  PaymentMethodBreakdownDTO,
  Phase3KpiCardDTO,
  ProjectRevenueRowDTO,
  RefundAnalyticsRowDTO,
  RefundStatusSummaryDTO,
  RevenueAnalyticsDTO,
  CollectionsAnalyticsDTO,
  RevenueBucketPointDTO,
  RevenueForecastHorizonDTO,
  RevenueTrendGranularity,
  ServiceCategoryBreakdownDTO,
  StatusDistributionItemDTO,
} from '../types';
import {
  formatIntegerCount,
  formatInrCurrencyPaise,
  formatIsoMonthLabel,
  formatPercentValue,
} from '../utils';
import {
  addDaysToIsoDate,
  computeComparison,
} from './executive-calculations.service';

// ==========================================
// NORMALIZED PHASE 3 INPUT DATASET TYPES
// ==========================================

export interface Phase3ScheduleRow {
  id: string;
  scheduleReference: string;
  clientId: string;
  clientName: string;
  clientCode: string;
  projectId: string | null;
  projectCode: string | null;
  projectName: string | null;
  projectStatus: string | null;
  serviceName: string;
  status: string; // DRAFT | ACTIVE | PARTIALLY_PAID | COMPLETED | CANCELLED
  totalAmountPaise: number;
  bookedIsoDate: string;
}

export interface Phase3InstallmentRow {
  id: string;
  installmentReference: string;
  paymentScheduleId: string;
  scheduleReference: string;
  scheduleStatus: string;
  clientId: string;
  clientName: string;
  clientCode: string;
  projectId: string | null;
  projectName: string | null;
  amountPaise: number;
  dueDate: string;
  status: string;
  activeDispute: boolean;
}

export interface Phase3ManualPaymentRow {
  id: string;
  paymentInstallmentId: string;
  paymentScheduleId: string;
  scheduleStatus: string;
  clientId: string;
  projectId: string | null;
  paymentMethod: string;
  amountPaise: number;
  paymentDate: string;
  verificationStatus: string; // PENDING_VERIFICATION | VERIFIED | REJECTED
}

export interface Phase3GatewayTransactionRow {
  id: string;
  paymentInstallmentId: string;
  paymentScheduleId: string;
  scheduleStatus: string;
  clientId: string;
  projectId: string | null;
  paymentMethod: string;
  amountPaise: number;
  gatewayStatus: string; // CAPTURED | FAILED | AUTHORIZED
  occurredIsoDate: string;
}

export interface Phase3RefundRow {
  id: string;
  refundReference: string;
  paymentInstallmentId: string;
  paymentScheduleId: string;
  scheduleReference: string;
  scheduleStatus: string;
  clientId: string;
  clientName: string;
  projectId: string | null;
  amountPaise: number;
  status: string; // REQUESTED | APPROVED | REJECTED | PROCESSING | PROCESSED | FAILED | CANCELLED
  reason: string;
  requestedIsoDate: string;
  processedIsoDate: string | null;
}

export interface Phase3DatasetInput {
  schedules: Phase3ScheduleRow[];
  installments: Phase3InstallmentRow[];
  manualPayments: Phase3ManualPaymentRow[];
  gatewayTransactions: Phase3GatewayTransactionRow[];
  refunds: Phase3RefundRow[];
}

// ==========================================
// CALENDAR, FISCAL YEAR & AGEING HELPERS
// ==========================================

export function diffCalendarDays(laterIso: string, earlierIso: string): number {
  const [y1, m1, d1] = laterIso.split('-').map(Number);
  const [y2, m2, d2] = earlierIso.split('-').map(Number);
  const ms1 = Date.UTC(y1, m1 - 1, d1);
  const ms2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((ms1 - ms2) / 86_400_000);
}

export function getFiscalYearInfo(isoDate: string): {
  fyStartYear: number;
  fyLabel: string;
  monthNumber: number;
} {
  const [y, m] = isoDate.split('-').map(Number);
  const fyStartYear = m >= 4 ? y : y - 1;
  const nextTwo = String((fyStartYear + 1) % 100).padStart(2, '0');
  return {
    fyStartYear,
    fyLabel: `FY ${fyStartYear}-${nextTwo}`,
    monthNumber: m,
  };
}

export function getTrendBucketKeyAndLabel(
  isoDate: string,
  granularity: RevenueTrendGranularity
): { bucketKey: string; label: string } {
  const [y, m, d] = isoDate.split('-').map(Number);
  switch (granularity) {
    case 'DAILY':
      return { bucketKey: isoDate, label: isoDate };
    case 'WEEKLY': {
      const dt = new Date(Date.UTC(y, m - 1, d));
      const day = dt.getUTCDay();
      const diffToMonday = day === 0 ? -6 : 1 - day;
      const monday = new Date(dt.getTime() + diffToMonday * 86_400_000);
      const key = monday.toISOString().slice(0, 10);
      return { bucketKey: key, label: `Wk ${key}` };
    }
    case 'MONTHLY': {
      const key = `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}`;
      return { bucketKey: key, label: formatIsoMonthLabel(key) };
    }
    case 'QUARTERLY': {
      const q = Math.floor((m - 1) / 3) + 1;
      const key = `${y}-Q${q}`;
      return { bucketKey: key, label: key };
    }
  }
}

function enumerateTrendBuckets(
  startDate: string,
  endDate: string,
  granularity: RevenueTrendGranularity
): Array<{ bucketKey: string; label: string }> {
  const buckets = new Map<string, string>();
  let cursor = startDate;
  let guard = 0;
  while (cursor <= endDate && guard < 1500) {
    const b = getTrendBucketKeyAndLabel(cursor, granularity);
    if (!buckets.has(b.bucketKey)) {
      buckets.set(b.bucketKey, b.label);
    }
    if (granularity === 'DAILY') {
      cursor = addDaysToIsoDate(cursor, 1);
    } else if (granularity === 'WEEKLY') {
      cursor = addDaysToIsoDate(cursor, 7);
    } else {
      const [y, m] = cursor.split('-').map(Number);
      const nextMonth = new Date(Date.UTC(y, m, 1));
      cursor = nextMonth.toISOString().slice(0, 10);
    }
    guard += 1;
  }
  // Ensure endDate bucket itself is always represented
  const lastB = getTrendBucketKeyAndLabel(endDate, granularity);
  if (!buckets.has(lastB.bucketKey)) {
    buckets.set(lastB.bucketKey, lastB.label);
  }
  return Array.from(buckets.entries()).map(([bucketKey, label]) => ({
    bucketKey,
    label,
  }));
}

const FY_MONTH_SEQUENCE = [4, 5, 6, 7, 8, 9, 10, 11, 12, 1, 2, 3];
const MONTH_SHORT_NAMES = [
  '',
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

// ==========================================
// INTERNAL SHARED LIFETIME LEDGER MAP
// ==========================================

interface LifetimeAllocations {
  instManualVerified: Map<string, number>;
  instManualPending: Map<string, number>;
  instGatewayCaptured: Map<string, number>;
  instRefundProcessed: Map<string, number>;
  channelStatuses: PaymentChannelStatusSummaryDTO;
  refundSummary: RefundStatusSummaryDTO;
}

function computeLifetimeAllocations(
  dataset: Phase3DatasetInput,
  dateRange?: AnalyticsDateRange
): LifetimeAllocations {
  const instManualVerified = new Map<string, number>();
  const instManualPending = new Map<string, number>();
  const instGatewayCaptured = new Map<string, number>();
  const instRefundProcessed = new Map<string, number>();

  const channelStatuses: PaymentChannelStatusSummaryDTO = {
    manualVerifiedCount: 0,
    manualVerifiedPaise: 0,
    manualPendingCount: 0,
    manualPendingPaise: 0,
    manualRejectedCount: 0,
    manualRejectedPaise: 0,
    gatewayCapturedCount: 0,
    gatewayCapturedPaise: 0,
    gatewayFailedCount: 0,
    gatewayFailedPaise: 0,
    gatewayAuthorizedCount: 0,
    gatewayAuthorizedPaise: 0,
  };

  const refundSummary: RefundStatusSummaryDTO = {
    processedCount: 0,
    processedPaise: 0,
    pendingCount: 0,
    pendingPaise: 0,
    rejectedOrFailedCount: 0,
    rejectedOrFailedPaise: 0,
    totalRequests: 0,
  };

  const inPeriod = (iso: string | null) =>
    !dateRange ||
    (iso !== null && iso >= dateRange.startDate && iso <= dateRange.endDate);

  for (const mp of dataset.manualPayments) {
    if (mp.verificationStatus === 'VERIFIED') {
      instManualVerified.set(
        mp.paymentInstallmentId,
        (instManualVerified.get(mp.paymentInstallmentId) ?? 0) + mp.amountPaise
      );
      if (inPeriod(mp.paymentDate)) {
        channelStatuses.manualVerifiedCount += 1;
        channelStatuses.manualVerifiedPaise += mp.amountPaise;
      }
    } else if (mp.verificationStatus === 'PENDING_VERIFICATION') {
      instManualPending.set(
        mp.paymentInstallmentId,
        (instManualPending.get(mp.paymentInstallmentId) ?? 0) + mp.amountPaise
      );
      if (mp.scheduleStatus !== 'CANCELLED') {
        channelStatuses.manualPendingCount += 1;
        channelStatuses.manualPendingPaise += mp.amountPaise;
      }
    } else if (mp.verificationStatus === 'REJECTED') {
      if (inPeriod(mp.paymentDate)) {
        channelStatuses.manualRejectedCount += 1;
        channelStatuses.manualRejectedPaise += mp.amountPaise;
      }
    }
  }

  for (const tx of dataset.gatewayTransactions) {
    if (tx.gatewayStatus === 'CAPTURED') {
      instGatewayCaptured.set(
        tx.paymentInstallmentId,
        (instGatewayCaptured.get(tx.paymentInstallmentId) ?? 0) + tx.amountPaise
      );
      if (inPeriod(tx.occurredIsoDate)) {
        channelStatuses.gatewayCapturedCount += 1;
        channelStatuses.gatewayCapturedPaise += tx.amountPaise;
      }
    } else if (tx.gatewayStatus === 'FAILED') {
      if (inPeriod(tx.occurredIsoDate)) {
        channelStatuses.gatewayFailedCount += 1;
        channelStatuses.gatewayFailedPaise += tx.amountPaise;
      }
    } else if (tx.gatewayStatus === 'AUTHORIZED') {
      if (inPeriod(tx.occurredIsoDate)) {
        channelStatuses.gatewayAuthorizedCount += 1;
        channelStatuses.gatewayAuthorizedPaise += tx.amountPaise;
      }
    }
  }

  for (const ref of dataset.refunds) {
    if (ref.status === 'PROCESSED') {
      instRefundProcessed.set(
        ref.paymentInstallmentId,
        (instRefundProcessed.get(ref.paymentInstallmentId) ?? 0) + ref.amountPaise
      );
      if (inPeriod(ref.processedIsoDate ?? ref.requestedIsoDate)) {
        refundSummary.processedCount += 1;
        refundSummary.processedPaise += ref.amountPaise;
        refundSummary.totalRequests += 1;
      }
    } else if (
      ref.status === 'REQUESTED' ||
      ref.status === 'APPROVED' ||
      ref.status === 'PROCESSING'
    ) {
      // Pending refunds represent active financial liability queue
      refundSummary.pendingCount += 1;
      refundSummary.pendingPaise += ref.amountPaise;
      refundSummary.totalRequests += 1;
    } else if (ref.status === 'REJECTED' || ref.status === 'FAILED') {
      if (inPeriod(ref.requestedIsoDate)) {
        refundSummary.rejectedOrFailedCount += 1;
        refundSummary.rejectedOrFailedPaise += ref.amountPaise;
        refundSummary.totalRequests += 1;
      }
    }
  }

  return {
    instManualVerified,
    instManualPending,
    instGatewayCaptured,
    instRefundProcessed,
    channelStatuses,
    refundSummary,
  };
}

// ==========================================
// PHASE 3: REVENUE ANALYTICS COMPUTATION
// ==========================================

export function computeRevenueAnalytics(params: {
  dataset: Phase3DatasetInput;
  dateRange: AnalyticsDateRange;
  granularity: RevenueTrendGranularity;
  todayIso: string;
  currency: string;
  hasFinancePortalAccess: boolean;
  canExportReports: boolean;
}): RevenueAnalyticsDTO {
  const {
    dataset,
    dateRange,
    granularity,
    todayIso,
    currency,
    hasFinancePortalAccess,
    canExportReports,
  } = params;
  const { startDate, endDate, comparePreviousPeriod, previousStartDate, previousEndDate } =
    dateRange;

  const alloc = computeLifetimeAllocations(dataset, dateRange);

  // Period-scoped booked schedules & active totals
  let bookedInPeriodPaise = 0;
  let bookedCountInPeriod = 0;
  let prevBookedInPeriodPaise =
    comparePreviousPeriod && previousStartDate && previousEndDate ? 0 : null;
  let prevBookedCountInPeriod =
    comparePreviousPeriod && previousStartDate && previousEndDate ? 0 : null;
  let lifetimeActiveScheduledTotalPaise = 0;

  // Trend buckets
  const bucketDefs = enumerateTrendBuckets(startDate, endDate, granularity);
  const bucketMap = new Map<string, RevenueBucketPointDTO>();
  for (const b of bucketDefs) {
    bucketMap.set(b.bucketKey, {
      bucketKey: b.bucketKey,
      label: b.label,
      bookedPaise: 0,
      collectedGrossPaise: 0,
      refundsProcessedPaise: 0,
      collectedNetPaise: 0,
      manualVerifiedPaise: 0,
      gatewayCapturedPaise: 0,
    });
  }

  // Fiscal Year Comparison (Current FY vs Previous FY relative to endDate)
  const currentFyInfo = getFiscalYearInfo(endDate);
  const currentFyStartYear = currentFyInfo.fyStartYear;
  const prevFyStartYear = currentFyStartYear - 1;
  const currentFyLabel = currentFyInfo.fyLabel;
  const prevNextTwo = String((prevFyStartYear + 1) % 100).padStart(2, '0');
  const previousFyLabel = `FY ${prevFyStartYear}-${prevNextTwo}`;

  const fyPointsMap = new Map<number, FinancialYearComparisonPointDTO>();
  for (const m of FY_MONTH_SEQUENCE) {
    fyPointsMap.set(m, {
      monthIndex: m,
      monthShortLabel: MONTH_SHORT_NAMES[m],
      currentFyBookedPaise: 0,
      currentFyNetCollectedPaise: 0,
      previousFyBookedPaise: 0,
      previousFyNetCollectedPaise: 0,
    });
  }
  const fyTotalMap = new Map<string, FiscalYearTotalRowDTO>();
  const ensureFyRow = (fyLabel: string) => {
    const existing = fyTotalMap.get(fyLabel) ?? {
      fyLabel,
      bookedPaise: 0,
      collectedNetPaise: 0,
      refundsProcessedPaise: 0,
    };
    fyTotalMap.set(fyLabel, existing);
    return existing;
  };

  // Breakdowns
  const clientAgg = new Map<
    string,
    {
      clientId: string;
      clientName: string;
      clientCode: string;
      scheduleCount: number;
      bookedInPeriodPaise: number;
      lifetimeBookedPaise: number;
      collectedNetInPeriodPaise: number;
      lifetimeNetPaidPaise: number;
      outstandingPaise: number;
      overduePaise: number;
    }
  >();
  const projectAgg = new Map<
    string,
    {
      projectId: string;
      projectCode: string;
      projectName: string;
      projectStatus: string;
      bookedInPeriodPaise: number;
      lifetimeBookedPaise: number;
      collectedNetInPeriodPaise: number;
      lifetimeNetPaidPaise: number;
      outstandingPaise: number;
      overduePaise: number;
    }
  >();
  const serviceAgg = new Map<string, { count: number; bookedPaise: number }>();

  const scheduleMetaById = new Map<string, Phase3ScheduleRow>();

  for (const sch of dataset.schedules) {
    scheduleMetaById.set(sch.id, sch);
    if (sch.status === 'DRAFT' || sch.status === 'CANCELLED') continue;

    lifetimeActiveScheduledTotalPaise += sch.totalAmountPaise;

    const cRow = clientAgg.get(sch.clientId) ?? {
      clientId: sch.clientId,
      clientName: sch.clientName,
      clientCode: sch.clientCode,
      scheduleCount: 0,
      bookedInPeriodPaise: 0,
      lifetimeBookedPaise: 0,
      collectedNetInPeriodPaise: 0,
      lifetimeNetPaidPaise: 0,
      outstandingPaise: 0,
      overduePaise: 0,
    };
    cRow.lifetimeBookedPaise += sch.totalAmountPaise;

    const pRow =
      sch.projectId && sch.projectName
        ? projectAgg.get(sch.projectId) ?? {
            projectId: sch.projectId,
            projectCode: sch.projectCode || '',
            projectName: sch.projectName,
            projectStatus: sch.projectStatus || 'Active',
            bookedInPeriodPaise: 0,
            lifetimeBookedPaise: 0,
            collectedNetInPeriodPaise: 0,
            lifetimeNetPaidPaise: 0,
            outstandingPaise: 0,
            overduePaise: 0,
          }
        : null;
    if (pRow) pRow.lifetimeBookedPaise += sch.totalAmountPaise;

    // FY attribution
    const fy = getFiscalYearInfo(sch.bookedIsoDate);
    ensureFyRow(fy.fyLabel).bookedPaise += sch.totalAmountPaise;
    if (fy.fyStartYear === currentFyStartYear) {
      fyPointsMap.get(fy.monthNumber)!.currentFyBookedPaise +=
        sch.totalAmountPaise;
    } else if (fy.fyStartYear === prevFyStartYear) {
      fyPointsMap.get(fy.monthNumber)!.previousFyBookedPaise +=
        sch.totalAmountPaise;
    }

    if (sch.bookedIsoDate >= startDate && sch.bookedIsoDate <= endDate) {
      bookedInPeriodPaise += sch.totalAmountPaise;
      bookedCountInPeriod += 1;
      cRow.scheduleCount += 1;
      cRow.bookedInPeriodPaise += sch.totalAmountPaise;
      if (pRow) pRow.bookedInPeriodPaise += sch.totalAmountPaise;

      const svcKey = sch.serviceName.trim() || 'Unspecified Service';
      const svc = serviceAgg.get(svcKey) ?? { count: 0, bookedPaise: 0 };
      svc.count += 1;
      svc.bookedPaise += sch.totalAmountPaise;
      serviceAgg.set(svcKey, svc);

      const bk = getTrendBucketKeyAndLabel(sch.bookedIsoDate, granularity).bucketKey;
      const point = bucketMap.get(bk);
      if (point) point.bookedPaise += sch.totalAmountPaise;
    }

    if (
      prevBookedInPeriodPaise !== null &&
      prevBookedCountInPeriod !== null &&
      previousStartDate &&
      previousEndDate &&
      sch.bookedIsoDate >= previousStartDate &&
      sch.bookedIsoDate <= previousEndDate
    ) {
      prevBookedInPeriodPaise += sch.totalAmountPaise;
      prevBookedCountInPeriod += 1;
    }

    clientAgg.set(sch.clientId, cRow);
    if (pRow && sch.projectId) {
      projectAgg.set(sch.projectId, pRow);
    }
  }

  // Realized Cash Flows (Manual Verified + Gateway Captured - Processed Refunds)
  let grossInPeriodPaise = 0;
  let refundsInPeriodPaise = 0;
  let prevNetCollectedPaise =
    comparePreviousPeriod && previousStartDate && previousEndDate ? 0 : null;

  const methodAgg = new Map<
    string,
    { source: 'MANUAL' | 'RAZORPAY'; method: string; count: number; amountPaise: number }
  >();

  const applyReceipt = (params2: {
    source: 'MANUAL' | 'RAZORPAY';
    method: string;
    clientId: string;
    projectId: string | null;
    amountPaise: number;
    isoDate: string;
  }) => {
    const fy = getFiscalYearInfo(params2.isoDate);
    ensureFyRow(fy.fyLabel).collectedNetPaise += params2.amountPaise;
    if (fy.fyStartYear === currentFyStartYear) {
      fyPointsMap.get(fy.monthNumber)!.currentFyNetCollectedPaise +=
        params2.amountPaise;
    } else if (fy.fyStartYear === prevFyStartYear) {
      fyPointsMap.get(fy.monthNumber)!.previousFyNetCollectedPaise +=
        params2.amountPaise;
    }

    if (params2.isoDate >= startDate && params2.isoDate <= endDate) {
      grossInPeriodPaise += params2.amountPaise;
      const bk = getTrendBucketKeyAndLabel(params2.isoDate, granularity).bucketKey;
      const point = bucketMap.get(bk);
      if (point) {
        point.collectedGrossPaise += params2.amountPaise;
        point.collectedNetPaise += params2.amountPaise;
        if (params2.source === 'MANUAL') point.manualVerifiedPaise += params2.amountPaise;
        else point.gatewayCapturedPaise += params2.amountPaise;
      }

      const cRow = clientAgg.get(params2.clientId);
      if (cRow) cRow.collectedNetInPeriodPaise += params2.amountPaise;
      if (params2.projectId) {
        const pRow = projectAgg.get(params2.projectId);
        if (pRow) pRow.collectedNetInPeriodPaise += params2.amountPaise;
      }

      const mKey = `${params2.source}:${params2.method || 'OTHER'}`;
      const mRow = methodAgg.get(mKey) ?? {
        source: params2.source,
        method: params2.method || 'OTHER',
        count: 0,
        amountPaise: 0,
      };
      mRow.count += 1;
      mRow.amountPaise += params2.amountPaise;
      methodAgg.set(mKey, mRow);
    }

    if (
      prevNetCollectedPaise !== null &&
      previousStartDate &&
      previousEndDate &&
      params2.isoDate >= previousStartDate &&
      params2.isoDate <= previousEndDate
    ) {
      prevNetCollectedPaise += params2.amountPaise;
    }
  };

  for (const mp of dataset.manualPayments) {
    if (mp.verificationStatus !== 'VERIFIED') continue;
    applyReceipt({
      source: 'MANUAL',
      method: mp.paymentMethod,
      clientId: mp.clientId,
      projectId: mp.projectId,
      amountPaise: mp.amountPaise,
      isoDate: mp.paymentDate,
    });
  }

  for (const tx of dataset.gatewayTransactions) {
    if (tx.gatewayStatus !== 'CAPTURED') continue;
    applyReceipt({
      source: 'RAZORPAY',
      method: tx.paymentMethod,
      clientId: tx.clientId,
      projectId: tx.projectId,
      amountPaise: tx.amountPaise,
      isoDate: tx.occurredIsoDate,
    });
  }

  for (const ref of dataset.refunds) {
    if (ref.status !== 'PROCESSED') continue;
    const refDate = ref.processedIsoDate ?? ref.requestedIsoDate;
    const fy = getFiscalYearInfo(refDate);
    const fyRow = ensureFyRow(fy.fyLabel);
    fyRow.refundsProcessedPaise += ref.amountPaise;
    fyRow.collectedNetPaise = Math.max(0, fyRow.collectedNetPaise - ref.amountPaise);

    if (fy.fyStartYear === currentFyStartYear) {
      const p = fyPointsMap.get(fy.monthNumber)!;
      p.currentFyNetCollectedPaise = Math.max(
        0,
        p.currentFyNetCollectedPaise - ref.amountPaise
      );
    } else if (fy.fyStartYear === prevFyStartYear) {
      const p = fyPointsMap.get(fy.monthNumber)!;
      p.previousFyNetCollectedPaise = Math.max(
        0,
        p.previousFyNetCollectedPaise - ref.amountPaise
      );
    }

    if (refDate >= startDate && refDate <= endDate) {
      refundsInPeriodPaise += ref.amountPaise;
      const bk = getTrendBucketKeyAndLabel(refDate, granularity).bucketKey;
      const point = bucketMap.get(bk);
      if (point) {
        point.refundsProcessedPaise += ref.amountPaise;
        point.collectedNetPaise = Math.max(
          0,
          point.collectedNetPaise - ref.amountPaise
        );
      }

      const cRow = clientAgg.get(ref.clientId);
      if (cRow) {
        cRow.collectedNetInPeriodPaise = Math.max(
          0,
          cRow.collectedNetInPeriodPaise - ref.amountPaise
        );
      }
      if (ref.projectId) {
        const pRow = projectAgg.get(ref.projectId);
        if (pRow) {
          pRow.collectedNetInPeriodPaise = Math.max(
            0,
            pRow.collectedNetInPeriodPaise - ref.amountPaise
          );
        }
      }
    }

    if (
      prevNetCollectedPaise !== null &&
      previousStartDate &&
      previousEndDate &&
      refDate >= previousStartDate &&
      refDate <= previousEndDate
    ) {
      prevNetCollectedPaise -= ref.amountPaise;
    }
  }

  const netCollectedInPeriodPaise = Math.max(
    0,
    grossInPeriodPaise - refundsInPeriodPaise
  );
  if (prevNetCollectedPaise !== null) {
    prevNetCollectedPaise = Math.max(0, prevNetCollectedPaise);
  }

  // Installment Outstanding, Overdue, Lifetime Realization & Forecast
  let totalOutstandingPaise = 0;
  let totalOverduePaise = 0;
  let lifetimeActiveNetPaidPaise = 0;
  let next30DaysScheduledPaise = 0;
  let next60DaysScheduledPaise = 0;
  let next90DaysScheduledPaise = 0;
  let totalUpcomingScheduledPaise = 0;

  for (const inst of dataset.installments) {
    if (
      inst.scheduleStatus === 'DRAFT' ||
      inst.scheduleStatus === 'CANCELLED' ||
      inst.status === 'CANCELLED'
    ) {
      continue;
    }

    const lifetimeNetPaid = Math.max(
      0,
      (alloc.instManualVerified.get(inst.id) ?? 0) +
        (alloc.instGatewayCaptured.get(inst.id) ?? 0) -
        (alloc.instRefundProcessed.get(inst.id) ?? 0)
    );
    const realizedCapped = Math.min(inst.amountPaise, lifetimeNetPaid);
    lifetimeActiveNetPaidPaise += realizedCapped;

    const calc = deriveInstallmentCalculation({
      scheduledPaise: inst.amountPaise,
      verifiedPaidPaise: lifetimeNetPaid,
      pendingPaise: alloc.instManualPending.get(inst.id) ?? 0,
      scheduleStatus: inst.scheduleStatus as 'ACTIVE' | 'PARTIALLY_PAID' | 'COMPLETED',
      dueDate: inst.dueDate,
      todayDate: todayIso,
    });

    totalOutstandingPaise += calc.remainingPaise;
    totalOverduePaise += calc.overduePaise;

    const cRow = clientAgg.get(inst.clientId);
    if (cRow) {
      cRow.lifetimeNetPaidPaise += realizedCapped;
      cRow.outstandingPaise += calc.remainingPaise;
      cRow.overduePaise += calc.overduePaise;
    }
    if (inst.projectId) {
      const pRow = projectAgg.get(inst.projectId);
      if (pRow) {
        pRow.lifetimeNetPaidPaise += realizedCapped;
        pRow.outstandingPaise += calc.remainingPaise;
        pRow.overduePaise += calc.overduePaise;
      }
    }

    // Forecast: strictly scheduled upcoming unpaid installments (> todayIso)
    if (calc.remainingPaise > 0 && inst.dueDate > todayIso) {
      totalUpcomingScheduledPaise += calc.remainingPaise;
      const daysAhead = diffCalendarDays(inst.dueDate, todayIso);
      if (daysAhead <= 30) next30DaysScheduledPaise += calc.remainingPaise;
      if (daysAhead <= 60) next60DaysScheduledPaise += calc.remainingPaise;
      if (daysAhead <= 90) next90DaysScheduledPaise += calc.remainingPaise;
    }
  }

  const collectionRatePercent =
    lifetimeActiveScheduledTotalPaise > 0
      ? Math.min(
          100,
          Math.round(
            (lifetimeActiveNetPaidPaise / lifetimeActiveScheduledTotalPaise) *
              1000
          ) / 10
        )
      : null;

  const avgDealValuePaise =
    bookedCountInPeriod > 0
      ? Math.round(bookedInPeriodPaise / bookedCountInPeriod)
      : null;
  const prevAvgDealValuePaise =
    prevBookedInPeriodPaise !== null &&
    prevBookedCountInPeriod !== null &&
    prevBookedCountInPeriod > 0
      ? Math.round(prevBookedInPeriodPaise / prevBookedCountInPeriod)
      : null;

  const growthComparison = computeComparison(
    netCollectedInPeriodPaise,
    prevNetCollectedPaise,
    true
  );

  // Build 9 Revenue KPI Cards
  const kpis: Phase3KpiCardDTO[] = [
    {
      id: 'revenue_booked',
      label: 'Total Revenue Booked',
      value: bookedInPeriodPaise,
      unit: 'CURRENCY',
      formattedValue: formatInrCurrencyPaise(bookedInPeriodPaise, currency),
      comparison: computeComparison(
        bookedInPeriodPaise,
        prevBookedInPeriodPaise,
        true
      ),
      previousFormattedValue:
        prevBookedInPeriodPaise !== null
          ? formatInrCurrencyPaise(prevBookedInPeriodPaise, currency)
          : null,
      description: 'Active non-draft, non-cancelled schedules booked in period.',
      status: 'AVAILABLE',
    },
    {
      id: 'gross_revenue_collected',
      label: 'Gross Revenue Collected',
      value: grossInPeriodPaise,
      unit: 'CURRENCY',
      formattedValue: formatInrCurrencyPaise(grossInPeriodPaise, currency),
      comparison: null,
      previousFormattedValue: null,
      description:
        'Verified manual receipts + captured Razorpay payments before refunds.',
      status: 'AVAILABLE',
    },
    {
      id: 'net_revenue_collected',
      label: 'Net Revenue Collected',
      value: netCollectedInPeriodPaise,
      unit: 'CURRENCY',
      formattedValue: formatInrCurrencyPaise(netCollectedInPeriodPaise, currency),
      comparison: growthComparison,
      previousFormattedValue:
        prevNetCollectedPaise !== null
          ? formatInrCurrencyPaise(prevNetCollectedPaise, currency)
          : null,
      description: 'Gross collected receipts less processed refunds in period.',
      status: 'AVAILABLE',
    },
    {
      id: 'outstanding_revenue',
      label: 'Outstanding Revenue',
      value: totalOutstandingPaise,
      unit: 'CURRENCY',
      formattedValue: formatInrCurrencyPaise(totalOutstandingPaise, currency),
      comparison: null,
      previousFormattedValue: null,
      description: 'Remaining unpaid installment balance across active schedules.',
      status: 'AVAILABLE',
      statusNote: 'Point-in-time balance',
    },
    {
      id: 'overdue_revenue',
      label: 'Overdue Revenue',
      value: totalOverduePaise,
      unit: 'CURRENCY',
      formattedValue: formatInrCurrencyPaise(totalOverduePaise, currency),
      comparison: null,
      previousFormattedValue: null,
      description: 'Unpaid installment balance with dueDate earlier than today.',
      status: 'AVAILABLE',
      statusNote: 'Actionable arrears',
    },
    {
      id: 'refunded_amount',
      label: 'Refunded Amount',
      value: refundsInPeriodPaise,
      unit: 'CURRENCY',
      formattedValue: formatInrCurrencyPaise(refundsInPeriodPaise, currency),
      comparison: null,
      previousFormattedValue: null,
      description:
        'Processed refunds deducted from gross revenue during the selected period.',
      status: 'AVAILABLE',
      statusNote: `${alloc.refundSummary.pendingCount} pending queue`,
    },
    {
      id: 'collection_rate',
      label: 'Collection Rate',
      value: collectionRatePercent,
      unit: 'PERCENT',
      formattedValue:
        collectionRatePercent !== null
          ? formatPercentValue(collectionRatePercent)
          : 'Unavailable',
      comparison: null,
      previousFormattedValue: null,
      description: 'Cumulative net realized cash ÷ total active booked value.',
      status: collectionRatePercent !== null ? 'AVAILABLE' : 'UNAVAILABLE',
      statusNote:
        collectionRatePercent === null ? 'No active booked schedules' : undefined,
    },
    {
      id: 'average_deal_value',
      label: 'Average Deal Value',
      value: avgDealValuePaise,
      unit: 'CURRENCY',
      formattedValue:
        avgDealValuePaise !== null
          ? formatInrCurrencyPaise(avgDealValuePaise, currency)
          : 'Unavailable',
      comparison:
        avgDealValuePaise !== null
          ? computeComparison(avgDealValuePaise, prevAvgDealValuePaise, true)
          : null,
      previousFormattedValue:
        prevAvgDealValuePaise !== null
          ? formatInrCurrencyPaise(prevAvgDealValuePaise, currency)
          : null,
      description:
        'Total booked schedule value divided by count of schedules in period.',
      status: avgDealValuePaise !== null ? 'AVAILABLE' : 'UNAVAILABLE',
      statusNote:
        bookedCountInPeriod > 0
          ? `${bookedCountInPeriod} schedule${bookedCountInPeriod === 1 ? '' : 's'}`
          : 'No schedules booked in period',
    },
    {
      id: 'revenue_growth',
      label: 'Revenue Growth',
      value: growthComparison?.deltaPercent ?? null,
      unit: 'PERCENT',
      formattedValue:
        growthComparison?.deltaPercent !== null &&
        growthComparison?.deltaPercent !== undefined
          ? `${growthComparison.deltaPercent > 0 ? '+' : ''}${growthComparison.deltaPercent.toFixed(1)}%`
          : 'Unavailable',
      comparison: growthComparison,
      previousFormattedValue:
        prevNetCollectedPaise !== null
          ? formatInrCurrencyPaise(prevNetCollectedPaise, currency)
          : null,
      description:
        'Net Revenue Collected percentage growth compared to previous period.',
      status:
        growthComparison?.deltaPercent !== null &&
        growthComparison?.deltaPercent !== undefined
          ? 'AVAILABLE'
          : 'UNAVAILABLE',
      statusNote:
        !comparePreviousPeriod
          ? 'Comparison disabled'
          : prevNetCollectedPaise === 0
            ? 'Zero prior-period baseline'
            : undefined,
    },
  ];

  // Breakdown DTOs
  const byClient: ClientRevenueRowDTO[] = Array.from(clientAgg.values())
    .map((c) => ({
      clientId: c.clientId,
      clientName: c.clientName,
      clientCode: c.clientCode,
      scheduleCount: c.scheduleCount,
      bookedPaise: c.bookedInPeriodPaise,
      collectedNetPaise: c.collectedNetInPeriodPaise,
      outstandingPaise: c.outstandingPaise,
      overduePaise: c.overduePaise,
      collectionRatePercent:
        c.lifetimeBookedPaise > 0
          ? Math.min(
              100,
              Math.round((c.lifetimeNetPaidPaise / c.lifetimeBookedPaise) * 1000) /
                10
            )
          : null,
      drilldownHref: hasFinancePortalAccess
        ? `/finance/schedules?clientId=${encodeURIComponent(c.clientId)}`
        : null,
    }))
    .sort((a, b) => b.collectedNetPaise - a.collectedNetPaise || b.bookedPaise - a.bookedPaise);

  const byProject: ProjectRevenueRowDTO[] = Array.from(projectAgg.values())
    .map((p) => ({
      projectId: p.projectId,
      projectCode: p.projectCode,
      projectName: p.projectName,
      projectStatus: p.projectStatus,
      bookedPaise: p.bookedInPeriodPaise,
      collectedNetPaise: p.collectedNetInPeriodPaise,
      outstandingPaise: p.outstandingPaise,
      overduePaise: p.overduePaise,
      collectionRatePercent:
        p.lifetimeBookedPaise > 0
          ? Math.min(
              100,
              Math.round((p.lifetimeNetPaidPaise / p.lifetimeBookedPaise) * 1000) /
                10
            )
          : null,
      drilldownHref: hasFinancePortalAccess
        ? `/finance/schedules?projectId=${encodeURIComponent(p.projectId)}`
        : null,
    }))
    .sort((a, b) => b.bookedPaise - a.bookedPaise || b.collectedNetPaise - a.collectedNetPaise);

  const byServiceCategory: ServiceCategoryBreakdownDTO[] = Array.from(
    serviceAgg.entries()
  )
    .map(([serviceName, s]) => ({
      serviceName,
      scheduleCount: s.count,
      bookedPaise: s.bookedPaise,
      percentOfBooked:
        bookedInPeriodPaise > 0
          ? Math.round((s.bookedPaise / bookedInPeriodPaise) * 1000) / 10
          : 0,
    }))
    .sort((a, b) => b.bookedPaise - a.bookedPaise);

  const totalMethodPaise = Array.from(methodAgg.values()).reduce(
    (sum, item) => sum + item.amountPaise,
    0
  );
  const byPaymentMethod: PaymentMethodBreakdownDTO[] = Array.from(
    methodAgg.values()
  )
    .map((m) => ({
      source: m.source,
      method: m.method,
      label: `${m.source === 'MANUAL' ? 'Manual' : 'Razorpay'} • ${m.method}`,
      count: m.count,
      amountPaise: m.amountPaise,
      percent:
        totalMethodPaise > 0
          ? Math.round((m.amountPaise / totalMethodPaise) * 1000) / 10
          : 0,
    }))
    .sort((a, b) => b.amountPaise - a.amountPaise);

  const fyPoints = FY_MONTH_SEQUENCE.map((m) => fyPointsMap.get(m)!);
  const currentFyTotals = fyPoints.reduce(
    (acc, pt) => ({
      bookedPaise: acc.bookedPaise + pt.currentFyBookedPaise,
      netCollectedPaise: acc.netCollectedPaise + pt.currentFyNetCollectedPaise,
    }),
    { bookedPaise: 0, netCollectedPaise: 0 }
  );
  const previousFyTotals = fyPoints.reduce(
    (acc, pt) => ({
      bookedPaise: acc.bookedPaise + pt.previousFyBookedPaise,
      netCollectedPaise: acc.netCollectedPaise + pt.previousFyNetCollectedPaise,
    }),
    { bookedPaise: 0, netCollectedPaise: 0 }
  );

  // Forecast: strictly contractual scheduled upcoming installments (never blended with realized)
  const hasForecastPipeline = totalUpcomingScheduledPaise > 0;
  const forecast: RevenueForecastHorizonDTO = {
    available: hasForecastPipeline,
    ...(hasForecastPipeline
      ? {}
      : {
          reasonIfUnavailable:
            'No upcoming scheduled installment dues exist beyond today.',
        }),
    methodologyNote:
      'Derived strictly from remaining unpaid balances on active non-cancelled PaymentInstallments with future due dates. Contracted receivables only — excludes speculative sales pipeline and is never mixed into realized revenue.',
    next30DaysScheduledPaise,
    next60DaysScheduledPaise,
    next90DaysScheduledPaise,
    totalUpcomingScheduledPaise,
  };

  return {
    dateRange,
    granularity,
    currency,
    generatedAt: new Date().toISOString(),
    hasFinancePortalAccess,
    canExportReports,
    kpis,
    trendPoints: Array.from(bucketMap.values()),
    fyComparison: {
      currentFyLabel,
      previousFyLabel,
      points: fyPoints,
      currentFyTotals,
      previousFyTotals,
    },
    byClient,
    byProject,
    byServiceCategory,
    byPaymentMethod,
    channelStatuses: alloc.channelStatuses,
    refundSummary: alloc.refundSummary,
    byFiscalYear: Array.from(fyTotalMap.values()).sort((a, b) =>
      b.fyLabel.localeCompare(a.fyLabel)
    ),
    forecast,
  };
}

// ==========================================
// PHASE 3: COLLECTIONS & AGEING COMPUTATION
// ==========================================

export function computeCollectionsAnalytics(params: {
  dataset: Phase3DatasetInput;
  dateRange: AnalyticsDateRange;
  todayIso: string;
  currency: string;
  hasFinancePortalAccess: boolean;
  canExportReports: boolean;
}): CollectionsAnalyticsDTO {
  const {
    dataset,
    dateRange,
    todayIso,
    currency,
    hasFinancePortalAccess,
    canExportReports,
  } = params;

  const alloc = computeLifetimeAllocations(dataset, dateRange);

  const currentMonthStart = `${todayIso.slice(0, 7)}-01`;
  let collectedThisMonthGross = 0;
  let refundsThisMonth = 0;

  // Monthly collection trend inside selected dateRange
  const monthlyDefs = enumerateTrendBuckets(
    dateRange.startDate,
    dateRange.endDate,
    'MONTHLY'
  );
  const monthlyMap = new Map<string, RevenueBucketPointDTO>();
  for (const b of monthlyDefs) {
    monthlyMap.set(b.bucketKey, {
      bucketKey: b.bucketKey,
      label: b.label,
      bookedPaise: 0,
      collectedGrossPaise: 0,
      refundsProcessedPaise: 0,
      collectedNetPaise: 0,
      manualVerifiedPaise: 0,
      gatewayCapturedPaise: 0,
    });
  }

  for (const mp of dataset.manualPayments) {
    if (mp.verificationStatus !== 'VERIFIED') continue;
    if (mp.paymentDate >= currentMonthStart && mp.paymentDate <= todayIso) {
      collectedThisMonthGross += mp.amountPaise;
    }
    if (
      mp.paymentDate >= dateRange.startDate &&
      mp.paymentDate <= dateRange.endDate
    ) {
      const point = monthlyMap.get(mp.paymentDate.slice(0, 7));
      if (point) {
        point.manualVerifiedPaise += mp.amountPaise;
        point.collectedGrossPaise += mp.amountPaise;
        point.collectedNetPaise += mp.amountPaise;
      }
    }
  }

  for (const tx of dataset.gatewayTransactions) {
    if (tx.gatewayStatus !== 'CAPTURED') continue;
    if (
      tx.occurredIsoDate >= currentMonthStart &&
      tx.occurredIsoDate <= todayIso
    ) {
      collectedThisMonthGross += tx.amountPaise;
    }
    if (
      tx.occurredIsoDate >= dateRange.startDate &&
      tx.occurredIsoDate <= dateRange.endDate
    ) {
      const point = monthlyMap.get(tx.occurredIsoDate.slice(0, 7));
      if (point) {
        point.gatewayCapturedPaise += tx.amountPaise;
        point.collectedGrossPaise += tx.amountPaise;
        point.collectedNetPaise += tx.amountPaise;
      }
    }
  }

  for (const ref of dataset.refunds) {
    if (ref.status !== 'PROCESSED') continue;
    const refDate = ref.processedIsoDate ?? ref.requestedIsoDate;
    if (refDate >= currentMonthStart && refDate <= todayIso) {
      refundsThisMonth += ref.amountPaise;
    }
    if (refDate >= dateRange.startDate && refDate <= dateRange.endDate) {
      const point = monthlyMap.get(refDate.slice(0, 7));
      if (point) {
        point.refundsProcessedPaise += ref.amountPaise;
        point.collectedNetPaise = Math.max(
          0,
          point.collectedNetPaise - ref.amountPaise
        );
      }
    }
  }

  const collectedThisMonthNet = Math.max(
    0,
    collectedThisMonthGross - refundsThisMonth
  );

  // Schedule, Client & Project Rollups + Ageing
  const clientRollup = new Map<
    string,
    {
      clientId: string;
      clientName: string;
      clientCode: string;
      projects: Set<string>;
      totalScheduledPaise: number;
      collectedNetPaise: number;
      outstandingPaise: number;
      overduePaise: number;
      nextDueDate: string | null;
    }
  >();
  const projectRollup = new Map<
    string,
    {
      projectId: string;
      projectCode: string;
      projectName: string;
      projectStatus: string;
      bookedPaise: number;
      collectedNetPaise: number;
      outstandingPaise: number;
      overduePaise: number;
    }
  >();

  let totalActiveScheduledPaise = 0;
  for (const sch of dataset.schedules) {
    if (sch.status === 'DRAFT' || sch.status === 'CANCELLED') continue;
    totalActiveScheduledPaise += sch.totalAmountPaise;
    if (
      sch.bookedIsoDate >= dateRange.startDate &&
      sch.bookedIsoDate <= dateRange.endDate
    ) {
      const mpPoint = monthlyMap.get(sch.bookedIsoDate.slice(0, 7));
      if (mpPoint) mpPoint.bookedPaise += sch.totalAmountPaise;
    }

    const cEntry = clientRollup.get(sch.clientId) ?? {
      clientId: sch.clientId,
      clientName: sch.clientName,
      clientCode: sch.clientCode,
      projects: new Set<string>(),
      totalScheduledPaise: 0,
      collectedNetPaise: 0,
      outstandingPaise: 0,
      overduePaise: 0,
      nextDueDate: null,
    };
    cEntry.totalScheduledPaise += sch.totalAmountPaise;
    if (sch.projectName) cEntry.projects.add(sch.projectName);
    clientRollup.set(sch.clientId, cEntry);

    if (sch.projectId && sch.projectName) {
      const pEntry = projectRollup.get(sch.projectId) ?? {
        projectId: sch.projectId,
        projectCode: sch.projectCode || '',
        projectName: sch.projectName,
        projectStatus: sch.projectStatus || 'Active',
        bookedPaise: 0,
        collectedNetPaise: 0,
        outstandingPaise: 0,
        overduePaise: 0,
      };
      pEntry.bookedPaise += sch.totalAmountPaise;
      projectRollup.set(sch.projectId, pEntry);
    }
  }

  let totalOutstandingPaise = 0;
  let totalOverduePaise = 0;
  let due7DaysPaise = 0;
  let due7DaysCount = 0;
  let due30DaysPaise = 0;
  let due30DaysCount = 0;
  let totalRealizedNetPaise = 0;

  const ageingMap: Record<
    PaymentAgeingBucketDTO['bucket'],
    { count: number; amountPaise: number }
  > = {
    NOT_YET_DUE: { count: 0, amountPaise: 0 },
    DAYS_1_30: { count: 0, amountPaise: 0 },
    DAYS_31_60: { count: 0, amountPaise: 0 },
    DAYS_61_90: { count: 0, amountPaise: 0 },
    DAYS_90_PLUS: { count: 0, amountPaise: 0 },
  };

  const overdueInstallments: InstallmentDueRowDTO[] = [];
  const upcomingInstallments: InstallmentDueRowDTO[] = [];

  for (const inst of dataset.installments) {
    if (
      inst.scheduleStatus === 'DRAFT' ||
      inst.scheduleStatus === 'CANCELLED' ||
      inst.status === 'CANCELLED'
    ) {
      continue;
    }

    const lifetimeNetPaid = Math.max(
      0,
      (alloc.instManualVerified.get(inst.id) ?? 0) +
        (alloc.instGatewayCaptured.get(inst.id) ?? 0) -
        (alloc.instRefundProcessed.get(inst.id) ?? 0)
    );
    const realizedCapped = Math.min(inst.amountPaise, lifetimeNetPaid);
    totalRealizedNetPaise += realizedCapped;

    const calc = deriveInstallmentCalculation({
      scheduledPaise: inst.amountPaise,
      verifiedPaidPaise: lifetimeNetPaid,
      pendingPaise: alloc.instManualPending.get(inst.id) ?? 0,
      scheduleStatus: inst.scheduleStatus as 'ACTIVE' | 'PARTIALLY_PAID' | 'COMPLETED',
      dueDate: inst.dueDate,
      todayDate: todayIso,
    });

    const cEntry = clientRollup.get(inst.clientId);
    if (cEntry) {
      cEntry.collectedNetPaise += realizedCapped;
      cEntry.outstandingPaise += calc.remainingPaise;
      cEntry.overduePaise += calc.overduePaise;
      if (
        calc.remainingPaise > 0 &&
        inst.dueDate >= todayIso &&
        (!cEntry.nextDueDate || inst.dueDate < cEntry.nextDueDate)
      ) {
        cEntry.nextDueDate = inst.dueDate;
      }
    }

    if (inst.projectId) {
      const pEntry = projectRollup.get(inst.projectId);
      if (pEntry) {
        pEntry.collectedNetPaise += realizedCapped;
        pEntry.outstandingPaise += calc.remainingPaise;
        pEntry.overduePaise += calc.overduePaise;
      }
    }

    if (calc.remainingPaise <= 0) continue;

    totalOutstandingPaise += calc.remainingPaise;
    const daysOverdue = diffCalendarDays(todayIso, inst.dueDate);

    if (daysOverdue <= 0) {
      ageingMap.NOT_YET_DUE.count += 1;
      ageingMap.NOT_YET_DUE.amountPaise += calc.remainingPaise;

      const daysUntilDue = -daysOverdue;
      if (daysUntilDue <= 7) {
        due7DaysCount += 1;
        due7DaysPaise += calc.remainingPaise;
      }
      if (daysUntilDue <= 30) {
        due30DaysCount += 1;
        due30DaysPaise += calc.remainingPaise;
        upcomingInstallments.push({
          installmentId: inst.id,
          installmentReference: inst.installmentReference,
          scheduleReference: inst.scheduleReference,
          clientId: inst.clientId,
          clientName: inst.clientName,
          clientCode: inst.clientCode,
          projectName: inst.projectName,
          dueDate: inst.dueDate,
          daysOverdue,
          scheduledPaise: inst.amountPaise,
          netPaidPaise: realizedCapped,
          remainingPaise: calc.remainingPaise,
          effectiveStatus: calc.effectiveStatus,
          activeDispute: inst.activeDispute,
          drilldownHref: hasFinancePortalAccess ? '/finance/installments' : null,
        });
      }
    } else {
      totalOverduePaise += calc.remainingPaise;
      if (daysOverdue <= 30) {
        ageingMap.DAYS_1_30.count += 1;
        ageingMap.DAYS_1_30.amountPaise += calc.remainingPaise;
      } else if (daysOverdue <= 60) {
        ageingMap.DAYS_31_60.count += 1;
        ageingMap.DAYS_31_60.amountPaise += calc.remainingPaise;
      } else if (daysOverdue <= 90) {
        ageingMap.DAYS_61_90.count += 1;
        ageingMap.DAYS_61_90.amountPaise += calc.remainingPaise;
      } else {
        ageingMap.DAYS_90_PLUS.count += 1;
        ageingMap.DAYS_90_PLUS.amountPaise += calc.remainingPaise;
      }

      overdueInstallments.push({
        installmentId: inst.id,
        installmentReference: inst.installmentReference,
        scheduleReference: inst.scheduleReference,
        clientId: inst.clientId,
        clientName: inst.clientName,
        clientCode: inst.clientCode,
        projectName: inst.projectName,
        dueDate: inst.dueDate,
        daysOverdue,
        scheduledPaise: inst.amountPaise,
        netPaidPaise: realizedCapped,
        remainingPaise: calc.remainingPaise,
        effectiveStatus: calc.effectiveStatus,
        activeDispute: inst.activeDispute,
        drilldownHref: hasFinancePortalAccess ? '/finance/collections' : null,
      });
    }
  }

  overdueInstallments.sort((a, b) => b.daysOverdue - a.daysOverdue);
  upcomingInstallments.sort((a, b) => a.dueDate.localeCompare(b.dueDate));

  // Collection Efficiency = Realized Net / (Realized Net + Overdue Remaining) * 100
  const efficiencyDenominator = totalRealizedNetPaise + totalOverduePaise;
  const collectionEfficiencyPercent =
    efficiencyDenominator > 0
      ? Math.round((totalRealizedNetPaise / efficiencyDenominator) * 1000) / 10
      : null;

  const ageingBuckets: PaymentAgeingBucketDTO[] = (
    [
      ['NOT_YET_DUE', 'Not yet due', 'indigo'],
      ['DAYS_1_30', '1–30 days overdue', 'amber'],
      ['DAYS_31_60', '31–60 days overdue', 'amber'],
      ['DAYS_61_90', '61–90 days overdue', 'rose'],
      ['DAYS_90_PLUS', '90+ days overdue', 'rose'],
    ] as const
  ).map(([bucket, label, tone]) => ({
    bucket,
    label,
    installmentCount: ageingMap[bucket].count,
    amountPaise: ageingMap[bucket].amountPaise,
    percentOfOutstanding:
      totalOutstandingPaise > 0
        ? Math.round((ageingMap[bucket].amountPaise / totalOutstandingPaise) * 1000) /
          10
        : 0,
    tone,
  }));

  const statusDenominator =
    totalRealizedNetPaise +
    totalOverduePaise +
    ageingMap.NOT_YET_DUE.amountPaise +
    alloc.channelStatuses.manualPendingPaise;
  const stPct = (v: number) =>
    statusDenominator > 0 ? Math.round((v / statusDenominator) * 1000) / 10 : 0;

  const collectionStatusDistribution: StatusDistributionItemDTO[] = [
    {
      key: 'realized',
      label: 'Realized (Net)',
      count: totalRealizedNetPaise > 0 ? 1 : 0,
      amountPaise: totalRealizedNetPaise,
      percent: stPct(totalRealizedNetPaise),
      tone: 'emerald',
    },
    {
      key: 'upcoming',
      label: 'Not Yet Due',
      count: ageingMap.NOT_YET_DUE.count,
      amountPaise: ageingMap.NOT_YET_DUE.amountPaise,
      percent: stPct(ageingMap.NOT_YET_DUE.amountPaise),
      tone: 'indigo',
    },
    {
      key: 'overdue',
      label: 'Overdue Receivables',
      count: overdueInstallments.length,
      amountPaise: totalOverduePaise,
      percent: stPct(totalOverduePaise),
      tone: 'rose',
    },
    {
      key: 'pending_verification',
      label: 'Pending Verification',
      count: alloc.channelStatuses.manualPendingCount,
      amountPaise: alloc.channelStatuses.manualPendingPaise,
      percent: stPct(alloc.channelStatuses.manualPendingPaise),
      tone: 'amber',
    },
  ];

  const byClient: ClientCollectionRowDTO[] = Array.from(clientRollup.values())
    .map((c) => {
      const rate =
        c.totalScheduledPaise > 0
          ? Math.min(
              100,
              Math.round((c.collectedNetPaise / c.totalScheduledPaise) * 1000) / 10
            )
          : null;
      const collectionStatus: ClientCollectionRowDTO['collectionStatus'] =
        c.totalScheduledPaise === 0
          ? 'NO_SCHEDULES'
          : c.overduePaise > 0
            ? 'OVERDUE'
            : c.outstandingPaise > 0
              ? 'UPCOMING'
              : 'SETTLED';

      return {
        clientId: c.clientId,
        clientName: c.clientName,
        clientCode: c.clientCode,
        projectNames: Array.from(c.projects),
        totalScheduledPaise: c.totalScheduledPaise,
        collectedNetPaise: c.collectedNetPaise,
        outstandingPaise: c.outstandingPaise,
        overduePaise: c.overduePaise,
        nextDueDate: c.nextDueDate,
        collectionRatePercent: rate,
        collectionStatus,
        drilldownHref: hasFinancePortalAccess
          ? `/finance/collections?clientId=${encodeURIComponent(c.clientId)}`
          : null,
      };
    })
    .sort((a, b) => b.overduePaise - a.overduePaise || b.outstandingPaise - a.outstandingPaise);

  const byProject: ProjectRevenueRowDTO[] = Array.from(projectRollup.values())
    .map((p) => ({
      projectId: p.projectId,
      projectCode: p.projectCode,
      projectName: p.projectName,
      projectStatus: p.projectStatus,
      bookedPaise: p.bookedPaise,
      collectedNetPaise: p.collectedNetPaise,
      outstandingPaise: p.outstandingPaise,
      overduePaise: p.overduePaise,
      collectionRatePercent:
        p.bookedPaise > 0
          ? Math.min(
              100,
              Math.round((p.collectedNetPaise / p.bookedPaise) * 1000) / 10
            )
          : null,
      drilldownHref: hasFinancePortalAccess
        ? `/finance/schedules?projectId=${encodeURIComponent(p.projectId)}`
        : null,
    }))
    .sort((a, b) => b.overduePaise - a.overduePaise || b.outstandingPaise - a.outstandingPaise);

  const recentRefunds: RefundAnalyticsRowDTO[] = dataset.refunds
    .slice(0, 50)
    .map((ref) => ({
      refundId: ref.id,
      refundReference: ref.refundReference,
      clientName: ref.clientName,
      scheduleReference: ref.scheduleReference,
      amountPaise: ref.amountPaise,
      status: ref.status,
      reason: ref.reason,
      requestedDate: ref.requestedIsoDate,
      processedDate: ref.processedIsoDate,
      drilldownHref: hasFinancePortalAccess ? '/finance/refunds' : null,
    }));

  const kpis: Phase3KpiCardDTO[] = [
    {
      id: 'total_outstanding',
      label: 'Total Outstanding',
      value: totalOutstandingPaise,
      unit: 'CURRENCY',
      formattedValue: formatInrCurrencyPaise(totalOutstandingPaise, currency),
      comparison: null,
      previousFormattedValue: null,
      description: 'Remaining unpaid balance across active schedules.',
      status: 'AVAILABLE',
      statusNote: `${totalActiveScheduledPaise > 0 ? formatInrCurrencyPaise(totalActiveScheduledPaise, currency) + ' total booked' : 'No active schedules'}`,
    },
    {
      id: 'overdue_amount',
      label: 'Overdue Amount',
      value: totalOverduePaise,
      unit: 'CURRENCY',
      formattedValue: formatInrCurrencyPaise(totalOverduePaise, currency),
      comparison: null,
      previousFormattedValue: null,
      description: 'Unpaid installments strictly past their scheduled dueDate.',
      status: 'AVAILABLE',
      statusNote: `${overdueInstallments.length} overdue installment${overdueInstallments.length === 1 ? '' : 's'}`,
    },
    {
      id: 'due_within_7_days',
      label: 'Due Within 7 Days',
      value: due7DaysPaise,
      unit: 'CURRENCY',
      formattedValue: formatInrCurrencyPaise(due7DaysPaise, currency),
      comparison: null,
      previousFormattedValue: null,
      description: 'Remaining installment balance maturing between today and +7 days.',
      status: 'AVAILABLE',
      statusNote: `${due7DaysCount} installment${due7DaysCount === 1 ? '' : 's'}`,
    },
    {
      id: 'due_within_30_days',
      label: 'Due Within 30 Days',
      value: due30DaysPaise,
      unit: 'CURRENCY',
      formattedValue: formatInrCurrencyPaise(due30DaysPaise, currency),
      comparison: null,
      previousFormattedValue: null,
      description: 'Remaining installment balance maturing between today and +30 days.',
      status: 'AVAILABLE',
      statusNote: `${due30DaysCount} installment${due30DaysCount === 1 ? '' : 's'}`,
    },
    {
      id: 'collected_this_month',
      label: 'Collected This Month',
      value: collectedThisMonthNet,
      unit: 'CURRENCY',
      formattedValue: formatInrCurrencyPaise(collectedThisMonthNet, currency),
      comparison: null,
      previousFormattedValue: null,
      description: 'Month-to-date net verified manual + captured gateway receipts.',
      status: 'AVAILABLE',
      statusNote: `${currentMonthStart} → ${todayIso}`,
    },
    {
      id: 'pending_verification',
      label: 'Pending Verification',
      value: alloc.channelStatuses.manualPendingPaise,
      unit: 'CURRENCY',
      formattedValue: formatInrCurrencyPaise(
        alloc.channelStatuses.manualPendingPaise,
        currency
      ),
      comparison: null,
      previousFormattedValue: null,
      description:
        'Manual receipts awaiting verification (excluded from realized collections).',
      status: 'AVAILABLE',
      statusNote: `${alloc.channelStatuses.manualPendingCount} receipt${alloc.channelStatuses.manualPendingCount === 1 ? '' : 's'}`,
    },
    {
      id: 'refund_pending',
      label: 'Refund Pending',
      value: alloc.refundSummary.pendingPaise,
      unit: 'CURRENCY',
      formattedValue: formatInrCurrencyPaise(
        alloc.refundSummary.pendingPaise,
        currency
      ),
      comparison: null,
      previousFormattedValue: null,
      description: 'Refund requests in REQUESTED, APPROVED, or PROCESSING queue.',
      status: 'AVAILABLE',
      statusNote: `${formatIntegerCount(alloc.refundSummary.pendingCount)} open request${alloc.refundSummary.pendingCount === 1 ? '' : 's'}`,
    },
    {
      id: 'collection_efficiency',
      label: 'Collection Efficiency',
      value: collectionEfficiencyPercent,
      unit: 'PERCENT',
      formattedValue:
        collectionEfficiencyPercent !== null
          ? formatPercentValue(collectionEfficiencyPercent)
          : 'Unavailable',
      comparison: null,
      previousFormattedValue: null,
      description:
        'Realized net cash ÷ (Realized net cash + Overdue balance) on active schedules.',
      status: collectionEfficiencyPercent !== null ? 'AVAILABLE' : 'UNAVAILABLE',
      statusNote:
        collectionEfficiencyPercent === null
          ? 'No realized or overdue receivables'
          : undefined,
    },
  ];

  return {
    dateRange,
    currency,
    generatedAt: new Date().toISOString(),
    todayIso,
    hasFinancePortalAccess,
    canExportReports,
    kpis,
    ageingBuckets,
    monthlyCollectionTrend: Array.from(monthlyMap.values()),
    collectionStatusDistribution,
    byClient,
    byProject,
    overdueInstallments,
    upcomingInstallments,
    channelStatuses: alloc.channelStatuses,
    refundSummary: alloc.refundSummary,
    recentRefunds,
  };
}
