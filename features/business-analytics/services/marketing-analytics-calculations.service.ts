import type {
  AnalyticsDateRange,
  MarketingAnalyticsDTO,
  MarketingCampaignRowDTO,
  MarketingPlatformBreakdownDTO,
  MarketingSpendTrendPointDTO,
  OperationsTrendGranularity,
  Phase3KpiCardDTO,
  PlatformIntegrationReadinessDTO,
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
  enumerateMonthKeys,
} from './executive-calculations.service';

export interface RawMarketingCampaignRow {
  id: string;
  code: string;
  name: string;
  platform: string; // META_ADS | GOOGLE_ADS | LINKEDIN | WHATSAPP | EMAIL | OTHER
  status: string; // ACTIVE | PAUSED | COMPLETED | DRAFT
  startDate: string;
  endDate: string | null;
}

export interface RawMarketingSpendRow {
  id: string;
  campaignId: string;
  isoDate: string;
  spendPaise: number;
}

export interface RawMarketingLeadRow {
  id: string;
  campaignId: string | null; // Must be non-null for campaign attribution
  isoDate: string;
  convertedClientId: string | null;
}

export interface RawMarketingAttributionRow {
  campaignId: string;
  clientId: string;
  attributedRevenuePaise: number;
  attributedIsoDate: string;
}

export const MARKETING_ATTRIBUTION_POLICY_NOTE =
  'Strict Attribution Policy: Revenue, CAC, ROAS, and ROI attribute ONLY through explicit campaignId links stored on Lead and Attribution records. Revenue is never inferred from DriveClient creation timestamps. CPL, CAC, ROAS, and ROI return Unavailable whenever spend or denominator counts equal zero or when source tables are unimplemented.';

const MARKETING_REQUIRED_PRISMA_COMPONENTS: Array<{
  component: string;
  purpose: string;
  requiredSchemaOrEnv: string;
}> = [
  {
    component: 'MarketingCampaign Model',
    purpose: 'Track campaign lifecycle, platform, budget & run dates.',
    requiredSchemaOrEnv:
      'prisma model MarketingCampaign (id, workspaceId, code, name, platform, status, startDate, endDate)',
  },
  {
    component: 'MarketingAdSpend Model',
    purpose: 'Store daily verified spend in minor currency units (paise).',
    requiredSchemaOrEnv:
      'prisma model MarketingAdSpend (id, workspaceId, campaignId, spendDate, amountPaise)',
  },
  {
    component: 'CrmLead & UTM Capture',
    purpose: 'Link inbound leads & converted DriveClients to campaignId.',
    requiredSchemaOrEnv:
      'prisma model CrmLead (id, workspaceId, campaignId, source, status, convertedClientId, createdAt)',
  },
  {
    component: 'Ad Platform Sync Connectors',
    purpose: 'Sync spend/impressions securely on the server without client secrets.',
    requiredSchemaOrEnv:
      'META_ADS_ACCESS_TOKEN, META_AD_ACCOUNT_ID, GOOGLE_ADS_DEVELOPER_TOKEN, GOOGLE_ADS_CUSTOMER_ID, GA4_PROPERTY_ID',
  },
];

function getMondayStartIso(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const day = dt.getUTCDay();
  const offset = day === 0 ? -6 : 1 - day;
  dt.setUTCDate(dt.getUTCDate() + offset);
  return dt.toISOString().slice(0, 10);
}

