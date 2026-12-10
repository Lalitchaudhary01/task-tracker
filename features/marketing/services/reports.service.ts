import { todayYmdLocal } from '@/lib/domain-helpers';
import {
  buildMarketingCsv,
  computeCostPerAcquisitionPaise,
  computeCostPerLeadPaise,
  computeRoasRatio,
  computeRoiPct,
  decimalToPaise,
} from '../lib/formulas';
import {
  findMarketingAttributions,
  findMarketingCampaigns,
  findMarketingMetricsForWorkspace,
  isMarketingTableMissingError,
} from '../repositories/marketing.repository';
import { buildEnrichedCampaigns } from './marketing-dashboard.service';
import type {
  MarketingAttributionDTO,
  MarketingCampaignDTO,
  MarketingPlatformType,
  MarketingPortalContextDTO,
} from '../types';

export type MarketingReportType =
  | 'CAMPAIGN_PERFORMANCE'
  | 'GOOGLE_ADS'
  | 'META_ADS'
  | 'LEAD_ATTRIBUTION'
  | 'MARKETING_SPEND'
  | 'ROI_ROAS'
  | 'MONTHLY_SUMMARY';

export interface MonthlyMarketingSummaryRowDTO {
  month: string;
  impressions: number;
  clicks: number;
  spendPaise: number;
  leadsCount: number;
  conversionsCount: number;
  revenuePaise: number;
  cplPaise: number | null;
  roasRatio: number | null;
  roiPct: number | null;
}

export interface MarketingReportResponseDTO {
  context: MarketingPortalContextDTO;
  reportType: MarketingReportType;
  dateFrom: string;
  dateTo: string;
  platform: MarketingPlatformType | 'ALL';
  campaigns: MarketingCampaignDTO[];
  attributions: MarketingAttributionDTO[];
  monthlySummary: MonthlyMarketingSummaryRowDTO[];
}

