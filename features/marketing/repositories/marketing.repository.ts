import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { decimalToPaise, paiseToDecimalString } from '../lib/formulas';
import type {
  MarketingAccountStatusType,
  MarketingActivityLogDTO,
  MarketingAttributionDTO,
  MarketingAttributionModelType,
  MarketingBudgetRowDTO,
  MarketingCampaignMetricDTO,
  MarketingCampaignStatusType,
  MarketingClientOptionDTO,
  MarketingLeadStageType,
  MarketingManagerOptionDTO,
  MarketingPlatformAccountDTO,
  MarketingPlatformType,
  MarketingSyncLogDTO,
  MarketingSyncStatusType,
} from '../types';

export function isMarketingTableMissingError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = (err as { code?: unknown }).code;
  if (code === 'P2021') return true;
  const msg = String((err as { message?: unknown }).message ?? '');
  return (
    msg.includes('does not exist in the current database') ||
    msg.includes('MarketingCampaign')
  );
}

export async function listActiveWorkspaceMarketingManagers(
  workspaceId: string
): Promise<MarketingManagerOptionDTO[]> {
  return prisma.user.findMany({
    where: {
      workspaceId,
      status: 'ACTIVE',
      deletedAt: null,
    },
    select: {
      id: true,
      name: true,
      email: true,
      roleTitle: true,
    },
    orderBy: { name: 'asc' },
  });
}

export async function listActiveWorkspaceMarketingClients(
  workspaceId: string
): Promise<MarketingClientOptionDTO[]> {
  return prisma.driveClient.findMany({
    where: {
      workspaceId,
      status: 'ACTIVE',
    },
    select: {
      id: true,
      name: true,
      code: true,
    },
    orderBy: { name: 'asc' },
  });
}

export async function findActiveWorkspaceUserById(
  workspaceId: string,
  userId: string
): Promise<{ id: string; name: string } | null> {
  return prisma.user.findFirst({
    where: {
      id: userId,
      workspaceId,
      status: 'ACTIVE',
      deletedAt: null,
    },
    select: { id: true, name: true },
  });
}

export async function findActiveWorkspaceDriveClientById(
  workspaceId: string,
  clientId: string
): Promise<{ id: string; name: string } | null> {
  return prisma.driveClient.findFirst({
    where: {
      id: clientId,
      workspaceId,
      status: 'ACTIVE',
    },
    select: { id: true, name: true },
  });
}

export interface RawCampaignQueryRow {
  id: string;
  workspaceId: string;
  code: string;
  name: string;
  description: string;
  platform: MarketingPlatformType;
  objective: string;
  status: MarketingCampaignStatusType;
  externalCampaignId: string | null;
  platformAccountId: string | null;
  platformAccount: { accountName: string } | null;
  budgetAmount: Prisma.Decimal;
  currency: string;
  startDate: string;
  endDate: string | null;
  targetAudience: string;
  landingPageUrl: string;
  utmSource: string;
  utmMedium: string;
  utmCampaign: string;
  utmTerm: string;
  utmContent: string;
  managerId: string | null;
  manager: { name: string } | null;
  notes: string;
  createdAt: Date;
  updatedAt: Date;
}

export async function findMarketingCampaigns(params: {
  workspaceId: string;
  platform?: MarketingPlatformType | 'ALL';
  status?: MarketingCampaignStatusType | 'ALL';
  search?: string;
}): Promise<RawCampaignQueryRow[]> {
  const q = params.search?.trim();
  return prisma.marketingCampaign.findMany({
    where: {
      workspaceId: params.workspaceId,
      ...(params.platform && params.platform !== 'ALL'
        ? { platform: params.platform }
        : {}),
      ...(params.status && params.status !== 'ALL'
        ? { status: params.status }
        : {}),
      ...(q
        ? {
            OR: [
              { name: { contains: q, mode: 'insensitive' } },
              { code: { contains: q, mode: 'insensitive' } },
              { utmCampaign: { contains: q, mode: 'insensitive' } },
              { utmSource: { contains: q, mode: 'insensitive' } },
            ],
          }
        : {}),
    },
    include: {
      platformAccount: { select: { accountName: true } },
      manager: { select: { name: true } },
    },
    orderBy: [{ updatedAt: 'desc' }, { code: 'asc' }],
  });
}

export async function findMarketingCampaignById(
  workspaceId: string,
  campaignId: string
): Promise<RawCampaignQueryRow | null> {
  return prisma.marketingCampaign.findFirst({
    where: {
      id: campaignId,
      workspaceId,
    },
    include: {
      platformAccount: { select: { accountName: true } },
      manager: { select: { name: true } },
    },
  });
}

