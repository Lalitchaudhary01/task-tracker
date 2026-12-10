import { recordAuditLog } from '@/lib/audit';
import { nowIsoLocal } from '@/lib/domain-helpers';
import type { AuthUser } from '@/lib/rbac';
import { runAfterResponseSafely } from '@/lib/server-after';
import { NotificationDispatcherService } from '@/features/notifications/services';
import {
  createMarketingCampaignWithActivity,
  findActiveWorkspaceUserById,
  findMarketingActivityLogs,
  findMarketingAttributions,
  findMarketingBudgets,
  findMarketingCampaignById,
  findMarketingCampaigns,
  findMarketingMetricsForWorkspace,
  findMarketingPlatformAccounts,
  generateNextMarketingCampaignCode,
  isMarketingTableMissingError,
  listActiveWorkspaceMarketingManagers,
  mapBudgetRowToDTO,
  mapMetricRowToDTO,
  updateMarketingCampaignWithActivity,
  upsertCampaignMetricRecord,
} from '../repositories/marketing.repository';
import { decimalToPaise, paiseToDecimalString } from '../lib/formulas';
import { buildEnrichedCampaigns } from './marketing-dashboard.service';
import type {
  MarketingCampaignDetailResponseDTO,
  MarketingCampaignListResponseDTO,
  MarketingCampaignStatusType,
  MarketingPlatformType,
  MarketingPortalContextDTO,
} from '../types';

export async function listMarketingCampaignsData(
  context: MarketingPortalContextDTO,
  query: {
    search?: string;
    platform?: MarketingPlatformType | 'ALL';
    status?: MarketingCampaignStatusType | 'ALL';
    page: number;
    pageSize: number;
  }
): Promise<MarketingCampaignListResponseDTO> {
  const managers = await listActiveWorkspaceMarketingManagers(context.workspaceId);

  try {
    const [campaigns, metrics, attributions, accounts] = await Promise.all([
      findMarketingCampaigns({
        workspaceId: context.workspaceId,
        platform: query.platform,
        status: query.status,
        search: query.search,
      }),
      findMarketingMetricsForWorkspace({ workspaceId: context.workspaceId }),
      findMarketingAttributions({
        workspaceId: context.workspaceId,
        attributionModel: 'LAST_TOUCH',
      }),
      findMarketingPlatformAccounts({ workspaceId: context.workspaceId }),
    ]);

    const enriched = buildEnrichedCampaigns({
      campaigns,
      metrics,
      attributions,
    });
    const totalCount = enriched.length;
    const start = (query.page - 1) * query.pageSize;

    return {
      context,
      items: enriched.slice(start, start + query.pageSize),
      totalCount,
      page: query.page,
      pageSize: query.pageSize,
      managers,
      accounts,
    };
  } catch (err) {
    if (!isMarketingTableMissingError(err)) throw err;
    return {
      context: { ...context, schemaPendingSync: true },
      items: [],
      totalCount: 0,
      page: query.page,
      pageSize: query.pageSize,
      managers,
      accounts: [],
    };
  }
}

export async function getMarketingCampaignDetailData(
  context: MarketingPortalContextDTO,
  campaignId: string
): Promise<MarketingCampaignDetailResponseDTO | null> {
  const managers = await listActiveWorkspaceMarketingManagers(context.workspaceId);

  try {
    const [campaignRow, metricRows, attributions, budgetRows, activities] =
      await Promise.all([
        findMarketingCampaignById(context.workspaceId, campaignId),
        findMarketingMetricsForWorkspace({
          workspaceId: context.workspaceId,
          campaignIds: [campaignId],
        }),
        findMarketingAttributions({
          workspaceId: context.workspaceId,
          campaignId,
        }),
        findMarketingBudgets({
          workspaceId: context.workspaceId,
          campaignId,
        }),
        findMarketingActivityLogs({
          workspaceId: context.workspaceId,
          campaignId,
          limit: 30,
        }),
      ]);

    if (!campaignRow) return null;

    const [enriched] = buildEnrichedCampaigns({
      campaigns: [campaignRow],
      metrics: metricRows,
      attributions,
    });

    const budgets = await Promise.all(
      budgetRows.map((b) =>
        mapBudgetRowToDTO(
          b,
          enriched.actualSpendPaise,
          enriched.attributedRevenuePaise,
          enriched.leadsCount,
          enriched.conversionsCount
        )
      )
    );

    return {
      context,
      campaign: enriched,
      metrics: metricRows.map(mapMetricRowToDTO),
      attributions,
      budgets,
      activities,
      managers,
    };
  } catch (err) {
    if (!isMarketingTableMissingError(err)) throw err;
    return null;
  }
}