export async function getMarketingReportData(
  context: MarketingPortalContextDTO,
  query: {
    reportType: MarketingReportType;
    dateFrom?: string;
    dateTo?: string;
    platform: MarketingPlatformType | 'ALL';
  }
): Promise<MarketingReportResponseDTO> {
  const to = query.dateTo || todayYmdLocal();
  const d = new Date(`${to}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 89);
  const from = query.dateFrom || d.toISOString().slice(0, 10);

  const effectivePlatform: MarketingPlatformType | 'ALL' =
    query.reportType === 'GOOGLE_ADS'
      ? 'GOOGLE_ADS'
      : query.reportType === 'META_ADS'
        ? 'META_ADS'
        : query.platform;

  try {
    const [campaignRows, metricRows, attributionRows] = await Promise.all([
      findMarketingCampaigns({
        workspaceId: context.workspaceId,
        platform: effectivePlatform,
      }),
      findMarketingMetricsForWorkspace({
        workspaceId: context.workspaceId,
        dateFrom: from,
        dateTo: to,
      }),
      findMarketingAttributions({
        workspaceId: context.workspaceId,
        attributionModel: 'LAST_TOUCH',
        dateFrom: from,
        dateTo: to,
      }),
    ]);

    const campaignIdSet = new Set(campaignRows.map((c) => c.id));
    const scopedMetrics =
      effectivePlatform === 'ALL'
        ? metricRows
        : metricRows.filter((m) => campaignIdSet.has(m.campaignId));
    const scopedAttributions =
      effectivePlatform === 'ALL'
        ? attributionRows
        : attributionRows.filter(
            (a) => a.campaignId !== null && campaignIdSet.has(a.campaignId)
          );

    const enriched = buildEnrichedCampaigns({
      campaigns: campaignRows,
      metrics: scopedMetrics,
      attributions: scopedAttributions,
    });

    const monthlyMap = new Map<string, MonthlyMarketingSummaryRowDTO>();
    for (const m of scopedMetrics) {
      const month = m.metricDate.slice(0, 7);
      const row = monthlyMap.get(month) ?? {
        month,
        impressions: 0,
        clicks: 0,
        spendPaise: 0,
        leadsCount: 0,
        conversionsCount: 0,
        revenuePaise: 0,
        cplPaise: null,
        roasRatio: null,
        roiPct: null,
      };
      row.impressions += m.impressions;
      row.clicks += m.clicks;
      row.spendPaise += decimalToPaise(m.spendAmount);
      row.leadsCount += m.leadsCount;
      row.conversionsCount += m.conversionsCount;
      row.revenuePaise += decimalToPaise(m.revenueAmount);
      monthlyMap.set(month, row);
    }

    const monthlySummary = Array.from(monthlyMap.values())
      .map((r) => ({
        ...r,
        cplPaise: computeCostPerLeadPaise(r.spendPaise, r.leadsCount),
        roasRatio: computeRoasRatio(r.revenuePaise, r.spendPaise),
        roiPct: computeRoiPct(r.revenuePaise, r.spendPaise),
      }))
      .sort((a, b) => b.month.localeCompare(a.month));

    return {
      context,
      reportType: query.reportType,
      dateFrom: from,
      dateTo: to,
      platform: effectivePlatform,
      campaigns: enriched,
      attributions: scopedAttributions,
      monthlySummary,
    };
  } catch (err) {
    if (!isMarketingTableMissingError(err)) throw err;
    return {
      context: { ...context, schemaPendingSync: true },
      reportType: query.reportType,
      dateFrom: from,
      dateTo: to,
      platform: effectivePlatform,
      campaigns: [],
      attributions: [],
      monthlySummary: [],
    };
  }
}

export function serializeMarketingReportCsv(
  report: MarketingReportResponseDTO
): { filename: string; content: string } {
  const stamp = report.dateTo;
  if (report.reportType === 'LEAD_ATTRIBUTION') {
    const content = buildMarketingCsv(
      [
        'Lead Label',
        'Campaign Code',
        'Campaign Name',
        'Stage',
        'Attribution Model',
        'UTM Source',
        'UTM Medium',
        'UTM Campaign',
        'CRM Deal ID',
        'Attributed Revenue (INR)',
        'Lead Date',
      ],
      report.attributions.map((a) => [
        a.externalLeadName,
        a.campaignCode ?? 'UNATTRIBUTED',
        a.campaignName ?? 'Unattributed',
        a.leadStage,
        a.attributionModel,
        a.utmSource,
        a.utmMedium,
        a.utmCampaign,
        a.crmDealId ?? '',
        (a.attributedRevenuePaise / 100).toFixed(2),
        a.leadCreatedDate,
      ])
    );
    return {
      filename: `marketing-lead-attribution-${stamp}.csv`,
      content,
    };
  }

  if (report.reportType === 'MONTHLY_SUMMARY') {
    const content = buildMarketingCsv(
      [
        'Month',
        'Impressions',
        'Clicks',
        'Spend (INR)',
        'Leads',
        'Conversions',
        'Attributed Revenue (INR)',
        'CPL (INR)',
        'ROAS (x)',
        'ROI (%)',
      ],
      report.monthlySummary.map((r) => [
        r.month,
        r.impressions,
        r.clicks,
        (r.spendPaise / 100).toFixed(2),
        r.leadsCount,
        r.conversionsCount,
        (r.revenuePaise / 100).toFixed(2),
        r.cplPaise !== null ? (r.cplPaise / 100).toFixed(2) : 'N/A',
        r.roasRatio !== null ? r.roasRatio.toFixed(2) : 'N/A',
        r.roiPct !== null ? r.roiPct.toFixed(2) : 'N/A',
      ])
    );
    return {
      filename: `marketing-monthly-summary-${stamp}.csv`,
      content,
    };
  }

  const content = buildMarketingCsv(
    [
      'Code',
      'Campaign Name',
      'Platform',
      'Status',
      'Start Date',
      'End Date',
      'Budget (INR)',
      'Actual Spend (INR)',
      'Impressions',
      'Clicks',
      'Leads',
      'Conversions',
      'Attributed Revenue (INR)',
      'CPL (INR)',
      'CPA (INR)',
      'ROAS (x)',
      'ROI (%)',
    ],
    report.campaigns.map((c) => [
      c.code,
      c.name,
      c.platform,
      c.status,
      c.startDate,
      c.endDate ?? '',
      (c.budgetPaise / 100).toFixed(2),
      (c.actualSpendPaise / 100).toFixed(2),
      c.impressions,
      c.clicks,
      c.leadsCount,
      c.conversionsCount,
      (c.attributedRevenuePaise / 100).toFixed(2),
      c.cplPaise !== null ? (c.cplPaise / 100).toFixed(2) : 'N/A',
      computeCostPerAcquisitionPaise(c.actualSpendPaise, c.conversionsCount) !== null
        ? (
            (computeCostPerAcquisitionPaise(c.actualSpendPaise, c.conversionsCount) ??
              0) / 100
          ).toFixed(2)
        : 'N/A',
      c.roasRatio !== null ? c.roasRatio.toFixed(2) : 'N/A',
      c.roiPct !== null ? c.roiPct.toFixed(2) : 'N/A',
    ])
  );
  return {
    filename: `marketing-${report.reportType.toLowerCase()}-${stamp}.csv`,
    content,
  };
}