export async function generateNextMarketingCampaignCode(
  workspaceId: string
): Promise<string> {
  const existing = await prisma.marketingCampaign.findMany({
    where: { workspaceId },
    select: { code: true },
  });
  const used = new Set(existing.map((r) => r.code));
  let seq = 101 + existing.length;
  let candidate = `MKT-${seq}`;
  while (used.has(candidate)) {
    seq += 1;
    candidate = `MKT-${seq}`;
  }
  return candidate;
}

export async function findMarketingMetricsForWorkspace(params: {
  workspaceId: string;
  campaignIds?: string[];
  dateFrom?: string;
  dateTo?: string;
}) {
  return prisma.marketingCampaignMetric.findMany({
    where: {
      workspaceId: params.workspaceId,
      ...(params.campaignIds && params.campaignIds.length > 0
        ? { campaignId: { in: params.campaignIds } }
        : {}),
      ...(params.dateFrom || params.dateTo
        ? {
            metricDate: {
              ...(params.dateFrom ? { gte: params.dateFrom } : {}),
              ...(params.dateTo ? { lte: params.dateTo } : {}),
            },
          }
        : {}),
    },
    include: {
      campaign: {
        select: { code: true, name: true, platform: true },
      },
    },
    orderBy: [{ metricDate: 'desc' }, { createdAt: 'desc' }],
  });
}

export function mapMetricRowToDTO(
  row: Awaited<ReturnType<typeof findMarketingMetricsForWorkspace>>[number]
): MarketingCampaignMetricDTO {
  return {
    id: row.id,
    campaignId: row.campaignId,
    campaignCode: row.campaign.code,
    campaignName: row.campaign.name,
    platform: row.campaign.platform,
    metricDate: row.metricDate,
    impressions: row.impressions,
    reach: row.reach,
    clicks: row.clicks,
    spendPaise: decimalToPaise(row.spendAmount),
    leadsCount: row.leadsCount,
    conversionsCount: row.conversionsCount,
    revenuePaise: decimalToPaise(row.revenueAmount),
    sourceType: row.sourceType,
    adExternalId: row.adExternalId,
    adName: row.adName,
  };
}

export async function findMarketingAttributions(params: {
  workspaceId: string;
  attributionModel?: MarketingAttributionModelType;
  campaignId?: string;
  stage?: MarketingLeadStageType | 'ALL';
  search?: string;
  unattributedOnly?: boolean;
  dateFrom?: string;
  dateTo?: string;
}): Promise<MarketingAttributionDTO[]> {
  const q = params.search?.trim();
  const rows = await prisma.marketingAttribution.findMany({
    where: {
      workspaceId: params.workspaceId,
      ...(params.attributionModel
        ? { attributionModel: params.attributionModel }
        : {}),
      ...(params.unattributedOnly
        ? { campaignId: null }
        : params.campaignId && params.campaignId !== 'ALL'
          ? { campaignId: params.campaignId }
          : {}),
      ...(params.stage && params.stage !== 'ALL'
        ? { leadStage: params.stage }
        : {}),
      ...(params.dateFrom || params.dateTo
        ? {
            leadCreatedDate: {
              ...(params.dateFrom ? { gte: params.dateFrom } : {}),
              ...(params.dateTo ? { lte: params.dateTo } : {}),
            },
          }
        : {}),
      ...(q
        ? {
            OR: [
              { externalLeadName: { contains: q, mode: 'insensitive' } },
              { utmSource: { contains: q, mode: 'insensitive' } },
              { utmCampaign: { contains: q, mode: 'insensitive' } },
              { crmDealId: { contains: q, mode: 'insensitive' } },
            ],
          }
        : {}),
    },
    include: {
      campaign: { select: { code: true, name: true, platform: true } },
      driveClient: { select: { name: true } },
      owner: { select: { name: true } },
    },
    orderBy: [{ leadCreatedDate: 'desc' }, { createdAt: 'desc' }],
  });

  return rows.map((r) => ({
    id: r.id,
    workspaceId: r.workspaceId,
    campaignId: r.campaignId,
    campaignCode: r.campaign?.code ?? null,
    campaignName: r.campaign?.name ?? null,
    platform: r.campaign?.platform ?? null,
    utmSource: r.utmSource,
    utmMedium: r.utmMedium,
    utmCampaign: r.utmCampaign,
    utmTerm: r.utmTerm,
    utmContent: r.utmContent,
    landingPage: r.landingPage,
    referrer: r.referrer,
    attributionModel: r.attributionModel,
    leadStage: r.leadStage,
    externalLeadId: r.externalLeadId,
    externalLeadName: r.externalLeadName,
    crmDealId: r.crmDealId,
    driveClientId: r.driveClientId,
    driveClientName: r.driveClient?.name ?? null,
    ownerId: r.ownerId,
    ownerName: r.owner?.name ?? null,
    attributedRevenuePaise: decimalToPaise(r.attributedRevenue),
    leadCreatedDate: r.leadCreatedDate,
    createdAt: r.createdAt.toISOString(),
  }));
}

