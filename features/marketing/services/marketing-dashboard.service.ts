import { todayYmdLocal } from '@/lib/domain-helpers';
import {
  computeBudgetUtilizationPct,
  computeConversionRatePct,
  computeCostPerAcquisitionPaise,
  computeCostPerLeadPaise,
  computeRoasRatio,
  computeRoiPct,
  decimalToPaise,
} from '../lib/formulas';
import { evaluateGoogleAdsReadiness } from '../lib/google-ads/client';
import { evaluateMetaAdsReadiness } from '../lib/meta-ads/client';
import { evaluateSalesCrmReadiness } from '../lib/crm-connector/client';
import {
  findMarketingActivityLogs,
  findMarketingAttributions,
  findMarketingCampaigns,
  findMarketingMetricsForWorkspace,
  findMarketingPlatformAccounts,
  isMarketingTableMissingError,
  type RawCampaignQueryRow,
} from '../repositories/marketing.repository';
import type {
  MarketingAttributionDTO,
  MarketingCampaignDTO,
  MarketingOverviewDataDTO,
  MarketingPlatformComparisonDTO,
  MarketingPlatformType,
  MarketingPortalContextDTO,
  MarketingTrendPointDTO,
} from '../types';

export function buildEnrichedCampaigns(params: {
  campaigns: RawCampaignQueryRow[];
  metrics: Awaited<ReturnType<typeof findMarketingMetricsForWorkspace>>;
  attributions: MarketingAttributionDTO[];
}): MarketingCampaignDTO[] {
  const metricAgg = new Map<
    string,
    {
      impressions: number;
      reach: number;
      clicks: number;
      spendPaise: number;
      leads: number;
      conversions: number;
      revenuePaise: number;
    }
  >();

  for (const m of params.metrics) {
    const cur = metricAgg.get(m.campaignId) ?? {
      impressions: 0,
      reach: 0,
      clicks: 0,
      spendPaise: 0,
      leads: 0,
      conversions: 0,
      revenuePaise: 0,
    };
    cur.impressions += m.impressions;
    cur.reach += m.reach;
    cur.clicks += m.clicks;
    cur.spendPaise += decimalToPaise(m.spendAmount);
    cur.leads += m.leadsCount;
    cur.conversions += m.conversionsCount;
    cur.revenuePaise += decimalToPaise(m.revenueAmount);
    metricAgg.set(m.campaignId, cur);
  }

  const attrAgg = new Map<
    string,
    {
      total: number;
      qualified: number;
      converted: number;
      revenuePaise: number;
    }
  >();

  for (const a of params.attributions) {
    if (!a.campaignId) continue;
    const cur = attrAgg.get(a.campaignId) ?? {
      total: 0,
      qualified: 0,
      converted: 0,
      revenuePaise: 0,
    };
    cur.total += 1;
    if (a.leadStage === 'QUALIFIED') cur.qualified += 1;
    if (a.leadStage === 'CONVERTED') cur.converted += 1;
    cur.revenuePaise += a.attributedRevenuePaise;
    attrAgg.set(a.campaignId, cur);
  }

  return params.campaigns.map((c) => {
    const m = metricAgg.get(c.id) ?? {
      impressions: 0,
      reach: 0,
      clicks: 0,
      spendPaise: 0,
      leads: 0,
      conversions: 0,
      revenuePaise: 0,
    };
    const attr = attrAgg.get(c.id);
    const budgetPaise = decimalToPaise(c.budgetAmount);
    const leadsCount = Math.max(m.leads, attr?.total ?? 0);
    const conversionsCount = Math.max(m.conversions, attr?.converted ?? 0);
    const attributedRevenuePaise =
      attr && attr.revenuePaise > 0 ? attr.revenuePaise : m.revenuePaise;

    return {
      id: c.id,
      workspaceId: c.workspaceId,
      code: c.code,
      name: c.name,
      description: c.description,
      platform: c.platform,
      objective: c.objective,
      status: c.status,
      externalCampaignId: c.externalCampaignId,
      platformAccountId: c.platformAccountId,
      platformAccountName: c.platformAccount?.accountName ?? null,
      budgetPaise,
      currency: c.currency,
      startDate: c.startDate,
      endDate: c.endDate,
      targetAudience: c.targetAudience,
      landingPageUrl: c.landingPageUrl,
      utmSource: c.utmSource,
      utmMedium: c.utmMedium,
      utmCampaign: c.utmCampaign,
      utmTerm: c.utmTerm,
      utmContent: c.utmContent,
      managerId: c.managerId,
      managerName: c.manager?.name ?? null,
      notes: c.notes,
      createdAt: c.createdAt.toISOString(),
      updatedAt: c.updatedAt.toISOString(),
      impressions: m.impressions,
      reach: m.reach,
      clicks: m.clicks,
      actualSpendPaise: m.spendPaise,
      leadsCount,
      qualifiedLeadsCount: attr?.qualified ?? 0,
      conversionsCount,
      attributedRevenuePaise,
      budgetUtilizationPct: computeBudgetUtilizationPct(m.spendPaise, budgetPaise),
      cplPaise: computeCostPerLeadPaise(m.spendPaise, leadsCount),
      cpaPaise: computeCostPerAcquisitionPaise(m.spendPaise, conversionsCount),
      conversionRatePct: computeConversionRatePct(conversionsCount, leadsCount),
      roasRatio: computeRoasRatio(attributedRevenuePaise, m.spendPaise),
      roiPct: computeRoiPct(attributedRevenuePaise, m.spendPaise),
    };
  });
}

