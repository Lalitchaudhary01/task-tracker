import type {
  AnalyticsDateRange,
  PartnerAnalyticsDTO,
  PartnerCommissionRowDTO,
  PartnerDetailRowDTO,
  PartnerReferralRowDTO,
  PartnerTrendPointDTO,
  Phase3KpiCardDTO,
  StatusDistributionItemDTO,
} from '../types';
import {
  formatIntegerCount,
  formatInrCurrencyPaise,
  formatIsoMonthLabel,
  formatPercentValue,
} from '../utils';
import { enumerateMonthKeys } from './executive-calculations.service';

export interface RawPartnerRow {
  id: string;
  code: string;
  name: string;
  partnerType: string; // CA_FIRM | CONSULTANT | AFFILIATE | CHANNEL
  status: string; // ACTIVE | PENDING | INACTIVE
  joinedIsoDate: string;
}

export interface RawPartnerReferralRow {
  id: string;
  partnerId: string;
  referralDateIso: string;
  status: string; // PENDING | QUALIFIED | CONVERTED | LOST
  convertedClientId: string | null;
}

export interface RawPartnerRevenueLinkRow {
  partnerId: string;
  clientId: string;
  bookedPaise: number;
  collectedNetPaise: number;
  attributedIsoDate: string;
}

export interface RawPartnerCommissionRow {
  id: string;
  partnerId: string;
  status: string; // PENDING | APPROVED | PAID | CANCELLED
  amountPaise: number;
  earnedIsoDate: string;
  paidIsoDate: string | null;
}

export const PARTNER_ATTRIBUTION_POLICY_NOTE =
  'Strict Partner Attribution Policy: Revenue and commission payouts attribute ONLY through explicit partnerId links on PartnerReferral and PartnerCommission records. Client onboarding dates are never used to infer partner origin. Financial values and commission payouts require Finance authorization.';

const REQUIRED_PARTNER_MODELS: PartnerAnalyticsDTO['requiredFutureModels'] = [
  {
    modelName: 'Partner',
    purpose: 'Workspace partner directory, tier, agreement terms & status.',
    keyFields: ['id', 'workspaceId', 'code', 'name', 'partnerType', 'status', 'joinedAt'],
  },
  {
    modelName: 'PartnerReferral',
    purpose: 'Track inbound partner referrals and explicit DriveClient conversions.',
    keyFields: ['id', 'workspaceId', 'partnerId', 'status', 'convertedClientId', 'referredAt'],
  },
  {
    modelName: 'PartnerCommission',
    purpose: 'Track commission accruals linked to verified Finance collections & payout status.',
    keyFields: [
      'id',
      'workspaceId',
      'partnerId',
      'paymentScheduleId',
      'amount',
      'status (PENDING / APPROVED / PAID / CANCELLED)',
      'paidAt',
    ],
  },
];