export async function findMarketingPlatformAccounts(params: {
  workspaceId: string;
  platform?: MarketingPlatformType;
}): Promise<MarketingPlatformAccountDTO[]> {
  const rows = await prisma.marketingPlatformAccount.findMany({
    where: {
      workspaceId: params.workspaceId,
      ...(params.platform ? { platform: params.platform } : {}),
    },
    select: {
      id: true,
      workspaceId: true,
      platform: true,
      accountName: true,
      externalAccountId: true,
      managerAccountId: true,
      facebookPageId: true,
      facebookPageName: true,
      currency: true,
      status: true,
      oauthScope: true,
      appReviewTier: true,
      encryptedAccessToken: true,
      encryptedRefreshToken: true,
      tokenExpiresAt: true,
      lastSyncedAt: true,
      lastSyncStatus: true,
      lastSyncError: true,
      connectedBy: { select: { name: true } },
      createdAt: true,
    },
    orderBy: [{ platform: 'asc' }, { updatedAt: 'desc' }],
  });

  return rows.map((row) => ({
    id: row.id,
    workspaceId: row.workspaceId,
    platform: row.platform,
    accountName: row.accountName,
    externalAccountId: row.externalAccountId,
    managerAccountId: row.managerAccountId,
    facebookPageId: row.facebookPageId,
    facebookPageName: row.facebookPageName,
    currency: row.currency,
    status: row.status as MarketingAccountStatusType,
    oauthScope: row.oauthScope,
    appReviewTier: row.appReviewTier,
    hasTokenStored: Boolean(
      row.encryptedAccessToken || row.encryptedRefreshToken
    ),
    tokenExpiresAt: row.tokenExpiresAt ? row.tokenExpiresAt.toISOString() : null,
    lastSyncedAt: row.lastSyncedAt ? row.lastSyncedAt.toISOString() : null,
    lastSyncStatus: (row.lastSyncStatus as MarketingSyncStatusType | null) ?? null,
    lastSyncError: row.lastSyncError,
    connectedByName: row.connectedBy?.name ?? null,
    createdAt: row.createdAt.toISOString(),
  }));
}

export async function findMarketingAccountTokenBundle(
  workspaceId: string,
  accountId: string
) {
  return prisma.marketingPlatformAccount.findFirst({
    where: {
      id: accountId,
      workspaceId,
    },
    select: {
      id: true,
      workspaceId: true,
      platform: true,
      accountName: true,
      externalAccountId: true,
      managerAccountId: true,
      facebookPageId: true,
      status: true,
      encryptedAccessToken: true,
      accessTokenIv: true,
      accessTokenTag: true,
      encryptedRefreshToken: true,
      refreshTokenIv: true,
      refreshTokenTag: true,
      tokenExpiresAt: true,
    },
  });
}

export async function findMarketingSyncLogs(params: {
  workspaceId: string;
  platform?: MarketingPlatformType;
  limit?: number;
}): Promise<MarketingSyncLogDTO[]> {
  const rows = await prisma.marketingSyncLog.findMany({
    where: {
      workspaceId: params.workspaceId,
      ...(params.platform ? { platform: params.platform } : {}),
    },
    include: {
      platformAccount: { select: { accountName: true } },
      triggeredBy: { select: { name: true } },
    },
    orderBy: { startedAt: 'desc' },
    take: params.limit ?? 30,
  });

  return rows.map((r) => ({
    id: r.id,
    platformAccountId: r.platformAccountId,
    accountName: r.platformAccount?.accountName ?? null,
    platform: r.platform,
    syncType: r.syncType,
    status: r.status as MarketingSyncStatusType,
    idempotencyKey: r.idempotencyKey,
    campaignsSynced: r.campaignsSynced,
    metricsUpserted: r.metricsUpserted,
    adsSynced: r.adsSynced,
    errorSummary: r.errorSummary,
    rateLimitInfoJson: r.rateLimitInfoJson,
    triggeredByName: r.triggeredBy?.name ?? null,
    startedAt: r.startedAt.toISOString(),
    completedAt: r.completedAt ? r.completedAt.toISOString() : null,
  }));
}

