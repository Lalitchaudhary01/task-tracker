import { AuthError, type AuthUser } from '@/lib/rbac';
import { buildSafeCsv } from '@/lib/utils';
import { paiseToDecimalString } from '@/features/finance/services/payment-calculation.service';
import type {
  AnalyticsDateRange,
  AnalyticsPortalContextDTO,
  MarketingAnalyticsDTO,
  OperationsTrendGranularity,
  PartnerAnalyticsDTO,
  Phase6ExportDataset,
} from '../types';
import { queryMarketingAnalytics } from './marketing-analytics.service';
import { queryPartnerAnalytics } from './partner-analytics.service';

const MARKETING_DATASETS = new Set<Phase6ExportDataset>([
  'MARKETING_CAMPAIGNS',
  'ADVERTISING_SPEND',
  'CAMPAIGN_ATTRIBUTION',
]);

const PARTNER_DATASETS = new Set<Phase6ExportDataset>([
  'PARTNER_PERFORMANCE',
  'PARTNER_REFERRALS',
  'PARTNER_COMMISSIONS',
]);

export function buildPhase6CsvFromComputed(params: {
  dataset: Phase6ExportDataset;
  marketing: MarketingAnalyticsDTO | null;
  partner: PartnerAnalyticsDTO | null;
}): {
  fileName: string;
  csvContent: string;
  rowCount: number;
} {
  const { dataset, marketing, partner } = params;
  const stamp = new Date().toISOString().slice(0, 10);

  if (MARKETING_DATASETS.has(dataset)) {
    if (!marketing || !marketing.dataAvailable) {
      throw new AuthError(
        marketing?.unavailableReason ||
          'Not Available — Marketing data source not implemented.',
        400
      );
    }

    if (dataset === 'MARKETING_CAMPAIGNS') {
      const headers = [
        'Campaign Code',
        'Campaign Name',
        'Platform',
        'Status',
        'Spend (INR)',
        'Leads Generated',
        'Converted Clients',
        'CPL (INR)',
        'Conversion Rate (%)',
        ...(marketing.hasFinancePortalAccess
          ? ['Attributed Revenue (INR)', 'ROAS', 'ROI (%)']
          : []),
      ];
      const rows = marketing.campaigns.map((c) => [
        c.campaignCode,
        c.campaignName,
        c.platform,
        c.status,
        paiseToDecimalString(c.spendPaise),
        c.leadsGenerated,
        c.convertedClients,
        c.cplPaise !== null ? paiseToDecimalString(c.cplPaise) : 'Unavailable',
        c.conversionRatePercent !== null
          ? `${c.conversionRatePercent.toFixed(1)}%`
          : 'Unavailable',
        ...(marketing.hasFinancePortalAccess
          ? [
              c.attributedRevenuePaise !== null
                ? paiseToDecimalString(c.attributedRevenuePaise)
                : '0.00',
              c.roasRatio !== null ? `${c.roasRatio.toFixed(2)}x` : 'Unavailable',
              c.roiPercent !== null
                ? `${c.roiPercent.toFixed(1)}%`
                : 'Unavailable',
            ]
          : []),
      ]);
      return {
        fileName: `arthovista-marketing-campaigns-${stamp}.csv`,
        csvContent: buildSafeCsv(headers, rows),
        rowCount: rows.length,
      };
    }

    if (dataset === 'ADVERTISING_SPEND') {
      const headers = [
        'Bucket',
        'Label',
        'Spend (INR)',
        'Leads Generated',
        'Converted Clients',
        ...(marketing.hasFinancePortalAccess
          ? ['Attributed Revenue (INR)']
          : []),
      ];
      const rows = marketing.spendTrend.map((t) => [
        t.bucketKey,
        t.bucketLabel,
        paiseToDecimalString(t.spendPaise),
        t.leadsGenerated,
        t.convertedClients,
        ...(marketing.hasFinancePortalAccess
          ? [
              t.attributedRevenuePaise !== null
                ? paiseToDecimalString(t.attributedRevenuePaise)
                : '0.00',
            ]
          : []),
      ]);
      return {
        fileName: `arthovista-advertising-spend-${stamp}.csv`,
        csvContent: buildSafeCsv(headers, rows),
        rowCount: rows.length,
      };
    }

    // CAMPAIGN_ATTRIBUTION
    const headers = [
      'Platform',
      'Campaign Count',
      'Spend (INR)',
      'Leads Generated',
      'Converted Clients',
      'CPL (INR)',
      ...(marketing.hasFinancePortalAccess
        ? ['Attributed Revenue (INR)', 'ROAS']
        : []),
    ];
    const rows = marketing.platformBreakdown.map((p) => [
      p.platform,
      p.campaignCount,
      paiseToDecimalString(p.spendPaise),
      p.leadsGenerated,
      p.convertedClients,
      p.cplPaise !== null ? paiseToDecimalString(p.cplPaise) : 'Unavailable',
      ...(marketing.hasFinancePortalAccess
        ? [
            p.attributedRevenuePaise !== null
              ? paiseToDecimalString(p.attributedRevenuePaise)
              : '0.00',
            p.roasRatio !== null ? `${p.roasRatio.toFixed(2)}x` : 'Unavailable',
          ]
        : []),
    ]);
    return {
      fileName: `arthovista-campaign-attribution-${stamp}.csv`,
      csvContent: buildSafeCsv(headers, rows),
      rowCount: rows.length,
    };
  }

  // PARTNER_DATASETS
  if (!partner || !partner.dataAvailable) {
    throw new AuthError(
      partner?.unavailableReason ||
        'Not Available — Partner Management data source not implemented.',
      400
    );
  }

  if (dataset === 'PARTNER_PERFORMANCE') {
    const headers = [
      'Partner Code',
      'Partner Name',
      'Partner Type',
      'Status',
      'Referrals',
      'Converted Clients',
      'Conversion Rate (%)',
      ...(partner.hasFinancePortalAccess
        ? [
            'Booked Revenue (INR)',
            'Collected Revenue (INR)',
            'Commission Payable (INR)',
            'Commission Paid (INR)',
          ]
        : []),
    ];
    const rows = partner.partners.map((p) => [
      p.partnerCode,
      p.partnerName,
      p.partnerType,
      p.status,
      p.referralCount,
      p.convertedClients,
      p.conversionRatePercent !== null
        ? `${p.conversionRatePercent.toFixed(1)}%`
        : 'Unavailable',
      ...(partner.hasFinancePortalAccess
        ? [
            paiseToDecimalString(p.bookedRevenuePaise ?? 0),
            paiseToDecimalString(p.collectedRevenuePaise ?? 0),
            paiseToDecimalString(p.commissionPayablePaise ?? 0),
            paiseToDecimalString(p.commissionPaidPaise ?? 0),
          ]
        : []),
    ]);
    return {
      fileName: `arthovista-partner-performance-${stamp}.csv`,
      csvContent: buildSafeCsv(headers, rows),
      rowCount: rows.length,
    };
  }

  if (dataset === 'PARTNER_REFERRALS') {
    const headers = [
      'Referral ID',
      'Partner Name',
      'Referral Date',
      'Status',
      'Converted Client ID',
      ...(partner.hasFinancePortalAccess ? ['Attributed Booked (INR)'] : []),
    ];
    const rows = partner.referrals.map((r) => [
      r.referralId,
      r.partnerName,
      r.referralDateIso,
      r.status,
      r.convertedClientId ?? '',
      ...(partner.hasFinancePortalAccess
        ? [
            r.attributedBookedPaise !== null
              ? paiseToDecimalString(r.attributedBookedPaise)
              : '0.00',
          ]
        : []),
    ]);
    return {
      fileName: `arthovista-partner-referrals-${stamp}.csv`,
      csvContent: buildSafeCsv(headers, rows),
      rowCount: rows.length,
    };
  }

  // PARTNER_COMMISSIONS — strictly requires Finance authorization as well as partner.view
  if (!partner.hasFinancePortalAccess) {
    throw new AuthError(
      'Forbidden: Commission payout exports require Finance module authorization.',
      403
    );
  }
  const headers = [
    'Commission ID',
    'Partner Name',
    'Status',
    'Amount (INR)',
    'Earned Date',
    'Paid Date',
  ];
  const rows = partner.commissions.map((c) => [
    c.commissionId,
    c.partnerName,
    c.status,
    paiseToDecimalString(c.amountPaise ?? 0),
    c.earnedIsoDate,
    c.paidIsoDate ?? '',
  ]);
  return {
    fileName: `arthovista-partner-commissions-${stamp}.csv`,
    csvContent: buildSafeCsv(headers, rows),
    rowCount: rows.length,
  };
}

