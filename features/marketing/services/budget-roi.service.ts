import { recordAuditLog } from '@/lib/audit';
import { prisma } from '@/lib/prisma';
import type { AuthUser } from '@/lib/rbac';
import { runAfterResponseSafely } from '@/lib/server-after';
import {
  computeCostPerAcquisitionPaise,
  computeCostPerLeadPaise,
  computeRoasRatio,
  computeRoiPct,
  decimalToPaise,
  paiseToDecimalString,
} from '../lib/formulas';
import {
  findMarketingAttributions,
  findMarketingBudgets,
  findMarketingCampaignById,
  findMarketingCampaigns,
  findMarketingMetricsForWorkspace,
  isMarketingTableMissingError,
  mapBudgetRowToDTO,
} from '../repositories/marketing.repository';
import { buildEnrichedCampaigns } from './marketing-dashboard.service';
import type {
  MarketingBudgetRowDTO,
  MarketingCampaignDTO,
  MarketingPlatformComparisonDTO,
  MarketingPlatformType,
  MarketingPortalContextDTO,
} from '../types';

export interface BudgetRoiResponseDTO {
  context: MarketingPortalContextDTO;
  summary: {
    plannedBudgetPaise: number;
    actualSpendPaise: number;
    remainingBudgetPaise: number;
    dailySpendPaise: number;
    monthlySpendPaise: number;
    leadsCount: number;
    conversionsCount: number;
    attributedRevenuePaise: number;
    cplPaise: number | null;
    cpaPaise: number | null;
    roasRatio: number | null;
    roiPct: number | null;
  };
  campaignRows: MarketingCampaignDTO[];
  platformComparisons: MarketingPlatformComparisonDTO[];
  budgetAllocations: MarketingBudgetRowDTO[];
}

