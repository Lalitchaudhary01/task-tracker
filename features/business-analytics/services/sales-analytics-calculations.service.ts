import type {
  AnalyticsDateRange,
  Phase3KpiCardDTO,
  SalesAnalyticsDTO,
  SalesClientContributionRowDTO,
  SalesMonthlyTrendPointDTO,
} from '../types';
import {
  formatIntegerCount,
  formatInrCurrencyPaise,
  formatPercentValue,
} from '../utils';
import {
  aggregateClientMetrics,
  computeComparison,
  type RawClientRecord,
} from './executive-calculations.service';
import {
  computeRevenueAnalytics,
  type Phase3DatasetInput,
} from './revenue-collections-calculations.service';

export interface SalesClientMetaRecord extends RawClientRecord {
  name: string;
  code: string;
  industry: string;
}

export function computeSalesAnalytics(params: {
  clients: SalesClientMetaRecord[];
  financeDataset: Phase3DatasetInput;
  dateRange: AnalyticsDateRange;
  todayIso: string;
  currency: string;
  hasFinancePortalAccess: boolean;
  hasDriveClientsAccess: boolean;
  canExportReports: boolean;
}): SalesAnalyticsDTO {
  const {
    clients,
    financeDataset,
    dateRange,
    todayIso,
    currency,
    hasFinancePortalAccess,
    hasDriveClientsAccess,
    canExportReports,
  } = params;

  const clientMetrics = aggregateClientMetrics(clients, dateRange);
  const revenue = computeRevenueAnalytics({
    dataset: financeDataset,
    dateRange,
    granularity: 'MONTHLY',
    todayIso,
    currency,
    hasFinancePortalAccess,
    canExportReports,
  });

  const revKpi = (id: string) => revenue.kpis.find((k) => k.id === id);
  const bookedKpi = revKpi('revenue_booked');
  const netCollectedKpi = revKpi('net_revenue_collected');
  const avgDealKpi = revKpi('average_deal_value');

  const bookedTotalInPeriodPaise = bookedKpi?.value ?? 0;
  const collectedTotalInPeriodPaise = netCollectedKpi?.value ?? 0;

  // Build lifetime client revenue maps strictly from verified Finance schedules & net payments
  const clientMetaById = new Map(clients.map((c) => [c.id, c]));
  const lifetimeBookedByClient = new Map<string, number>();
  const lifetimeCollectedByClient = new Map<string, number>();

  for (const sch of financeDataset.schedules) {
    if (sch.status === 'DRAFT' || sch.status === 'CANCELLED') continue;
    lifetimeBookedByClient.set(
      sch.clientId,
      (lifetimeBookedByClient.get(sch.clientId) ?? 0) + sch.totalAmountPaise
    );
  }

  for (const mp of financeDataset.manualPayments) {
    if (mp.verificationStatus !== 'VERIFIED') continue;
    lifetimeCollectedByClient.set(
      mp.clientId,
      (lifetimeCollectedByClient.get(mp.clientId) ?? 0) + mp.amountPaise
    );
  }
  for (const tx of financeDataset.gatewayTransactions) {
    if (tx.gatewayStatus !== 'CAPTURED') continue;
    lifetimeCollectedByClient.set(
      tx.clientId,
      (lifetimeCollectedByClient.get(tx.clientId) ?? 0) + tx.amountPaise
    );
  }
  for (const ref of financeDataset.refunds) {
    if (ref.status !== 'PROCESSED') continue;
    lifetimeCollectedByClient.set(
      ref.clientId,
      Math.max(
        0,
        (lifetimeCollectedByClient.get(ref.clientId) ?? 0) - ref.amountPaise
      )
    );
  }

  // Merge revenue client rows + DriveClients with 0 schedules
  const seenClientIds = new Set<string>();
  const contributions: SalesClientContributionRowDTO[] = [];

  for (const row of revenue.byClient) {
    seenClientIds.add(row.clientId);
    const meta = clientMetaById.get(row.clientId);
    contributions.push({
      clientId: row.clientId,
      clientName: row.clientName,
      clientCode: row.clientCode,
      clientStatus: meta?.status ?? 'ACTIVE',
      industry: meta?.industry || '',
      scheduleCount: row.scheduleCount,
      bookedInPeriodPaise: row.bookedPaise,
      collectedNetInPeriodPaise: row.collectedNetPaise,
      lifetimeBookedPaise: lifetimeBookedByClient.get(row.clientId) ?? 0,
      lifetimeCollectedNetPaise: lifetimeCollectedByClient.get(row.clientId) ?? 0,
      outstandingPaise: row.outstandingPaise,
      bookedSharePercent:
        bookedTotalInPeriodPaise > 0
          ? Math.round((row.bookedPaise / bookedTotalInPeriodPaise) * 1000) / 10
          : 0,
      collectedSharePercent:
        collectedTotalInPeriodPaise > 0
          ? Math.round(
              (row.collectedNetPaise / collectedTotalInPeriodPaise) * 1000
            ) / 10
          : 0,
      drilldownHref: hasFinancePortalAccess
        ? `/finance/schedules?clientId=${encodeURIComponent(row.clientId)}`
        : hasDriveClientsAccess
          ? '/admin/drive-management/clients'
          : null,
    });
  }

  for (const c of clients) {
    if (seenClientIds.has(c.id) || c.status === 'ARCHIVED') continue;
    contributions.push({
      clientId: c.id,
      clientName: c.name,
      clientCode: c.code,
      clientStatus: c.status,
      industry: c.industry || '',
      scheduleCount: 0,
      bookedInPeriodPaise: 0,
      collectedNetInPeriodPaise: 0,
      lifetimeBookedPaise: 0,
      lifetimeCollectedNetPaise: 0,
      outstandingPaise: 0,
      bookedSharePercent: 0,
      collectedSharePercent: 0,
      drilldownHref: hasDriveClientsAccess
        ? '/admin/drive-management/clients'
        : null,
    });
  }

  contributions.sort(
    (a, b) =>
      b.bookedInPeriodPaise - a.bookedInPeriodPaise ||
      b.collectedNetInPeriodPaise - a.collectedNetInPeriodPaise ||
      b.lifetimeBookedPaise - a.lifetimeBookedPaise
  );

  // Combine Monthly Acquisition Trend & Monthly Finance Booked/Collected Trend
  const trendByMonth = new Map(
    revenue.trendPoints.map((pt) => [pt.bucketKey, pt])
  );
  const monthlyTrend: SalesMonthlyTrendPointDTO[] =
    clientMetrics.acquisitionTrend.map((pt) => {
      const fin = trendByMonth.get(pt.monthKey);
      return {
        monthKey: pt.monthKey,
        monthLabel: pt.monthLabel,
        newClients: pt.newClients,
        cumulativeActiveClients: pt.cumulativeActiveClients,
        bookedPaise: fin?.bookedPaise ?? 0,
        collectedNetPaise: fin?.collectedNetPaise ?? 0,
      };
    });

  const totalClientsAll =
    clientMetrics.totalActiveClients + clientMetrics.archivedClients;
  const activeSharePercent =
    totalClientsAll > 0
      ? Math.round((clientMetrics.totalActiveClients / totalClientsAll) * 1000) /
        10
      : 0;

  const topClientBookedShare =
    contributions.length > 0 && bookedTotalInPeriodPaise > 0
      ? contributions[0].bookedSharePercent
      : null;

  const kpis: Phase3KpiCardDTO[] = [
    {
      id: 'total_clients_acquired',
      label: 'Total Clients Acquired',
      value: clientMetrics.totalActiveClients,
      unit: 'COUNT',
      formattedValue: formatIntegerCount(clientMetrics.totalActiveClients),
      comparison: computeComparison(
        clientMetrics.activeAtPeriodEnd,
        clientMetrics.activeAtPrevEnd,
        true
      ),
      previousFormattedValue:
        clientMetrics.activeAtPrevEnd !== null
          ? formatIntegerCount(clientMetrics.activeAtPrevEnd)
          : null,
      description: 'Active non-archived client accounts in workspace.',
      status: 'AVAILABLE',
      statusNote: `${clientMetrics.archivedClients} archived`,
    },
    {
      id: 'new_clients_period',
      label: 'New Clients (Period)',
      value: clientMetrics.newClientsInPeriod,
      unit: 'COUNT',
      formattedValue: formatIntegerCount(clientMetrics.newClientsInPeriod),
      comparison: computeComparison(
        clientMetrics.newClientsInPeriod,
        clientMetrics.prevNewClientsInPeriod,
        true
      ),
      previousFormattedValue:
        clientMetrics.prevNewClientsInPeriod !== null
          ? formatIntegerCount(clientMetrics.prevNewClientsInPeriod)
          : null,
      description: 'Active client accounts created inside selected date range.',
      status: 'AVAILABLE',
    },
    {
      id: 'active_client_ratio',
      label: 'Active vs Archived Share',
      value: totalClientsAll > 0 ? activeSharePercent : null,
      unit: 'PERCENT',
      formattedValue:
        totalClientsAll > 0 ? formatPercentValue(activeSharePercent) : 'Unavailable',
      comparison: null,
      previousFormattedValue: null,
      description: 'Proportion of all DriveClient records in ACTIVE status.',
      status: totalClientsAll > 0 ? 'AVAILABLE' : 'UNAVAILABLE',
      statusNote: `${clientMetrics.totalActiveClients} active / ${clientMetrics.archivedClients} archived`,
    },
    {
      id: 'sales_revenue_booked',
      label: 'Sales Revenue Booked',
      value: bookedTotalInPeriodPaise,
      unit: 'CURRENCY',
      formattedValue: bookedKpi?.formattedValue ?? formatInrCurrencyPaise(0, currency),
      comparison: bookedKpi?.comparison ?? null,
      previousFormattedValue: bookedKpi?.previousFormattedValue ?? null,
      description: 'Activated non-draft, non-cancelled PaymentSchedules in period.',
      status: 'AVAILABLE',
    },
    {
      id: 'sales_revenue_collected',
      label: 'Revenue Collected (Net)',
      value: collectedTotalInPeriodPaise,
      unit: 'CURRENCY',
      formattedValue:
        netCollectedKpi?.formattedValue ?? formatInrCurrencyPaise(0, currency),
      comparison: netCollectedKpi?.comparison ?? null,
      previousFormattedValue: netCollectedKpi?.previousFormattedValue ?? null,
      description: 'Verified manual + captured gateway receipts minus processed refunds.',
      status: 'AVAILABLE',
    },
    {
      id: 'sales_average_deal_value',
      label: 'Average Deal Value',
      value: avgDealKpi?.value ?? null,
      unit: 'CURRENCY',
      formattedValue: avgDealKpi?.formattedValue ?? 'Unavailable',
      comparison: avgDealKpi?.comparison ?? null,
      previousFormattedValue: avgDealKpi?.previousFormattedValue ?? null,
      description: 'Booked schedule value divided by active schedules booked.',
      status: avgDealKpi?.status ?? 'UNAVAILABLE',
      statusNote: avgDealKpi?.statusNote,
    },
    {
      id: 'top_client_share',
      label: 'Top Client Concentration',
      value: topClientBookedShare,
      unit: 'PERCENT',
      formattedValue:
        topClientBookedShare !== null
          ? formatPercentValue(topClientBookedShare)
          : 'Unavailable',
      comparison: null,
      previousFormattedValue: null,
      description: 'Share of period booked revenue from the top-billing client.',
      status: topClientBookedShare !== null ? 'AVAILABLE' : 'UNAVAILABLE',
      statusNote:
        topClientBookedShare !== null
          ? contributions[0].clientName
          : 'No bookings in period',
    },
  ];

  return {
    dateRange,
    currency,
    generatedAt: new Date().toISOString(),
    hasFinancePortalAccess,
    hasDriveClientsAccess,
    canExportReports,
    kpis,
    clientStatusBreakdown: {
      activeCount: clientMetrics.totalActiveClients,
      archivedCount: clientMetrics.archivedClients,
      totalCount: totalClientsAll,
      activePercent: activeSharePercent,
    },
    monthlyTrend,
    clientContributions: contributions,
    projectPerformance: revenue.byProject,
    unavailableModules: [
      {
        module: 'CRM & Leads Pipeline',
        reason: 'Not Available — CRM/Telecaller module not implemented',
        missingCapabilities: [
          'Lead acquisition & source attribution',
          'Pipeline stage value & deal aging',
          'Lead-to-client conversion rate & win/loss tracking',
        ],
      },
      {
        module: 'Telecaller Activity & Call Logs',
        reason: 'Not Available — CRM/Telecaller module not implemented',
        missingCapabilities: [
          'Outbound/inbound call counts & dialer duration',
          'Follow-up disposition outcomes & agent conversion',
        ],
      },
    ],
  };
}
