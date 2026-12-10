import { recordAuditLog } from '@/lib/audit';
import { todayYmdLocal } from '@/lib/domain-helpers';
import type { AuthUser } from '@/lib/rbac';
import { prisma } from '@/lib/prisma';
import { runAfterResponseSafely } from '@/lib/server-after';
import { evaluateSalesCrmReadiness } from '../lib/crm-connector/client';
import {
  computeConversionRatePct,
  computeCostPerLeadPaise,
  decimalToPaise,
  paiseToDecimalString,
} from '../lib/formulas';
import {
  findActiveWorkspaceDriveClientById,
  findActiveWorkspaceUserById,
  findMarketingAttributions,
  findMarketingCampaignById,
  findMarketingCampaigns,
  findMarketingMetricsForWorkspace,
  isMarketingTableMissingError,
  listActiveWorkspaceMarketingClients,
  listActiveWorkspaceMarketingManagers,
} from '../repositories/marketing.repository';
import type {
  MarketingAttributionModelType,
  MarketingLeadStageType,
  MarketingLeadsOverviewResponseDTO,
  MarketingPortalContextDTO,
} from '../types';

export async function getMarketingLeadsAndAttributionData(
  context: MarketingPortalContextDTO,
  query: {
    attributionModel: MarketingAttributionModelType;
    campaignId: string;
    stage: MarketingLeadStageType | 'ALL';
    search: string;
    unattributedOnly: boolean;
    page: number;
    pageSize: number;
  }
): Promise<MarketingLeadsOverviewResponseDTO> {
  const [clients, managers] = await Promise.all([
    listActiveWorkspaceMarketingClients(context.workspaceId),
    listActiveWorkspaceMarketingManagers(context.workspaceId),
  ]);

  try {
    const [allForModel, filteredItems, campaigns, metrics] = await Promise.all([
      findMarketingAttributions({
        workspaceId: context.workspaceId,
        attributionModel: query.attributionModel,
      }),
      findMarketingAttributions({
        workspaceId: context.workspaceId,
        attributionModel: query.attributionModel,
        campaignId: query.campaignId,
        stage: query.stage,
        search: query.search,
        unattributedOnly: query.unattributedOnly,
      }),
      findMarketingCampaigns({ workspaceId: context.workspaceId }),
      findMarketingMetricsForWorkspace({ workspaceId: context.workspaceId }),
    ]);

    const totalSpendPaise = metrics.reduce(
      (s, m) => s + decimalToPaise(m.spendAmount),
      0
    );
    const totalLeads = allForModel.length;
    const newLeads = allForModel.filter((l) => l.leadStage === 'NEW').length;
    const qualifiedLeads = allForModel.filter(
      (l) => l.leadStage === 'QUALIFIED'
    ).length;
    const convertedLeads = allForModel.filter(
      (l) => l.leadStage === 'CONVERTED'
    ).length;
    const lostLeads = allForModel.filter((l) => l.leadStage === 'LOST').length;
    const unknownStageLeads = allForModel.filter(
      (l) => l.leadStage === 'UNKNOWN'
    ).length;
    const unattributedLeads = allForModel.filter((l) => !l.campaignId).length;

    const byCampaignMap = new Map<
      string,
      {
        campaignId: string | null;
        campaignLabel: string;
        totalLeads: number;
        qualifiedLeads: number;
        convertedLeads: number;
        revenuePaise: number;
      }
    >();
    const bySourceMap = new Map<
      string,
      {
        source: string;
        medium: string;
        totalLeads: number;
        convertedLeads: number;
        revenuePaise: number;
      }
    >();

    for (const item of allForModel) {
      const cKey = item.campaignId ?? '__UNATTRIBUTED__';
      const cBucket = byCampaignMap.get(cKey) ?? {
        campaignId: item.campaignId,
        campaignLabel: item.campaignId
          ? `${item.campaignCode ?? ''} · ${item.campaignName ?? 'Campaign'}`
          : 'Unattributed / Unknown Campaign',
        totalLeads: 0,
        qualifiedLeads: 0,
        convertedLeads: 0,
        revenuePaise: 0,
      };
      cBucket.totalLeads += 1;
      if (item.leadStage === 'QUALIFIED') cBucket.qualifiedLeads += 1;
      if (item.leadStage === 'CONVERTED') cBucket.convertedLeads += 1;
      cBucket.revenuePaise += item.attributedRevenuePaise;
      byCampaignMap.set(cKey, cBucket);

      const src = item.utmSource || '(direct / unknown)';
      const med = item.utmMedium || '(none)';
      const sKey = `${src}::${med}`;
      const sBucket = bySourceMap.get(sKey) ?? {
        source: src,
        medium: med,
        totalLeads: 0,
        convertedLeads: 0,
        revenuePaise: 0,
      };
      sBucket.totalLeads += 1;
      if (item.leadStage === 'CONVERTED') sBucket.convertedLeads += 1;
      sBucket.revenuePaise += item.attributedRevenuePaise;
      bySourceMap.set(sKey, sBucket);
    }

    const totalCount = filteredItems.length;
    const start = (query.page - 1) * query.pageSize;
    const crmLinked = allForModel.filter(
      (a) => Boolean(a.externalLeadId || a.crmDealId)
    ).length;

    return {
      context,
      attributionModel: query.attributionModel,
      summary: {
        totalLeads,
        newLeads,
        qualifiedLeads,
        convertedLeads,
        lostLeads,
        unknownStageLeads,
        unattributedLeads,
        leadConversionRatePct: computeConversionRatePct(
          convertedLeads,
          totalLeads
        ),
        costPerLeadPaise: computeCostPerLeadPaise(totalSpendPaise, totalLeads),
        totalSpendPaise,
      },
      items: filteredItems.slice(start, start + query.pageSize),
      totalCount,
      page: query.page,
      pageSize: query.pageSize,
      byCampaign: Array.from(byCampaignMap.values()).sort(
        (a, b) => b.totalLeads - a.totalLeads
      ),
      bySource: Array.from(bySourceMap.values()).sort(
        (a, b) => b.totalLeads - a.totalLeads
      ),
      campaigns: campaigns.map((c) => ({ id: c.id, code: c.code, name: c.name })),
      clients,
      managers,
      crmReadiness: evaluateSalesCrmReadiness(crmLinked),
    };
  } catch (err) {
    if (!isMarketingTableMissingError(err)) throw err;
    return {
      context: { ...context, schemaPendingSync: true },
      attributionModel: query.attributionModel,
      summary: {
        totalLeads: 0,
        newLeads: 0,
        qualifiedLeads: 0,
        convertedLeads: 0,
        lostLeads: 0,
        unknownStageLeads: 0,
        unattributedLeads: 0,
        leadConversionRatePct: null,
        costPerLeadPaise: null,
        totalSpendPaise: 0,
      },
      items: [],
      totalCount: 0,
      page: query.page,
      pageSize: query.pageSize,
      byCampaign: [],
      bySource: [],
      campaigns: [],
      clients,
      managers,
      crmReadiness: evaluateSalesCrmReadiness(0),
    };
  }
}