function buildBuckets(
  startDate: string,
  endDate: string,
  granularity: OperationsTrendGranularity
): Array<{ bucketKey: string; bucketLabel: string }> {
  if (granularity === 'MONTHLY') {
    return enumerateMonthKeys(startDate, endDate).map((mk) => ({
      bucketKey: mk,
      bucketLabel: formatIsoMonthLabel(mk),
    }));
  }
  if (granularity === 'WEEKLY') {
    const out: Array<{ bucketKey: string; bucketLabel: string }> = [];
    let cur = getMondayStartIso(startDate);
    let safety = 0;
    while (cur <= endDate && safety < 260) {
      out.push({ bucketKey: cur, bucketLabel: `Wk ${cur.slice(5)}` });
      cur = addDaysToIsoDate(cur, 7);
      safety += 1;
    }
    return out;
  }
  const out: Array<{ bucketKey: string; bucketLabel: string }> = [];
  let cur = startDate;
  let safety = 0;
  while (cur <= endDate && safety < 366) {
    out.push({ bucketKey: cur, bucketLabel: cur.slice(5) });
    cur = addDaysToIsoDate(cur, 1);
    safety += 1;
  }
  return out;
}

function bucketKeyForIso(
  isoDate: string,
  granularity: OperationsTrendGranularity
): string {
  if (granularity === 'MONTHLY') return isoDate.slice(0, 7);
  if (granularity === 'WEEKLY') return getMondayStartIso(isoDate);
  return isoDate;
}