function defaultDateWindow() {
  const to = todayYmdLocal();
  const d = new Date(`${to}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 29);
  const from = d.toISOString().slice(0, 10);
  return { from, to };
}

export async function getMarketingOverviewData(
  context: MarketingPortalContextDTO,
  query: {
    dateFrom?: string;
    dateTo?: string;
    platform?: MarketingPlatformType | 'ALL';
  }
): Promise<MarketingOverviewDataDTO> {
  const defaults = defaultDateWindow();
  const dateFrom = query.dateFrom || defaults.from;
  const dateTo = query.dateTo || defaults.to;
  const platformFilter = query.platform || 'ALL';

  try {
    const [campaigns, metrics, attributions, accounts, activities] =
      await Promise.all([
        findMarketingCampaigns({
          workspaceId: context.workspaceId,
          platform: platformFilter,
        }),
        findMarketingMetricsForWorkspace({
          workspaceId: context.workspaceId,
          dateFrom,
          dateTo,
        }),
        findMarketingAttributions({
          workspaceId: context.workspaceId,
          attributionModel: 'LAST_TOUCH',
          dateFrom,
          dateTo,
        }),
        findMarketingPlatformAccounts({
          workspaceId: context.workspaceId,
        }),
        findMarketingActivityLogs({
          workspaceId: context.workspaceId,
          limit: 12,
        }),
      ]);

    const campaignIds = new Set(campaigns.map((c) => c.id));
    const filteredMetrics =
      platformFilter === 'ALL'
        ? metrics
        : metrics.filter((m) => campaignIds.has(m.campaignId));
    const filteredAttributions =
      platformFilter === 'ALL'
        ? attributions
        : attributions.filter(
            (a) => a.campaignId !== null && campaignIds.has(a.campaignId)
          );

    const enriched = buildEnrichedCampaigns({
      campaigns,
      metrics: filteredMetrics,
      attributions: filteredAttributions,
    });

    const totalAdSpendPaise = enriched.reduce(
      (s, c) => s + c.actualSpendPaise,
      0
    );
    const totalImpressions = enriched.reduce((s, c) => s + c.impressions, 0);
    const totalReach = enriched.reduce((s, c) => s + c.reach, 0);
    const totalClicks = enriched.reduce((s, c) => s + c.clicks, 0);
    const totalBudgetPaise = enriched.reduce((s, c) => s + c.budgetPaise, 0);

    const unattributedLeads = attributions.filter((a) => !a.campaignId).length;
    const newLeads = filteredAttributions.filter(
      (a) => a.leadStage === 'NEW'
    ).length;
    const qualifiedLeads = filteredAttributions.filter(
      (a) => a.leadStage === 'QUALIFIED'
    ).length;
    const convertedLeads = filteredAttributions.filter(
      (a) => a.leadStage === 'CONVERTED'
    ).length;
    const lostLeads = filteredAttributions.filter(
      (a) => a.leadStage === 'LOST'
    ).length;

    const totalLeads = enriched.reduce((s, c) => s + c.leadsCount, 0);
    const totalConversions = enriched.reduce(
      (s, c) => s + c.conversionsCount,
      0
    );
    const attributedRevenuePaise = enriched.reduce(
      (s, c) => s + c.attributedRevenuePaise,
      0
    );

    // Trend map by date
    const trendByDate = new Map<string, MarketingTrendPointDTO>();
    for (const m of filteredMetrics) {
      const point = trendByDate.get(m.metricDate) ?? {
        date: m.metricDate,
        spendPaise: 0,
        impressions: 0,
        clicks: 0,
        leads: 0,
        conversions: 0,
        revenuePaise: 0,
      };
      point.spendPaise += decimalToPaise(m.spendAmount);
      point.impressions += m.impressions;
      point.clicks += m.clicks;
      point.leads += m.leadsCount;
      point.conversions += m.conversionsCount;
      point.revenuePaise += decimalToPaise(m.revenueAmount);
      trendByDate.set(m.metricDate, point);
    }
    const trends = Array.from(trendByDate.values()).sort((a, b) =>
      a.date.localeCompare(b.date)
    );

    // Platform comparisons
    const byPlatform = new Map<
      MarketingPlatformType,
      MarketingPlatformComparisonDTO
    >();
    for (const c of enriched) {
      const cur = byPlatform.get(c.platform) ?? {
        platform: c.platform,
        campaignCount: 0,
        plannedBudgetPaise: 0,
        actualSpendPaise: 0,
        impressions: 0,
        clicks: 0,
        leadsCount: 0,
        conversionsCount: 0,
        attributedRevenuePaise: 0,
        cplPaise: null,
        cpaPaise: null,
        roasRatio: null,
        roiPct: null,
      };
      cur.campaignCount += 1;
      cur.plannedBudgetPaise += c.budgetPaise;
      cur.actualSpendPaise += c.actualSpendPaise;
      cur.impressions += c.impressions;
      cur.clicks += c.clicks;
      cur.leadsCount += c.leadsCount;
      cur.conversionsCount += c.conversionsCount;
      cur.attributedRevenuePaise += c.attributedRevenuePaise;
      byPlatform.set(c.platform, cur);
    }

    const platformBreakdown = Array.from(byPlatform.values()).map((row) => ({
      ...row,
      cplPaise: computeCostPerLeadPaise(row.actualSpendPaise, row.leadsCount),
      cpaPaise: computeCostPerAcquisitionPaise(
        row.actualSpendPaise,
        row.conversionsCount
      ),
      roasRatio: computeRoasRatio(
        row.attributedRevenuePaise,
        row.actualSpendPaise
      ),
      roiPct: computeRoiPct(row.attributedRevenuePaise, row.actualSpendPaise),
    }));

    const topCampaigns = [...enriched]
      .sort(
        (a, b) =>
          b.attributedRevenuePaise - a.attributedRevenuePaise ||
          b.conversionsCount - a.conversionsCount ||
          b.leadsCount - a.leadsCount
      )
      .slice(0, 5);

    const attentionCampaigns: Array<{
      campaign: MarketingCampaignDTO;
      reason: string;
    }> = [];
    for (const c of enriched) {
      if (c.status === 'ACTIVE' && c.budgetUtilizationPct !== null && c.budgetUtilizationPct >= 90) {
        attentionCampaigns.push({
          campaign: c,
          reason: `Budget utilization at ${c.budgetUtilizationPct}%`,
        });
      } else if (
        c.status === 'ACTIVE' &&
        c.actualSpendPaise > 0 &&
        c.leadsCount === 0
      ) {
        attentionCampaigns.push({
          campaign: c,
          reason: 'Active spend recorded with zero attributed leads',
        });
      } else if (c.status === 'ACTIVE' && c.endDate && c.endDate < dateTo) {
        attentionCampaigns.push({
          campaign: c,
          reason: `Campaign end date (${c.endDate}) has passed while still Active`,
        });
      }
    }

    const googleConnected = accounts.filter(
      (a) => a.platform === 'GOOGLE_ADS' && a.status === 'CONNECTED'
    ).length;
    const metaConnected = accounts.filter(
      (a) => a.platform === 'META_ADS' && a.status === 'CONNECTED'
    ).length;
    const crmLinkedCount = attributions.filter(
      (a) => Boolean(a.externalLeadId || a.crmDealId)
    ).length;

    return {
      context,
      dateFrom,
      dateTo,
      platformFilter,
      kpis: {
        totalCampaigns: enriched.length,
        activeCampaigns: enriched.filter((c) => c.status === 'ACTIVE').length,
        pausedCampaigns: enriched.filter((c) => c.status === 'PAUSED').length,
        totalBudgetPaise,
        totalAdSpendPaise,
        totalImpressions,
        totalReach,
        totalClicks,
        totalLeads,
        newLeads,
        qualifiedLeads,
        convertedLeads,
        lostLeads,
        unattributedLeads,
        totalConversions,
        attributedRevenuePaise,
        cplPaise: computeCostPerLeadPaise(totalAdSpendPaise, totalLeads),
        cpaPaise: computeCostPerAcquisitionPaise(
          totalAdSpendPaise,
          totalConversions
        ),
        conversionRatePct: computeConversionRatePct(
          totalConversions,
          totalLeads
        ),
        roasRatio: computeRoasRatio(attributedRevenuePaise, totalAdSpendPaise),
        roiPct: computeRoiPct(attributedRevenuePaise, totalAdSpendPaise),
      },
      trends,
      platformBreakdown,
      topCampaigns,
      attentionCampaigns: attentionCampaigns.slice(0, 5),
      recentActivities: activities,
      readiness: [
        evaluateGoogleAdsReadiness(googleConnected),
        evaluateMetaAdsReadiness(metaConnected),
        evaluateSalesCrmReadiness(crmLinkedCount),
      ],
    };
  } catch (err) {
    if (!isMarketingTableMissingError(err)) {
      throw err;
    }
    return {
      context: { ...context, schemaPendingSync: true },
      dateFrom,
      dateTo,
      platformFilter,
      kpis: {
        totalCampaigns: 0,
        activeCampaigns: 0,
        pausedCampaigns: 0,
        totalBudgetPaise: 0,
        totalAdSpendPaise: 0,
        totalImpressions: 0,
        totalReach: 0,
        totalClicks: 0,
        totalLeads: 0,
        newLeads: 0,
        qualifiedLeads: 0,
        convertedLeads: 0,
        lostLeads: 0,
        unattributedLeads: 0,
        totalConversions: 0,
        attributedRevenuePaise: 0,
        cplPaise: null,
        cpaPaise: null,
        conversionRatePct: null,
        roasRatio: null,
        roiPct: null,
      },
      trends: [],
      platformBreakdown: [],
      topCampaigns: [],
      attentionCampaigns: [],
      recentActivities: [],
      readiness: [
        evaluateGoogleAdsReadiness(0),
        evaluateMetaAdsReadiness(0),
        evaluateSalesCrmReadiness(0),
      ],
    };
  }
}