export async function upsertMarketingAttributionService(
  user: AuthUser,
  context: MarketingPortalContextDTO,
  input: {
    attributionId?: string;
    campaignId?: string | null;
    utmSource: string;
    utmMedium: string;
    utmCampaign: string;
    utmTerm: string;
    utmContent: string;
    landingPage: string;
    referrer: string;
    attributionModel: MarketingAttributionModelType;
    leadStage: MarketingLeadStageType;
    externalLeadId?: string | null;
    externalLeadName: string;
    crmDealId?: string | null;
    driveClientId?: string | null;
    ownerId?: string | null;
    attributedRevenueAmount: number;
    leadCreatedDate?: string;
  }
) {
  try {
    let resolvedCampaignId: string | null = input.campaignId || null;
    if (resolvedCampaignId) {
      const c = await findMarketingCampaignById(
        context.workspaceId,
        resolvedCampaignId
      );
      if (!c) {
        return {
          ok: false as const,
          error: 'Selected campaign does not belong to this workspace.',
        };
      }
    } else if (input.utmCampaign.trim()) {
      const matched = await prisma.marketingCampaign.findFirst({
        where: {
          workspaceId: context.workspaceId,
          OR: [
            { utmCampaign: input.utmCampaign.trim() },
            { code: input.utmCampaign.trim().toUpperCase() },
          ],
        },
        select: { id: true },
      });
      resolvedCampaignId = matched?.id ?? null;
    }

    if (input.ownerId) {
      const owner = await findActiveWorkspaceUserById(
        context.workspaceId,
        input.ownerId
      );
      if (!owner) {
        return { ok: false as const, error: 'Selected owner not found in workspace.' };
      }
    }

    if (input.driveClientId) {
      const client = await findActiveWorkspaceDriveClientById(
        context.workspaceId,
        input.driveClientId
      );
      if (!client) {
        return {
          ok: false as const,
          error: 'Linked client not found in this workspace.',
        };
      }
    }

    const dataPayload = {
      workspaceId: context.workspaceId,
      campaignId: resolvedCampaignId,
      utmSource: input.utmSource.trim(),
      utmMedium: input.utmMedium.trim(),
      utmCampaign: input.utmCampaign.trim(),
      utmTerm: input.utmTerm.trim(),
      utmContent: input.utmContent.trim(),
      landingPage: input.landingPage.trim(),
      referrer: input.referrer.trim(),
      attributionModel: input.attributionModel,
      leadStage: input.leadStage,
      externalLeadId: input.externalLeadId?.trim() || null,
      externalLeadName: input.externalLeadName.trim(),
      crmDealId: input.crmDealId?.trim() || null,
      driveClientId: input.driveClientId || null,
      ownerId: input.ownerId || null,
      attributedRevenue: paiseToDecimalString(
        Math.round(input.attributedRevenueAmount * 100)
      ),
      leadCreatedDate: input.leadCreatedDate || todayYmdLocal(),
    };

    let recordId: string;
    if (input.attributionId) {
      const existing = await prisma.marketingAttribution.findFirst({
        where: { id: input.attributionId, workspaceId: context.workspaceId },
        select: { id: true },
      });
      if (!existing) {
        return { ok: false as const, error: 'Attribution record not found.' };
      }
      const updated = await prisma.marketingAttribution.update({
        where: { id: existing.id },
        data: dataPayload,
        select: { id: true },
      });
      recordId = updated.id;
    } else if (dataPayload.externalLeadId) {
      const upserted = await prisma.marketingAttribution.upsert({
        where: {
          workspaceId_externalLeadId_attributionModel: {
            workspaceId: context.workspaceId,
            externalLeadId: dataPayload.externalLeadId,
            attributionModel: dataPayload.attributionModel,
          },
        },
        update: dataPayload,
        create: dataPayload,
        select: { id: true },
      });
      recordId = upserted.id;
    } else {
      const created = await prisma.marketingAttribution.create({
        data: dataPayload,
        select: { id: true },
      });
      recordId = created.id;
    }

    await runAfterResponseSafely('marketing:attribution:upsert', async () => {
      await recordAuditLog({
        actor: user,
        action: 'MARKETING_ATTRIBUTION_SAVED',
        targetType: 'MARKETING_ATTRIBUTION',
        targetId: recordId,
        targetLabel: dataPayload.externalLeadName,
        metadata: {
          workspaceId: context.workspaceId,
          attributionModel: dataPayload.attributionModel,
          leadStage: dataPayload.leadStage,
        },
      });
    });

    return { ok: true as const, data: { id: recordId } };
  } catch (err) {
    if (isMarketingTableMissingError(err)) {
      return {
        ok: false as const,
        error: 'Marketing database tables await schema synchronization approval.',
      };
    }
    throw err;
  }
}