export function computePartnerAnalytics(params: {
  dataSourceImplemented: boolean;
  partners: RawPartnerRow[];
  referrals: RawPartnerReferralRow[];
  revenueLinks: RawPartnerRevenueLinkRow[];
  commissions: RawPartnerCommissionRow[];
  dateRange: AnalyticsDateRange;
  currency: string;
  hasFinancePortalAccess: boolean;
  canExportReports: boolean;
}): PartnerAnalyticsDTO {
  const {
    dataSourceImplemented,
    partners,
    referrals,
    revenueLinks,
    commissions,
    dateRange,
    currency,
    hasFinancePortalAccess,
    canExportReports,
  } = params;

  if (!dataSourceImplemented) {
    const unavailableReason =
      'Not Available — Partner Management data source not implemented';
    const defs: Array<{
      id: string;
      label: string;
      unit: Phase3KpiCardDTO['unit'];
      description: string;
    }> = [
      {
        id: 'total_partners',
        label: 'Total Partners',
        unit: 'COUNT',
        description: 'Requires Partner Prisma model.',
      },
      {
        id: 'active_partners',
        label: 'Active Partners',
        unit: 'COUNT',
        description: 'Requires Partner Prisma model.',
      },
      {
        id: 'new_partners',
        label: 'New Partners (Period)',
        unit: 'COUNT',
        description: 'Requires Partner.joinedAt field.',
      },
      {
        id: 'referrals_generated',
        label: 'Referrals Generated',
        unit: 'COUNT',
        description: 'Requires PartnerReferral Prisma model.',
      },
      {
        id: 'partner_clients_acquired',
        label: 'Clients Acquired via Partners',
        unit: 'COUNT',
        description: 'Requires explicit PartnerReferral.convertedClientId.',
      },
      {
        id: 'partner_attributed_revenue',
        label: 'Partner-Attributed Revenue',
        unit: 'CURRENCY',
        description: 'Requires partner attribution + Finance access.',
      },
      {
        id: 'pending_commissions',
        label: 'Pending Commissions',
        unit: 'CURRENCY',
        description: 'Requires PartnerCommission Prisma model.',
      },
      {
        id: 'paid_commissions',
        label: 'Paid Commissions',
        unit: 'CURRENCY',
        description: 'Requires PartnerCommission Prisma model.',
      },
      {
        id: 'partner_conversion_rate',
        label: 'Partner Conversion Rate',
        unit: 'PERCENT',
        description: '(Converted Clients ÷ Referrals Generated) × 100.',
      },
    ];

    return {
      dateRange,
      currency,
      generatedAt: new Date().toISOString(),
      dataAvailable: false,
      unavailableReason,
      hasFinancePortalAccess,
      canExportReports,
      kpis: defs.map((d) => ({
        id: d.id,
        label: d.label,
        value: null,
        unit: d.unit,
        formattedValue: 'Not Available',
        comparison: null,
        previousFormattedValue: null,
        description: d.description,
        status: 'UNAVAILABLE',
        statusNote: unavailableReason,
      })),
      partnerStatusDistribution: [],
      commissionStatusDistribution: [],
      monthlyTrend: [],
      topPartnersByReferrals: [],
      topPartnersByRevenue: [],
      partners: [],
      referrals: [],
      commissions: [],
      requiredFutureModels: REQUIRED_PARTNER_MODELS,
      attributionPolicyNote: PARTNER_ATTRIBUTION_POLICY_NOTE,
    };
  }

  const inRange = (d: string) =>
    d >= dateRange.startDate && d <= dateRange.endDate;
  const partnerById = new Map(partners.map((p) => [p.id, p]));

  const activePartners = partners.filter((p) => p.status === 'ACTIVE').length;
  const newPartners = partners.filter((p) => inRange(p.joinedIsoDate)).length;

  const referralsByPartner = new Map<string, number>();
  const convertedByPartner = new Map<string, Set<string>>();
  const convertedClientsAll = new Set<string>();
  const bookedByClientAndPartner = new Map<string, number>();

  let totalReferrals = 0;
  const referralRows: PartnerReferralRowDTO[] = [];

  for (const r of referrals) {
    const partner = partnerById.get(r.partnerId);
    if (!partner || !inRange(r.referralDateIso)) continue;
    totalReferrals += 1;
    referralsByPartner.set(
      r.partnerId,
      (referralsByPartner.get(r.partnerId) ?? 0) + 1
    );
    if (r.status === 'CONVERTED' && r.convertedClientId) {
      convertedClientsAll.add(r.convertedClientId);
      const set = convertedByPartner.get(r.partnerId) ?? new Set<string>();
      set.add(r.convertedClientId);
      convertedByPartner.set(r.partnerId, set);
    }
  }

  const bookedByPartner = new Map<string, number>();
  const collectedByPartner = new Map<string, number>();
  let totalBookedPaise = 0;

  for (const link of revenueLinks) {
    if (!partnerById.has(link.partnerId) || !inRange(link.attributedIsoDate)) {
      continue;
    }
    totalBookedPaise += link.bookedPaise;
    bookedByPartner.set(
      link.partnerId,
      (bookedByPartner.get(link.partnerId) ?? 0) + link.bookedPaise
    );
    collectedByPartner.set(
      link.partnerId,
      (collectedByPartner.get(link.partnerId) ?? 0) + link.collectedNetPaise
    );
    const key = `${link.partnerId}::${link.clientId}`;
    bookedByClientAndPartner.set(
      key,
      (bookedByClientAndPartner.get(key) ?? 0) + link.bookedPaise
    );
  }

  for (const r of referrals) {
    const partner = partnerById.get(r.partnerId);
    if (!partner || !inRange(r.referralDateIso)) continue;
    const revPaise =
      hasFinancePortalAccess && r.convertedClientId
        ? bookedByClientAndPartner.get(`${r.partnerId}::${r.convertedClientId}`) ??
          0
        : null;
    referralRows.push({
      referralId: r.id,
      partnerId: r.partnerId,
      partnerName: partner.name,
      referralDateIso: r.referralDateIso,
      status: r.status,
      convertedClientId: r.convertedClientId,
      attributedBookedPaise: revPaise,
    });
  }

  const payableByPartner = new Map<string, number>();
  const paidByPartner = new Map<string, number>();
  let totalPendingCommissionPaise = 0;
  let totalPaidCommissionPaise = 0;

  const commissionRows: PartnerCommissionRowDTO[] = [];
  for (const c of commissions) {
    const partner = partnerById.get(c.partnerId);
    if (!partner) continue;
    if (c.status === 'PENDING' || c.status === 'APPROVED') {
      totalPendingCommissionPaise += c.amountPaise;
      payableByPartner.set(
        c.partnerId,
        (payableByPartner.get(c.partnerId) ?? 0) + c.amountPaise
      );
    } else if (c.status === 'PAID') {
      totalPaidCommissionPaise += c.amountPaise;
      paidByPartner.set(
        c.partnerId,
        (paidByPartner.get(c.partnerId) ?? 0) + c.amountPaise
      );
    }
    commissionRows.push({
      commissionId: c.id,
      partnerId: c.partnerId,
      partnerName: partner.name,
      status: c.status,
      amountPaise: hasFinancePortalAccess ? c.amountPaise : null,
      earnedIsoDate: c.earnedIsoDate,
      paidIsoDate: c.paidIsoDate,
    });
  }

  const convertedCount = convertedClientsAll.size;
  const conversionRatePercent =
    totalReferrals > 0
      ? Math.round((convertedCount / totalReferrals) * 1000) / 10
      : null;

  const kpis: Phase3KpiCardDTO[] = [
    {
      id: 'total_partners',
      label: 'Total Partners',
      value: partners.length,
      unit: 'COUNT',
      formattedValue: formatIntegerCount(partners.length),
      comparison: null,
      previousFormattedValue: null,
      description: 'Total registered partners in workspace.',
      status: 'AVAILABLE',
    },
    {
      id: 'active_partners',
      label: 'Active Partners',
      value: activePartners,
      unit: 'COUNT',
      formattedValue: formatIntegerCount(activePartners),
      comparison: null,
      previousFormattedValue: null,
      description: 'Partners in ACTIVE status.',
      status: 'AVAILABLE',
    },
    {
      id: 'new_partners',
      label: 'New Partners',
      value: newPartners,
      unit: 'COUNT',
      formattedValue: formatIntegerCount(newPartners),
      comparison: null,
      previousFormattedValue: null,
      description: 'Partners onboarded within selected date window.',
      status: 'AVAILABLE',
    },
    {
      id: 'referrals_generated',
      label: 'Referrals Generated',
      value: totalReferrals,
      unit: 'COUNT',
      formattedValue: formatIntegerCount(totalReferrals),
      comparison: null,
      previousFormattedValue: null,
      description: 'Partner referrals recorded inside period.',
      status: 'AVAILABLE',
    },
    {
      id: 'partner_clients_acquired',
      label: 'Clients Acquired (Partners)',
      value: convertedCount,
      unit: 'COUNT',
      formattedValue: formatIntegerCount(convertedCount),
      comparison: null,
      previousFormattedValue: null,
      description: 'Converted referral clients linked via partnerId.',
      status: 'AVAILABLE',
    },
    {
      id: 'partner_attributed_revenue',
      label: 'Partner-Attributed Revenue',
      value: hasFinancePortalAccess ? totalBookedPaise : null,
      unit: 'CURRENCY',
      formattedValue: hasFinancePortalAccess
        ? formatInrCurrencyPaise(totalBookedPaise, currency)
        : 'Restricted',
      comparison: null,
      previousFormattedValue: null,
      description: 'Booked revenue linked to partner-referred clients.',
      status: hasFinancePortalAccess ? 'AVAILABLE' : 'UNAVAILABLE',
      statusNote: hasFinancePortalAccess ? undefined : 'Finance access required',
    },
    {
      id: 'pending_commissions',
      label: 'Pending Commissions',
      value: hasFinancePortalAccess ? totalPendingCommissionPaise : null,
      unit: 'CURRENCY',
      formattedValue: hasFinancePortalAccess
        ? formatInrCurrencyPaise(totalPendingCommissionPaise, currency)
        : 'Restricted',
      comparison: null,
      previousFormattedValue: null,
      description: 'PENDING & APPROVED unpaid partner commissions.',
      status: hasFinancePortalAccess ? 'AVAILABLE' : 'UNAVAILABLE',
      statusNote: hasFinancePortalAccess ? undefined : 'Finance access required',
    },
    {
      id: 'paid_commissions',
      label: 'Paid Commissions',
      value: hasFinancePortalAccess ? totalPaidCommissionPaise : null,
      unit: 'CURRENCY',
      formattedValue: hasFinancePortalAccess
        ? formatInrCurrencyPaise(totalPaidCommissionPaise, currency)
        : 'Restricted',
      comparison: null,
      previousFormattedValue: null,
      description: 'Settled partner commissions in PAID status.',
      status: hasFinancePortalAccess ? 'AVAILABLE' : 'UNAVAILABLE',
      statusNote: hasFinancePortalAccess ? undefined : 'Finance access required',
    },
    {
      id: 'partner_conversion_rate',
      label: 'Partner Conversion Rate',
      value: conversionRatePercent,
      unit: 'PERCENT',
      formattedValue:
        conversionRatePercent !== null
          ? formatPercentValue(conversionRatePercent)
          : 'Unavailable',
      comparison: null,
      previousFormattedValue: null,
      description: '(Converted Clients ÷ Referrals Generated) × 100.',
      status: conversionRatePercent !== null ? 'AVAILABLE' : 'UNAVAILABLE',
    },
  ];

  const partnerRows: PartnerDetailRowDTO[] = partners.map((p) => {
    const refCount = referralsByPartner.get(p.id) ?? 0;
    const convCount = convertedByPartner.get(p.id)?.size ?? 0;
    return {
      partnerId: p.id,
      partnerCode: p.code,
      partnerName: p.name,
      partnerType: p.partnerType,
      status: p.status,
      referralCount: refCount,
      convertedClients: convCount,
      conversionRatePercent:
        refCount > 0 ? Math.round((convCount / refCount) * 1000) / 10 : null,
      bookedRevenuePaise: hasFinancePortalAccess
        ? bookedByPartner.get(p.id) ?? 0
        : null,
      collectedRevenuePaise: hasFinancePortalAccess
        ? collectedByPartner.get(p.id) ?? 0
        : null,
      commissionPayablePaise: hasFinancePortalAccess
        ? payableByPartner.get(p.id) ?? 0
        : null,
      commissionPaidPaise: hasFinancePortalAccess
        ? paidByPartner.get(p.id) ?? 0
        : null,
    };
  });

  const topPartnersByReferrals = [...partnerRows]
    .sort((a, b) => b.referralCount - a.referralCount)
    .slice(0, 10);
  const topPartnersByRevenue = hasFinancePortalAccess
    ? [...partnerRows]
        .sort(
          (a, b) => (b.bookedRevenuePaise ?? 0) - (a.bookedRevenuePaise ?? 0)
        )
        .slice(0, 10)
    : [];

  const partnerStatusDistribution: StatusDistributionItemDTO[] = (
    [
      { key: 'ACTIVE', label: 'Active', tone: 'emerald' },
      { key: 'PENDING', label: 'Pending', tone: 'amber' },
      { key: 'INACTIVE', label: 'Inactive', tone: 'slate' },
    ] as const
  ).map((s) => {
    const count = partners.filter((p) => p.status === s.key).length;
    return {
      key: s.key,
      label: s.label,
      count,
      percent:
        partners.length > 0
          ? Math.round((count / partners.length) * 1000) / 10
          : 0,
      tone: s.tone,
    };
  });

  const activeCommissions = commissions.filter((c) => c.status !== 'CANCELLED');
  const commissionStatusDistribution: StatusDistributionItemDTO[] = (
    [
      { key: 'PAID', label: 'Paid', tone: 'emerald' },
      { key: 'APPROVED', label: 'Approved (Payable)', tone: 'indigo' },
      { key: 'PENDING', label: 'Pending Review', tone: 'amber' },
    ] as const
  ).map((s) => {
    const count = activeCommissions.filter((c) => c.status === s.key).length;
    return {
      key: s.key,
      label: s.label,
      count,
      percent:
        activeCommissions.length > 0
          ? Math.round((count / activeCommissions.length) * 1000) / 10
          : 0,
      tone: s.tone,
    };
  });

  const monthKeys = enumerateMonthKeys(dateRange.startDate, dateRange.endDate);
  const trendMap = new Map<string, PartnerTrendPointDTO>(
    monthKeys.map((mk) => [
      mk,
      {
        monthKey: mk,
        monthLabel: formatIsoMonthLabel(mk),
        newPartners: 0,
        referralsGenerated: 0,
        convertedClients: 0,
      },
    ])
  );
  for (const p of partners) {
    if (!inRange(p.joinedIsoDate)) continue;
    const pt = trendMap.get(p.joinedIsoDate.slice(0, 7));
    if (pt) pt.newPartners += 1;
  }
  for (const r of referrals) {
    if (!partnerById.has(r.partnerId) || !inRange(r.referralDateIso)) continue;
    const pt = trendMap.get(r.referralDateIso.slice(0, 7));
    if (pt) {
      pt.referralsGenerated += 1;
      if (r.status === 'CONVERTED' && r.convertedClientId) {
        pt.convertedClients += 1;
      }
    }
  }

  return {
    dateRange,
    currency,
    generatedAt: new Date().toISOString(),
    dataAvailable: true,
    unavailableReason: null,
    hasFinancePortalAccess,
    canExportReports,
    kpis,
    partnerStatusDistribution,
    commissionStatusDistribution,
    monthlyTrend: Array.from(trendMap.values()),
    topPartnersByReferrals,
    topPartnersByRevenue,
    partners: partnerRows.sort(
      (a, b) =>
        (b.bookedRevenuePaise ?? 0) - (a.bookedRevenuePaise ?? 0) ||
        b.referralCount - a.referralCount
    ),
    referrals: referralRows,
    commissions: commissionRows,
    requiredFutureModels: REQUIRED_PARTNER_MODELS,
    attributionPolicyNote: PARTNER_ATTRIBUTION_POLICY_NOTE,
  };
}