export async function findMarketingActivityLogs(params: {
  workspaceId: string;
  campaignId?: string;
  limit?: number;
}): Promise<MarketingActivityLogDTO[]> {
  const rows = await prisma.marketingActivityLog.findMany({
    where: {
      workspaceId: params.workspaceId,
      ...(params.campaignId ? { campaignId: params.campaignId } : {}),
    },
    orderBy: { createdAt: 'desc' },
    take: params.limit ?? 25,
  });

  return rows.map((r) => ({
    id: r.id,
    campaignId: r.campaignId,
    actorId: r.actorId,
    actorName: r.actorName,
    action: r.action,
    targetType: r.targetType,
    targetId: r.targetId,
    targetLabel: r.targetLabel,
    metadataJson: r.metadataJson,
    createdAt: r.createdAt.toISOString(),
  }));
}

export async function findMarketingBudgets(params: {
  workspaceId: string;
  campaignId?: string;
  periodMonth?: string;
}) {
  return prisma.marketingBudget.findMany({
    where: {
      workspaceId: params.workspaceId,
      ...(params.campaignId ? { campaignId: params.campaignId } : {}),
      ...(params.periodMonth ? { periodMonth: params.periodMonth } : {}),
    },
    include: {
      campaign: {
        select: { code: true, name: true, platform: true, status: true },
      },
    },
    orderBy: [{ periodMonth: 'desc' }, { updatedAt: 'desc' }],
  });
}

export async function createMarketingCampaignWithActivity(params: {
  workspaceId: string;
  code: string;
  name: string;
  description: string;
  platform: MarketingPlatformType;
  objective: string;
  status: MarketingCampaignStatusType;
  budgetPaise: number;
  startDate: string;
  endDate: string | null;
  targetAudience: string;
  landingPageUrl: string;
  utmSource: string;
  utmMedium: string;
  utmCampaign: string;
  utmTerm: string;
  utmContent: string;
  managerId: string | null;
  platformAccountId: string | null;
  notes: string;
  actorId: string;
  actorName: string;
}): Promise<RawCampaignQueryRow> {
  return prisma.$transaction(async (tx) => {
    const campaign = await tx.marketingCampaign.create({
      data: {
        workspaceId: params.workspaceId,
        code: params.code,
        name: params.name,
        description: params.description,
        platform: params.platform,
        objective: params.objective,
        status: params.status,
        budgetAmount: paiseToDecimalString(params.budgetPaise),
        startDate: params.startDate,
        endDate: params.endDate,
        targetAudience: params.targetAudience,
        landingPageUrl: params.landingPageUrl,
        utmSource: params.utmSource,
        utmMedium: params.utmMedium,
        utmCampaign: params.utmCampaign,
        utmTerm: params.utmTerm,
        utmContent: params.utmContent,
        managerId: params.managerId,
        createdById: params.actorId,
        platformAccountId: params.platformAccountId,
        notes: params.notes,
      },
      include: {
        platformAccount: { select: { accountName: true } },
        manager: { select: { name: true } },
      },
    });

    await tx.marketingActivityLog.create({
      data: {
        workspaceId: params.workspaceId,
        campaignId: campaign.id,
        actorId: params.actorId,
        actorName: params.actorName,
        action: 'CAMPAIGN_CREATED',
        targetType: 'MARKETING_CAMPAIGN',
        targetId: campaign.id,
        targetLabel: `${campaign.code} · ${campaign.name}`,
        metadataJson: JSON.stringify({
          platform: campaign.platform,
          status: campaign.status,
        }),
      },
    });

    return campaign;
  });
}