export async function createMarketingCampaignService(
  user: AuthUser,
  context: MarketingPortalContextDTO,
  input: {
    name: string;
    description: string;
    platform: MarketingPlatformType;
    objective: string;
    status: MarketingCampaignStatusType;
    budgetAmount: number;
    startDate: string;
    endDate?: string | null;
    targetAudience: string;
    landingPageUrl: string;
    utmSource: string;
    utmMedium: string;
    utmCampaign: string;
    utmTerm: string;
    utmContent: string;
    managerId?: string | null;
    platformAccountId?: string | null;
    notes: string;
  }
) {
  if (input.managerId) {
    const validManager = await findActiveWorkspaceUserById(
      context.workspaceId,
      input.managerId
    );
    if (!validManager) {
      return {
        ok: false as const,
        error: 'Assigned Marketing Manager must be an active user in this workspace.',
      };
    }
  }

  try {
    const code = await generateNextMarketingCampaignCode(context.workspaceId);
    const budgetPaise = Math.round(input.budgetAmount * 100);
    const created = await createMarketingCampaignWithActivity({
      workspaceId: context.workspaceId,
      code,
      name: input.name.trim(),
      description: input.description.trim(),
      platform: input.platform,
      objective: input.objective,
      status: input.status,
      budgetPaise,
      startDate: input.startDate,
      endDate: input.endDate ?? null,
      targetAudience: input.targetAudience.trim(),
      landingPageUrl: input.landingPageUrl.trim(),
      utmSource:
        input.utmSource.trim() || input.platform.toLowerCase().replace('_', '-'),
      utmMedium: input.utmMedium.trim() || (input.platform === 'ORGANIC' ? 'organic' : 'cpc'),
      utmCampaign: input.utmCampaign.trim() || code.toLowerCase(),
      utmTerm: input.utmTerm.trim(),
      utmContent: input.utmContent.trim(),
      managerId: input.managerId || null,
      platformAccountId: input.platformAccountId || null,
      notes: input.notes.trim(),
      actorId: user.id,
      actorName: user.name,
    });

    await runAfterResponseSafely('marketing:campaign:create:postWrite', async () => {
      const jobs: Promise<unknown>[] = [
        recordAuditLog({
          actor: user,
          action: 'MARKETING_CAMPAIGN_CREATED',
          targetType: 'MARKETING_CAMPAIGN',
          targetId: created.id,
          targetLabel: `${created.code} · ${created.name}`,
          metadata: {
            workspaceId: context.workspaceId,
            platform: created.platform,
            status: created.status,
          },
        }),
      ];

      if (created.managerId && created.managerId !== user.id) {
        jobs.push(
          NotificationDispatcherService.dispatch({
            workspaceId: context.workspaceId,
            recipientIds: [created.managerId],
            actorId: user.id,
            category: 'GENERAL',
            eventType: 'MARKETING_CAMPAIGN_ASSIGNED',
            severity: 'INFO',
            title: `Campaign assigned: ${created.code}`,
            message: `${user.name} assigned you to manage "${created.name}".`,
            timestamp: nowIsoLocal(),
            link: `/marketing/campaigns/${created.id}`,
            targetId: created.id,
            targetType: 'marketing_campaign',
            skipRecipientUserValidation: true,
          })
        );
      }

      await Promise.all(jobs);
    });

    return { ok: true as const, data: { id: created.id, code: created.code } };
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

export async function updateMarketingCampaignService(
  user: AuthUser,
  context: MarketingPortalContextDTO,
  input: {
    campaignId: string;
    name?: string;
    description?: string;
    platform?: MarketingPlatformType;
    objective?: string;
    status?: MarketingCampaignStatusType;
    budgetAmount?: number;
    startDate?: string;
    endDate?: string | null;
    targetAudience?: string;
    landingPageUrl?: string;
    utmSource?: string;
    utmMedium?: string;
    utmCampaign?: string;
    utmTerm?: string;
    utmContent?: string;
    managerId?: string | null;
    notes?: string;
  }
) {
  if (input.managerId) {
    const validManager = await findActiveWorkspaceUserById(
      context.workspaceId,
      input.managerId
    );
    if (!validManager) {
      return {
        ok: false as const,
        error: 'Assigned manager must be an active member of this workspace.',
      };
    }
  }

  try {
    const existing = await findMarketingCampaignById(
      context.workspaceId,
      input.campaignId
    );
    if (!existing) {
      return { ok: false as const, error: 'Campaign not found in this workspace.' };
    }

    const effectiveStart = input.startDate ?? existing.startDate;
    const effectiveEnd =
      input.endDate !== undefined ? input.endDate : existing.endDate;
    if (effectiveEnd && effectiveEnd < effectiveStart) {
      return {
        ok: false as const,
        error: 'End date cannot be earlier than start date.',
      };
    }

    const updated = await updateMarketingCampaignWithActivity({
      workspaceId: context.workspaceId,
      campaignId: input.campaignId,
      actorId: user.id,
      actorName: user.name,
      activityAction:
        input.status && input.status !== existing.status
          ? `STATUS_CHANGED_TO_${input.status}`
          : 'CAMPAIGN_UPDATED',
      metadata: {
        statusFrom: existing.status,
        statusTo: input.status ?? existing.status,
      },
      data: {
        ...(input.name !== undefined && { name: input.name.trim() }),
        ...(input.description !== undefined && {
          description: input.description.trim(),
        }),
        ...(input.platform !== undefined && { platform: input.platform }),
        ...(input.objective !== undefined && { objective: input.objective }),
        ...(input.status !== undefined && { status: input.status }),
        ...(input.budgetAmount !== undefined && {
          budgetAmount: paiseToDecimalString(Math.round(input.budgetAmount * 100)),
        }),
        ...(input.startDate !== undefined && { startDate: input.startDate }),
        ...(input.endDate !== undefined && { endDate: input.endDate }),
        ...(input.targetAudience !== undefined && {
          targetAudience: input.targetAudience.trim(),
        }),
        ...(input.landingPageUrl !== undefined && {
          landingPageUrl: input.landingPageUrl.trim(),
        }),
        ...(input.utmSource !== undefined && {
          utmSource: input.utmSource.trim(),
        }),
        ...(input.utmMedium !== undefined && {
          utmMedium: input.utmMedium.trim(),
        }),
        ...(input.utmCampaign !== undefined && {
          utmCampaign: input.utmCampaign.trim(),
        }),
        ...(input.utmTerm !== undefined && { utmTerm: input.utmTerm.trim() }),
        ...(input.utmContent !== undefined && {
          utmContent: input.utmContent.trim(),
        }),
        ...(input.managerId !== undefined && { managerId: input.managerId }),
        ...(input.notes !== undefined && { notes: input.notes.trim() }),
      },
    });

    if (!updated) {
      return { ok: false as const, error: 'Campaign not found.' };
    }

    await runAfterResponseSafely('marketing:campaign:update:postWrite', async () => {
      await recordAuditLog({
        actor: user,
        action: 'MARKETING_CAMPAIGN_UPDATED',
        targetType: 'MARKETING_CAMPAIGN',
        targetId: updated.id,
        targetLabel: `${updated.code} · ${updated.name}`,
        metadata: {
          workspaceId: context.workspaceId,
          status: updated.status,
          budgetAmount: decimalToPaise(updated.budgetAmount),
        },
      });
    });

    return { ok: true as const, data: { id: updated.id } };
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

export async function recordManualCampaignMetricService(
  user: AuthUser,
  context: MarketingPortalContextDTO,
  input: {
    campaignId: string;
    metricDate: string;
    impressions: number;
    reach: number;
    clicks: number;
    spendAmount: number;
    leadsCount: number;
    conversionsCount: number;
    revenueAmount: number;
  }
) {
  try {
    const campaign = await findMarketingCampaignById(
      context.workspaceId,
      input.campaignId
    );
    if (!campaign) {
      return { ok: false as const, error: 'Campaign not found in this workspace.' };
    }

    await upsertCampaignMetricRecord({
      workspaceId: context.workspaceId,
      campaignId: campaign.id,
      platformAccountId: campaign.platformAccountId,
      metricDate: input.metricDate,
      impressions: input.impressions,
      reach: input.reach,
      clicks: input.clicks,
      spendPaise: Math.round(input.spendAmount * 100),
      leadsCount: input.leadsCount,
      conversionsCount: input.conversionsCount,
      revenuePaise: Math.round(input.revenueAmount * 100),
      sourceType: 'MANUAL',
    });

    await runAfterResponseSafely('marketing:metric:upsert', async () => {
      await recordAuditLog({
        actor: user,
        action: 'MARKETING_METRIC_RECORDED',
        targetType: 'MARKETING_CAMPAIGN',
        targetId: campaign.id,
        targetLabel: `${campaign.code} · ${input.metricDate}`,
        metadata: {
          workspaceId: context.workspaceId,
          metricDate: input.metricDate,
          spendAmount: input.spendAmount,
        },
      });
    });

    return { ok: true as const };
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
