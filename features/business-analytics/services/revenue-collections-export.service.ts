import { AuthError, type AuthUser } from '@/lib/rbac';
import { buildSafeCsv } from '@/lib/utils';
import type {
  AnalyticsDateRange,
  AnalyticsPortalContextDTO,
  CollectionsAnalyticsDTO,
  RevenueAnalyticsDTO,
  RevenueCollectionsExportDataset,
  RevenueTrendGranularity,
} from '../types';
import { paiseToDecimalString } from '@/features/finance/services/payment-calculation.service';
import { queryCollectionsAnalytics } from './collections-analytics.service';
import { queryRevenueAnalytics } from './revenue-analytics.service';

const REVENUE_EXPORT_DATASETS = new Set<RevenueCollectionsExportDataset>([
  'REVENUE_SUMMARY',
  'REVENUE_TRENDS',
]);

const COLLECTIONS_EXPORT_DATASETS = new Set<RevenueCollectionsExportDataset>([
  'OUTSTANDING_PAYMENTS',
  'PAYMENT_AGEING',
  'CLIENT_COLLECTIONS',
  'REFUND_REPORT',
]);

export function buildRevenueCollectionsCsvFromComputed(params: {
  dataset: RevenueCollectionsExportDataset;
  revenue: RevenueAnalyticsDTO | null;
  collections: CollectionsAnalyticsDTO | null;
}): {
  fileName: string;
  csvContent: string;
  rowCount: number;
} {
  const { dataset, revenue, collections } = params;
  const stamp = new Date().toISOString().slice(0, 10);

  switch (dataset) {
    case 'REVENUE_SUMMARY': {
      if (!revenue) throw new Error('Revenue data unavailable for export.');
      const headers = [
        'Metric',
        'Value',
        'Previous Period',
        'Status',
        'Definition',
      ];
      const rows = revenue.kpis.map((k) => [
        k.label,
        k.formattedValue,
        k.previousFormattedValue ?? 'N/A',
        k.status,
        k.description,
      ]);
      return {
        fileName: `arthovista-revenue-summary-${stamp}.csv`,
        csvContent: buildSafeCsv(headers, rows),
        rowCount: rows.length,
      };
    }

    case 'REVENUE_TRENDS': {
      if (!revenue) throw new Error('Revenue trend data unavailable for export.');
      const headers = [
        'Period Key',
        'Period Label',
        'Booked (INR)',
        'Gross Collected (INR)',
        'Refunds Processed (INR)',
        'Net Collected (INR)',
        'Manual Verified (INR)',
        'Gateway Captured (INR)',
      ];
      const rows = revenue.trendPoints.map((pt) => [
        pt.bucketKey,
        pt.label,
        paiseToDecimalString(pt.bookedPaise),
        paiseToDecimalString(pt.collectedGrossPaise),
        paiseToDecimalString(pt.refundsProcessedPaise),
        paiseToDecimalString(pt.collectedNetPaise),
        paiseToDecimalString(pt.manualVerifiedPaise),
        paiseToDecimalString(pt.gatewayCapturedPaise),
      ]);
      return {
        fileName: `arthovista-revenue-trends-${revenue.granularity.toLowerCase()}-${stamp}.csv`,
        csvContent: buildSafeCsv(headers, rows),
        rowCount: rows.length,
      };
    }

    case 'OUTSTANDING_PAYMENTS': {
      if (!collections)
        throw new Error('Collections data unavailable for export.');
      const headers = [
        'Installment Reference',
        'Schedule Reference',
        'Client Code',
        'Client Name',
        'Project',
        'Due Date',
        'Days Overdue',
        'Scheduled (INR)',
        'Net Paid (INR)',
        'Remaining Balance (INR)',
        'Effective Status',
        'Active Dispute',
      ];
      const combined = [
        ...collections.overdueInstallments,
        ...collections.upcomingInstallments,
      ];
      const rows = combined.map((r) => [
        r.installmentReference,
        r.scheduleReference,
        r.clientCode,
        r.clientName,
        r.projectName ?? '',
        r.dueDate,
        r.daysOverdue > 0 ? r.daysOverdue : 0,
        paiseToDecimalString(r.scheduledPaise),
        paiseToDecimalString(r.netPaidPaise),
        paiseToDecimalString(r.remainingPaise),
        r.effectiveStatus,
        r.activeDispute ? 'YES' : 'NO',
      ]);
      return {
        fileName: `arthovista-outstanding-payments-${stamp}.csv`,
        csvContent: buildSafeCsv(headers, rows),
        rowCount: rows.length,
      };
    }

    case 'PAYMENT_AGEING': {
      if (!collections)
        throw new Error('Ageing data unavailable for export.');
      const headers = [
        'Ageing Bucket',
        'Installment Count',
        'Outstanding Amount (INR)',
        'Share of Outstanding (%)',
      ];
      const rows = collections.ageingBuckets.map((b) => [
        b.label,
        b.installmentCount,
        paiseToDecimalString(b.amountPaise),
        `${b.percentOfOutstanding.toFixed(1)}%`,
      ]);
      return {
        fileName: `arthovista-payment-ageing-${stamp}.csv`,
        csvContent: buildSafeCsv(headers, rows),
        rowCount: rows.length,
      };
    }

    case 'CLIENT_COLLECTIONS': {
      if (!collections)
        throw new Error('Client collections data unavailable for export.');
      const headers = [
        'Client Code',
        'Client Name',
        'Projects',
        'Total Scheduled (INR)',
        'Net Collected (INR)',
        'Outstanding (INR)',
        'Overdue (INR)',
        'Collection Rate (%)',
        'Next Due Date',
        'Status',
      ];
      const rows = collections.byClient.map((c) => [
        c.clientCode,
        c.clientName,
        c.projectNames.join('; '),
        paiseToDecimalString(c.totalScheduledPaise),
        paiseToDecimalString(c.collectedNetPaise),
        paiseToDecimalString(c.outstandingPaise),
        paiseToDecimalString(c.overduePaise),
        c.collectionRatePercent !== null
          ? `${c.collectionRatePercent.toFixed(1)}%`
          : 'Unavailable',
        c.nextDueDate ?? '',
        c.collectionStatus,
      ]);
      return {
        fileName: `arthovista-client-collections-${stamp}.csv`,
        csvContent: buildSafeCsv(headers, rows),
        rowCount: rows.length,
      };
    }

    case 'REFUND_REPORT': {
      if (!collections)
        throw new Error('Refund report data unavailable for export.');
      const headers = [
        'Refund Reference',
        'Client Name',
        'Schedule Reference',
        'Amount (INR)',
        'Status',
        'Reason',
        'Requested Date',
        'Processed Date',
      ];
      const rows = collections.recentRefunds.map((r) => [
        r.refundReference,
        r.clientName,
        r.scheduleReference,
        paiseToDecimalString(r.amountPaise),
        r.status,
        r.reason,
        r.requestedDate,
        r.processedDate ?? '',
      ]);
      return {
        fileName: `arthovista-refund-report-${stamp}.csv`,
        csvContent: buildSafeCsv(headers, rows),
        rowCount: rows.length,
      };
    }
  }
}