export function computeMarketingAnalytics(params: {
  dataSourceImplemented: boolean;
  campaigns: RawMarketingCampaignRow[];
  spends: RawMarketingSpendRow[];
  leads: RawMarketingLeadRow[];
  attributions: RawMarketingAttributionRow[];
  integrations: PlatformIntegrationReadinessDTO[];
  dateRange: AnalyticsDateRange;
  granularity: OperationsTrendGranularity;
  currency: string;
  hasFinancePortalAccess: boolean;
  canExportReports: boolean;
}): MarketingAnalyticsDTO {
  const {
    dataSourceImplemented,
    campaigns,
    spends,
    leads,
    attributions,
    integrations,
    dateRange,
    granularity,
    currency,
    hasFinancePortalAccess,
    canExportReports,
  } = params;

  if (!dataSourceImplemented) {
    const unavailableReason =
      'Not Available — Marketing data source not implemented';
    const unavailableIds: Array<{
      id: string;
      label: string;
      unit: Phase3KpiCardDTO['unit'];
      description: string;
    }> = [
      {
        id: 'total_campaigns',
        label: 'Total Campaigns',
        unit: 'COUNT',
        description: 'Requires MarketingCampaign Prisma model.',
      },
      {
        id: 'active_campaigns',
        label: 'Active Campaigns',
        unit: 'COUNT',
        description: 'Requires MarketingCampaign Prisma model.',
      },
      {
        id: 'total_ad_spend',
        label: 'Total Advertising Spend',
        unit: 'CURRENCY',
        description: 'Requires MarketingAdSpend & Ad Platform sync.',
      },
      {
        id: 'leads_generated',
        label: 'Leads Generated',
        unit: 'COUNT',
        description: 'Requires CrmLead / attribution model.',
      },
      {
        id: 'cost_per_lead',
        label: 'Cost Per Lead (CPL)',
        unit: 'CURRENCY',
        description: 'Total Ad Spend ÷ Leads Generated.',
      },
      {
        id: 'client_acquisition_cost',
        label: 'Client Acquisition Cost (CAC)',
        unit: 'CURRENCY',
        description: 'Total Ad Spend ÷ Attributed Converted Clients.',
      },
      {
        id: 'attributed_revenue',
        label: 'Marketing Attributed Revenue',
        unit: 'CURRENCY',
        description: 'Requires explicit campaignId attribution + Finance.',
      },
      {
        id: 'roas_ratio',
        label: 'Return on Ad Spend (ROAS)',
        unit: 'COUNT',
        description: 'Attributed Revenue ÷ Advertising Spend.',
      },
      {
        id: 'campaign_conversion_rate',
        label: 'Lead Conversion Rate',
        unit: 'PERCENT',
        description: '(Converted Clients ÷ Leads) × 100.',
      },
      {
        id: 'campaign_roi_percent',
        label: 'Campaign ROI',
        unit: 'PERCENT',
        description: '((Attributed Revenue − Spend) ÷ Spend) × 100.',
      },
    ];

    return {
      dateRange,
      granularity,
      currency,
      generatedAt: new Date().toISOString(),
      dataAvailable: false,
      unavailableReason,
      hasFinancePortalAccess,
      canExportReports,
      kpis: unavailableIds.map((def) => ({
        id: def.id,
        label: def.label,
        value: null,
        unit: def.unit,
        formattedValue: 'Not Available',
        comparison: null,
        previousFormattedValue: null,
        description: def.description,
        status: 'UNAVAILABLE',
        statusNote: unavailableReason,
      })),
      campaignStatusDistribution: [],
      platformBreakdown: [],
      spendTrend: [],
      campaigns: [],
      integrations,
      requiredModelsAndIntegrations: MARKETING_REQUIRED_PRISMA_COMPONENTS,
      attributionPolicyNote: MARKETING_ATTRIBUTION_POLICY_NOTE,
    };
  }

  // Real computation path when campaign/spend/lead models exist
  const campaignSet = new Set(campaigns.map((c) => c.id));
  const inRange = (d: string) =>
    d >= dateRange.startDate && d <= dateRange.endDate;
  const inPrevRange = (d: string) =>
    Boolean(
      dateRange.comparePreviousPeriod &&
        dateRange.previousStartDate &&
        dateRange.previousEndDate &&
        d >= dateRange.previousStartDate &&
        d <= dateRange.previousEndDate
    );

  const spendByCampaign = new Map<string, number>();
  let totalSpendPaise = 0;
  let prevSpendPaise = 0;

  for (const s of spends) {
    if (!campaignSet.has(s.campaignId)) continue;
    if (inRange(s.isoDate)) {
      totalSpendPaise += s.spendPaise;
      spendByCampaign.set(
        s.campaignId,
        (spendByCampaign.get(s.campaignId) ?? 0) + s.spendPaise
      );
    } else if (inPrevRange(s.isoDate)) {
      prevSpendPaise += s.spendPaise;
    }
  }

  const leadsByCampaign = new Map<string, number>();
  const convertedSetAll = new Set<string>();
  const convertedByCampaign = new Map<string, Set<string>>();
  let totalLeads = 0;
  let prevLeads = 0;

  // Attribution rule: leads WITHOUT a campaignId are NOT credited to campaigns
  for (const l of leads) {
    if (!l.campaignId || !campaignSet.has(l.campaignId)) continue;
    if (inRange(l.isoDate)) {
      totalLeads += 1;
      leadsByCampaign.set(
        l.campaignId,
        (leadsByCampaign.get(l.campaignId) ?? 0) + 1
      );
      if (l.convertedClientId) {
        convertedSetAll.add(l.convertedClientId);
        const set = convertedByCampaign.get(l.campaignId) ?? new Set<string>();
        set.add(l.convertedClientId);
        convertedByCampaign.set(l.campaignId, set);
      }
    } else if (inPrevRange(l.isoDate)) {
      prevLeads += 1;
    }
  }

  const revByCampaign = new Map<string, number>();
  let totalAttributedRevPaise = 0;
  for (const attr of attributions) {
    if (!campaignSet.has(attr.campaignId)) continue;
    if (!inRange(attr.attributedIsoDate)) continue;
    totalAttributedRevPaise += attr.attributedRevenuePaise;
    revByCampaign.set(
      attr.campaignId,
      (revByCampaign.get(attr.campaignId) ?? 0) + attr.attributedRevenuePaise
    );
  }

  const totalConverted = convertedSetAll.size;
  const cplPaise =
    totalLeads > 0 ? Math.round(totalSpendPaise / totalLeads) : null;
  const cacPaise =
    totalConverted > 0 ? Math.round(totalSpendPaise / totalConverted) : null;
  const conversionRatePercent =
    totalLeads > 0
      ? Math.round((totalConverted / totalLeads) * 1000) / 10
      : null;

  const attributedRevenueVisible = hasFinancePortalAccess
    ? totalAttributedRevPaise
    : null;
  const roasRatio =
    hasFinancePortalAccess && totalSpendPaise > 0
      ? Math.round((totalAttributedRevPaise / totalSpendPaise) * 100) / 100
      : null;
  const roiPercent =
    hasFinancePortalAccess && totalSpendPaise > 0
      ? Math.round(
          ((totalAttributedRevPaise - totalSpendPaise) / totalSpendPaise) *
            1000
        ) / 10
      : null;

  const activeCampaignsCount = campaigns.filter(
    (c) => c.status === 'ACTIVE'
  ).length;

  const kpis: Phase3KpiCardDTO[] = [
    {
      id: 'total_campaigns',
      label: 'Total Campaigns',
      value: campaigns.length,
      unit: 'COUNT',
      formattedValue: formatIntegerCount(campaigns.length),
      comparison: null,
      previousFormattedValue: null,
      description: 'Marketing campaigns configured in workspace.',
      status: 'AVAILABLE',
    },
    {
      id: 'active_campaigns',
      label: 'Active Campaigns',
      value: activeCampaignsCount,
      unit: 'COUNT',
      formattedValue: formatIntegerCount(activeCampaignsCount),
      comparison: null,
      previousFormattedValue: null,
      description: 'Campaigns currently running.',
      status: 'AVAILABLE',
    },
    {
      id: 'total_ad_spend',
      label: 'Total Advertising Spend',
      value: totalSpendPaise,
      unit: 'CURRENCY',
      formattedValue: formatInrCurrencyPaise(totalSpendPaise, currency),
      comparison: dateRange.comparePreviousPeriod
        ? computeComparison(totalSpendPaise, prevSpendPaise, false)
        : null,
      previousFormattedValue: dateRange.comparePreviousPeriod
        ? formatInrCurrencyPaise(prevSpendPaise, currency)
        : null,
      description: 'Sum of MarketingAdSpend inside selected period.',
      status: 'AVAILABLE',
    },
    {
      id: 'leads_generated',
      label: 'Leads Generated',
      value: totalLeads,
      unit: 'COUNT',
      formattedValue: formatIntegerCount(totalLeads),
      comparison: dateRange.comparePreviousPeriod
        ? computeComparison(totalLeads, prevLeads, true)
        : null,
      previousFormattedValue: dateRange.comparePreviousPeriod
        ? formatIntegerCount(prevLeads)
        : null,
      description: 'Campaign-linked leads captured in selected period.',
      status: 'AVAILABLE',
    },
    {
      id: 'cost_per_lead',
      label: 'Cost Per Lead (CPL)',
      value: cplPaise,
      unit: 'CURRENCY',
      formattedValue:
        cplPaise !== null
          ? formatInrCurrencyPaise(cplPaise, currency)
          : 'Unavailable',
      comparison: null,
      previousFormattedValue: null,
      description: 'Total Ad Spend ÷ Leads Generated.',
      status: cplPaise !== null ? 'AVAILABLE' : 'UNAVAILABLE',
    },
    {
      id: 'client_acquisition_cost',
      label: 'Client Acquisition Cost (CAC)',
      value: cacPaise,
      unit: 'CURRENCY',
      formattedValue:
        cacPaise !== null
          ? formatInrCurrencyPaise(cacPaise, currency)
          : 'Unavailable',
      comparison: null,
      previousFormattedValue: null,
      description: 'Total Ad Spend ÷ Campaign-converted clients.',
      status: cacPaise !== null ? 'AVAILABLE' : 'UNAVAILABLE',
    },
    {
      id: 'attributed_revenue',
      label: 'Attributed Revenue',
      value: attributedRevenueVisible,
      unit: 'CURRENCY',
      formattedValue:
        attributedRevenueVisible !== null
          ? formatInrCurrencyPaise(attributedRevenueVisible, currency)
          : hasFinancePortalAccess
            ? 'Unavailable'
            : 'Restricted',
      comparison: null,
      previousFormattedValue: null,
      description: 'Finance revenue with explicit campaignId attribution.',
      status: hasFinancePortalAccess ? 'AVAILABLE' : 'UNAVAILABLE',
      statusNote: hasFinancePortalAccess ? undefined : 'Finance access required',
    },
    {
      id: 'roas_ratio',
      label: 'Return on Ad Spend (ROAS)',
      value: roasRatio,
      unit: 'COUNT',
      formattedValue:
        roasRatio !== null
          ? `${roasRatio.toFixed(2)}x`
          : hasFinancePortalAccess
            ? 'Unavailable'
            : 'Restricted',
      comparison: null,
      previousFormattedValue: null,
      description: 'Attributed Revenue ÷ Advertising Spend.',
      status:
        hasFinancePortalAccess && roasRatio !== null ? 'AVAILABLE' : 'UNAVAILABLE',
      statusNote: hasFinancePortalAccess ? undefined : 'Finance access required',
    },
    {
      id: 'campaign_conversion_rate',
      label: 'Lead Conversion Rate',
      value: conversionRatePercent,
      unit: 'PERCENT',
      formattedValue:
        conversionRatePercent !== null
          ? formatPercentValue(conversionRatePercent)
          : 'Unavailable',
      comparison: null,
      previousFormattedValue: null,
      description: '(Converted Clients ÷ Campaign Leads) × 100.',
      status: conversionRatePercent !== null ? 'AVAILABLE' : 'UNAVAILABLE',
    },
    {
      id: 'campaign_roi_percent',
      label: 'Campaign ROI',
      value: roiPercent,
      unit: 'PERCENT',
      formattedValue:
        roiPercent !== null
          ? formatPercentValue(roiPercent)
          : hasFinancePortalAccess
            ? 'Unavailable'
            : 'Restricted',
      comparison: null,
      previousFormattedValue: null,
      description: '((Attributed Revenue − Spend) ÷ Spend) × 100.',
      status:
        hasFinancePortalAccess && roiPercent !== null
          ? 'AVAILABLE'
          : 'UNAVAILABLE',
      statusNote: hasFinancePortalAccess ? undefined : 'Finance access required',
    },
  ];

  // Campaign rows
  const campaignRows: MarketingCampaignRowDTO[] = campaigns
    .map((c) => {
      const spend = spendByCampaign.get(c.id) ?? 0;
      const lCount = leadsByCampaign.get(c.id) ?? 0;
      const convCount = convertedByCampaign.get(c.id)?.size ?? 0;
      const attrRev = revByCampaign.get(c.id) ?? 0;
      const revVisible = hasFinancePortalAccess ? attrRev : null;

      return {
        campaignId: c.id,
        campaignCode: c.code,
        campaignName: c.name,
        platform: c.platform,
        status: c.status,
        spendPaise: spend,
        leadsGenerated: lCount,
        convertedClients: convCount,
        attributedRevenuePaise: revVisible,
        cplPaise: lCount > 0 ? Math.round(spend / lCount) : null,
        cacPaise: convCount > 0 ? Math.round(spend / convCount) : null,
        roasRatio:
          hasFinancePortalAccess && spend > 0
            ? Math.round((attrRev / spend) * 100) / 100
            : null,
        roiPercent:
          hasFinancePortalAccess && spend > 0
            ? Math.round(((attrRev - spend) / spend) * 1000) / 10
            : null,
        conversionRatePercent:
          lCount > 0 ? Math.round((convCount / lCount) * 1000) / 10 : null,
      };
    })
    .sort((a, b) => b.spendPaise - a.spendPaise);

  // Platform breakdown
  const platMap = new Map<
    string,
    {
      count: number;
      spend: number;
      leads: number;
      converted: number;
      rev: number;
    }
  >();
  for (const row of campaignRows) {
    const p = platMap.get(row.platform) ?? {
      count: 0,
      spend: 0,
      leads: 0,
      converted: 0,
      rev: 0,
    };
    p.count += 1;
    p.spend += row.spendPaise;
    p.leads += row.leadsGenerated;
    p.converted += row.convertedClients;
    p.rev += row.attributedRevenuePaise ?? 0;
    platMap.set(row.platform, p);
  }
  const platformBreakdown: MarketingPlatformBreakdownDTO[] = Array.from(
    platMap.entries()
  )
    .map(([platform, p]) => ({
      platform,
      campaignCount: p.count,
      spendPaise: p.spend,
      leadsGenerated: p.leads,
      convertedClients: p.converted,
      attributedRevenuePaise: hasFinancePortalAccess ? p.rev : null,
      cplPaise: p.leads > 0 ? Math.round(p.spend / p.leads) : null,
      roasRatio:
        hasFinancePortalAccess && p.spend > 0
          ? Math.round((p.rev / p.spend) * 100) / 100
          : null,
    }))
    .sort((a, b) => b.spendPaise - a.spendPaise);

  // Status distribution
  const statusDefs: Array<{
    key: string;
    label: string;
    tone: StatusDistributionItemDTO['tone'];
  }> = [
    { key: 'ACTIVE', label: 'Active', tone: 'emerald' },
    { key: 'PAUSED', label: 'Paused', tone: 'amber' },
    { key: 'COMPLETED', label: 'Completed', tone: 'indigo' },
    { key: 'DRAFT', label: 'Draft', tone: 'slate' },
  ];
  const campaignStatusDistribution: StatusDistributionItemDTO[] =
    statusDefs.map((s) => {
      const count = campaigns.filter((c) => c.status === s.key).length;
      return {
        key: s.key,
        label: s.label,
        count,
        percent:
          campaigns.length > 0
            ? Math.round((count / campaigns.length) * 1000) / 10
            : 0,
        tone: s.tone,
      };
    });

  // Spend & Lead Trends
  const buckets = buildBuckets(
    dateRange.startDate,
    dateRange.endDate,
    granularity
  );
  const trendMap = new Map<string, MarketingSpendTrendPointDTO>(
    buckets.map((b) => [
      b.bucketKey,
      {
        bucketKey: b.bucketKey,
        bucketLabel: b.bucketLabel,
        spendPaise: 0,
        leadsGenerated: 0,
        convertedClients: 0,
        attributedRevenuePaise: hasFinancePortalAccess ? 0 : null,
      },
    ])
  );
  for (const s of spends) {
    if (!campaignSet.has(s.campaignId) || !inRange(s.isoDate)) continue;
    const pt = trendMap.get(bucketKeyForIso(s.isoDate, granularity));
    if (pt) pt.spendPaise += s.spendPaise;
  }
  for (const l of leads) {
    if (!l.campaignId || !campaignSet.has(l.campaignId) || !inRange(l.isoDate)) {
      continue;
    }
    const pt = trendMap.get(bucketKeyForIso(l.isoDate, granularity));
    if (pt) {
      pt.leadsGenerated += 1;
      if (l.convertedClientId) pt.convertedClients += 1;
    }
  }
  if (hasFinancePortalAccess) {
    for (const a of attributions) {
      if (!campaignSet.has(a.campaignId) || !inRange(a.attributedIsoDate)) {
        continue;
      }
      const pt = trendMap.get(
        bucketKeyForIso(a.attributedIsoDate, granularity)
      );
      if (pt) {
        pt.attributedRevenuePaise =
          (pt.attributedRevenuePaise ?? 0) + a.attributedRevenuePaise;
      }
    }
  }

  return {
    dateRange,
    granularity,
    currency,
    generatedAt: new Date().toISOString(),
    dataAvailable: true,
    unavailableReason: null,
    hasFinancePortalAccess,
    canExportReports,
    kpis,
    campaignStatusDistribution,
    platformBreakdown,
    spendTrend: Array.from(trendMap.values()),
    campaigns: campaignRows,
    integrations,
    requiredModelsAndIntegrations: MARKETING_REQUIRED_PRISMA_COMPONENTS,
    attributionPolicyNote: MARKETING_ATTRIBUTION_POLICY_NOTE,
  };
}