export async function generatePhase6CsvExport(params: {
  user: AuthUser;
  context: AnalyticsPortalContextDTO;
  dataset: Phase6ExportDataset;
  dateRange: AnalyticsDateRange;
  granularity: OperationsTrendGranularity;
}): Promise<{
  fileName: string;
  csvContent: string;
  rowCount: number;
}> {
  const { user, context, dataset, dateRange, granularity } = params;

  if (!context.confidentialBoundaries.canExportReports) {
    throw new AuthError(
      'Forbidden: Missing analytics.reports.export permission.',
      403
    );
  }

  const permSet = new Set(context.grantedPermissions);
  const canMarketing =
    context.isMainAdmin || permSet.has('analytics.marketing.view');
  const canPartner =
    context.isMainAdmin || permSet.has('analytics.partner.view');

  if (MARKETING_DATASETS.has(dataset) && !canMarketing) {
    throw new AuthError(
      'Forbidden: Exporting marketing datasets requires analytics.marketing.view.',
      403
    );
  }
  if (PARTNER_DATASETS.has(dataset) && !canPartner) {
    throw new AuthError(
      'Forbidden: Exporting partner datasets requires analytics.partner.view.',
      403
    );
  }

  const [marketing, partner] = await Promise.all([
    MARKETING_DATASETS.has(dataset)
      ? queryMarketingAnalytics({ user, context, dateRange, granularity })
      : Promise.resolve(null),
    PARTNER_DATASETS.has(dataset)
      ? queryPartnerAnalytics({ user, context, dateRange })
      : Promise.resolve(null),
  ]);

  return buildPhase6CsvFromComputed({ dataset, marketing, partner });
}