export async function updateMarketingCampaignWithActivity(params: {
  workspaceId: string;
  campaignId: string;
  data: Prisma.MarketingCampaignUncheckedUpdateInput;
  actorId: string;
  actorName: string;
  activityAction: string;
  metadata?: Record<string, unknown>;
}): Promise<RawCampaignQueryRow | null> {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.marketingCampaign.findFirst({
      where: { id: params.campaignId, workspaceId: params.workspaceId },
      select: { id: true, code: true, name: true },
    });
    if (!existing) return null;

    const updated = await tx.marketingCampaign.update({
      where: { id: existing.id },
      data: params.data,
      include: {
        platformAccount: { select: { accountName: true } },
        manager: { select: { name: true } },
      },
    });

    await tx.marketingActivityLog.create({
      data: {
        workspaceId: params.workspaceId,
        campaignId: updated.id,
        actorId: params.actorId,
        actorName: params.actorName,
        action: params.activityAction,
        targetType: 'MARKETING_CAMPAIGN',
        targetId: updated.id,
        targetLabel: `${updated.code} · ${updated.name}`,
        metadataJson: JSON.stringify(params.metadata ?? {}),
      },
    });

    return updated;
  });
}

export async function upsertCampaignMetricRecord(params: {
  workspaceId: string;
  campaignId: string;
  platformAccountId?: string | null;
  metricDate: string;
  impressions: number;
  reach: number;
  clicks: number;
  spendPaise: number;
  leadsCount: number;
  conversionsCount: number;
  revenuePaise: number;
  sourceType: 'MANUAL' | 'GOOGLE_ADS_API' | 'META_MARKETING_API';
  adExternalId?: string;
  adName?: string;
}) {
  const adExternalId = params.adExternalId ?? 'CAMPAIGN_AGGREGATE';
  return prisma.marketingCampaignMetric.upsert({
    where: {
      workspaceId_campaignId_metricDate_sourceType_adExternalId: {
        workspaceId: params.workspaceId,
        campaignId: params.campaignId,
        metricDate: params.metricDate,
        sourceType: params.sourceType,
        adExternalId,
      },
    },
    update: {
      impressions: params.impressions,
      reach: params.reach,
      clicks: params.clicks,
      spendAmount: paiseToDecimalString(params.spendPaise),
      leadsCount: params.leadsCount,
      conversionsCount: params.conversionsCount,
      revenueAmount: paiseToDecimalString(params.revenuePaise),
      adName: params.adName ?? '',
      ...(params.platformAccountId !== undefined
        ? { platformAccountId: params.platformAccountId }
        : {}),
    },
    create: {
      workspaceId: params.workspaceId,
      campaignId: params.campaignId,
      platformAccountId: params.platformAccountId ?? null,
      metricDate: params.metricDate,
      impressions: params.impressions,
      reach: params.reach,
      clicks: params.clicks,
      spendAmount: paiseToDecimalString(params.spendPaise),
      leadsCount: params.leadsCount,
      conversionsCount: params.conversionsCount,
      revenueAmount: paiseToDecimalString(params.revenuePaise),
      sourceType: params.sourceType,
      adExternalId,
      adName: params.adName ?? '',
    },
  });
}

export async function mapBudgetRowToDTO(
  row: Awaited<ReturnType<typeof findMarketingBudgets>>[number],
  aggregatedSpendPaise: number,
  aggregatedRevenuePaise: number,
  leadsCount: number,
  conversionsCount: number,
  daysInWindow = 30
): Promise<MarketingBudgetRowDTO> {
  const planned = decimalToPaise(row.plannedBudgetAmount);
  const actual =
    decimalToPaise(row.actualSpendAmount) > 0
      ? decimalToPaise(row.actualSpendAmount)
      : aggregatedSpendPaise;
  const revenue =
    decimalToPaise(row.attributedRevenueAmount) > 0
      ? decimalToPaise(row.attributedRevenueAmount)
      : aggregatedRevenuePaise;
  const remaining = planned - actual;
  const roas = actual > 0 ? Number((revenue / actual).toFixed(2)) : null;
  const roi =
    actual > 0 ? Number((((revenue - actual) / actual) * 100).toFixed(2)) : null;

  return {
    id: row.id,
    campaignId: row.campaignId,
    campaignCode: row.campaign.code,
    campaignName: row.campaign.name,
    platform: row.campaign.platform,
    status: row.campaign.status,
    periodMonth: row.periodMonth,
    plannedBudgetPaise: planned,
    actualSpendPaise: actual,
    remainingBudgetPaise: remaining,
    dailySpendPaise: Math.round(actual / Math.max(1, daysInWindow)),
    monthlySpendPaise: actual,
    leadsCount,
    conversionsCount,
    attributedRevenuePaise: revenue,
    cplPaise: leadsCount > 0 ? Math.round(actual / leadsCount) : null,
    cpaPaise:
      conversionsCount > 0 ? Math.round(actual / conversionsCount) : null,
    roasRatio: roas,
    roiPct: roi,
  };
}