export async function generateRevenueCollectionsCsvExport(params: {
  user: AuthUser;
  context: AnalyticsPortalContextDTO;
  dataset: RevenueCollectionsExportDataset;
  dateRange: AnalyticsDateRange;
  granularity: RevenueTrendGranularity;
}): Promise<{
  fileName: string;
  csvContent: string;
  rowCount: number;
}> {
  const { user, context, dataset, dateRange, granularity } = params;

  if (!context.confidentialBoundaries.canExportReports) {
    throw new AuthError(
      'Forbidden: Missing analytics.reports.export permission for CSV exports.',
      403
    );
  }

  const permSet = new Set(context.grantedPermissions);
  const needsRevenue = REVENUE_EXPORT_DATASETS.has(dataset);
  const needsCollections = COLLECTIONS_EXPORT_DATASETS.has(dataset);

  if (needsRevenue && !context.isMainAdmin && !permSet.has('analytics.revenue.view')) {
    throw new AuthError(
      'Forbidden: Exporting revenue datasets requires analytics.revenue.view.',
      403
    );
  }
  if (
    needsCollections &&
    !context.isMainAdmin &&
    !permSet.has('analytics.collections.view')
  ) {
    throw new AuthError(
      'Forbidden: Exporting collections or refund datasets requires analytics.collections.view.',
      403
    );
  }

  const [revenue, collections] = await Promise.all([
    needsRevenue
      ? queryRevenueAnalytics({ user, context, dateRange, granularity })
      : Promise.resolve(null),
    needsCollections
      ? queryCollectionsAnalytics({ user, context, dateRange })
      : Promise.resolve(null),
  ]);

  return buildRevenueCollectionsCsvFromComputed({
    dataset,
    revenue,
    collections,
  });
}