export async function getMarketingBudgetAndRoiData(
  context: MarketingPortalContextDTO
): Promise<BudgetRoiResponseDTO> {
  try {
    const [campaigns, metrics, attributions, budgets] = await Promise.all([
      findMarketingCampaigns({ workspaceId: context.workspaceId }),
      findMarketingMetricsForWorkspace({ workspaceId: context.workspaceId }),
      findMarketingAttributions({
        workspaceId: context.workspaceId,
        attributionModel: 'LAST_TOUCH',
      }),
      findMarketingBudgets({ workspaceId: context.workspaceId }),
    ]);

    const enriched = buildEnrichedCampaigns({
      campaigns,
      metrics,
      attributions,
    });
    const byCampaignId = new Map(enriched.map((c) => [c.id, c]));

    const budgetAllocations = await Promise.all(
      budgets.map((b) => {
        const c = byCampaignId.get(b.campaignId);
        return mapBudgetRowToDTO(
          b,
          c?.actualSpendPaise ?? 0,
          c?.attributedRevenuePaise ?? 0,
          c?.leadsCount ?? 0,
          c?.conversionsCount ?? 0,
          30
        );
      })
    );

    const plannedBudgetPaise = enriched.reduce((s, c) => s + c.budgetPaise, 0);
    const actualSpendPaise = enriched.reduce(
      (s, c) => s + c.actualSpendPaise,
      0
    );
    const leadsCount = enriched.reduce((s, c) => s + c.leadsCount, 0);
    const conversionsCount = enriched.reduce(
      (s, c) => s + c.conversionsCount,
      0
    );
    const attributedRevenuePaise = enriched.reduce(
      (s, c) => s + c.attributedRevenuePaise,
      0
    );

    const uniqueMetricDays = new Set(metrics.map((m) => m.metricDate)).size;
    const uniqueMonths = new Set(metrics.map((m) => m.metricDate.slice(0, 7)))
      .size;

    const platformMap = new Map<
      MarketingPlatformType,
      MarketingPlatformComparisonDTO
    >();
    for (const c of enriched) {
      const cur = platformMap.get(c.platform) ?? {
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
      platformMap.set(c.platform, cur);
    }

    const platformComparisons = Array.from(platformMap.values()).map((row) => ({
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

    return {
      context,
      summary: {
        plannedBudgetPaise,
        actualSpendPaise,
        remainingBudgetPaise: plannedBudgetPaise - actualSpendPaise,
        dailySpendPaise:
          uniqueMetricDays > 0
            ? Math.round(actualSpendPaise / uniqueMetricDays)
            : 0,
        monthlySpendPaise:
          uniqueMonths > 0 ? Math.round(actualSpendPaise / uniqueMonths) : 0,
        leadsCount,
        conversionsCount,
        attributedRevenuePaise,
        cplPaise: computeCostPerLeadPaise(actualSpendPaise, leadsCount),
        cpaPaise: computeCostPerAcquisitionPaise(
          actualSpendPaise,
          conversionsCount
        ),
        roasRatio: computeRoasRatio(attributedRevenuePaise, actualSpendPaise),
        roiPct: computeRoiPct(attributedRevenuePaise, actualSpendPaise),
      },
      campaignRows: enriched,
      platformComparisons,
      budgetAllocations,
    };
  } catch (err) {
    if (!isMarketingTableMissingError(err)) throw err;
    return {
      context: { ...context, schemaPendingSync: true },
      summary: {
        plannedBudgetPaise: 0,
        actualSpendPaise: 0,
        remainingBudgetPaise: 0,
        dailySpendPaise: 0,
        monthlySpendPaise: 0,
        leadsCount: 0,
        conversionsCount: 0,
        attributedRevenuePaise: 0,
        cplPaise: null,
        cpaPaise: null,
        roasRatio: null,
        roiPct: null,
      },
      campaignRows: [],
      platformComparisons: [],
      budgetAllocations: [],
    };
  }
}

export async function upsertMarketingBudgetService(
  user: AuthUser,
  context: MarketingPortalContextDTO,
  input: {
    campaignId: string;
    periodMonth: string;
    plannedBudgetAmount: number;
    actualSpendAmount: number;
    attributedRevenueAmount: number;
    notes: string;
  }
) {
  try {
    const campaign = await findMarketingCampaignById(
      context.workspaceId,
      input.campaignId
    );
    if (!campaign) {
      return { ok: false as const, error: 'Campaign not found in workspace.' };
    }

    const row = await prisma.marketingBudget.upsert({
      where: {
        workspaceId_campaignId_periodMonth: {
          workspaceId: context.workspaceId,
          campaignId: campaign.id,
          periodMonth: input.periodMonth,
        },
      },
      update: {
        plannedBudgetAmount: paiseToDecimalString(
          Math.round(input.plannedBudgetAmount * 100)
        ),
        actualSpendAmount: paiseToDecimalString(
          Math.round(input.actualSpendAmount * 100)
        ),
        attributedRevenueAmount: paiseToDecimalString(
          Math.round(input.attributedRevenueAmount * 100)
        ),
        notes: input.notes.trim(),
        updatedById: user.id,
      },
      create: {
        workspaceId: context.workspaceId,
        campaignId: campaign.id,
        periodMonth: input.periodMonth,
        plannedBudgetAmount: paiseToDecimalString(
          Math.round(input.plannedBudgetAmount * 100)
        ),
        actualSpendAmount: paiseToDecimalString(
          Math.round(input.actualSpendAmount * 100)
        ),
        attributedRevenueAmount: paiseToDecimalString(
          Math.round(input.attributedRevenueAmount * 100)
        ),
        notes: input.notes.trim(),
        updatedById: user.id,
      },
    });

    await runAfterResponseSafely('marketing:budget:upsert', async () => {
      await recordAuditLog({
        actor: user,
        action: 'MARKETING_BUDGET_UPSERTED',
        targetType: 'MARKETING_BUDGET',
        targetId: row.id,
        targetLabel: `${campaign.code} (${input.periodMonth})`,
        metadata: {
          workspaceId: context.workspaceId,
          plannedPaise: decimalToPaise(row.plannedBudgetAmount),
          actualPaise: decimalToPaise(row.actualSpendAmount),
        },
      });
    });

    return { ok: true as const, data: { id: row.id } };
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
