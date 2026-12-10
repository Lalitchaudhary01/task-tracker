'use server';

import { getActionErrorMessage as sanitizeErrorMessage } from '@/lib/rbac';
import { requireMarketingPermission } from '../lib/authorization';
import {
  campaignListQuerySchema,
  createMarketingCampaignSchema,
  leadsQuerySchema,
  overviewQuerySchema,
  recordCampaignMetricSchema,
  reportQuerySchema,
  selectPlatformSubAccountSchema,
  triggerPlatformSyncSchema,
  updateMarketingCampaignSchema,
  upsertAttributionSchema,
  upsertBudgetSchema,
} from '../schemas';
import {
  createMarketingCampaignService,
  getAllIntegrationsHubData,
  getMarketingBudgetAndRoiData,
  getMarketingCampaignDetailData,
  getMarketingLeadsAndAttributionData,
  getMarketingOverviewData,
  getMarketingReportData,
  getPlatformIntegrationData,
  listMarketingCampaignsData,
  recordManualCampaignMetricService,
  serializeMarketingReportCsv,
  startPlatformOAuthService,
  triggerManualPlatformSyncService,
  updateMarketingCampaignService,
  updatePlatformSubAccountService,
  upsertMarketingAttributionService,
  upsertMarketingBudgetService,
} from '../services';
import type { ActionResult } from '@/types';
import type {
  MarketingCampaignDetailResponseDTO,
  MarketingCampaignListResponseDTO,
  MarketingLeadsOverviewResponseDTO,
  MarketingOverviewDataDTO,
} from '../types';
import type {
  BudgetRoiResponseDTO,
  MarketingReportResponseDTO,
  PlatformPortalDataDTO,
} from '../services';

export async function getMarketingOverviewAction(
  rawQuery?: unknown
): Promise<ActionResult<MarketingOverviewDataDTO>> {
  try {
    const { context } = await requireMarketingPermission('marketing.portal.view');
    const parsed = overviewQuerySchema.safeParse(rawQuery ?? {});
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid overview filters.',
      };
    }
    const data = await getMarketingOverviewData(context, parsed.data);
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: sanitizeErrorMessage(err, 'Unable to load Marketing overview.'),
    };
  }
}

export async function listMarketingCampaignsAction(
  rawQuery?: unknown
): Promise<ActionResult<MarketingCampaignListResponseDTO>> {
  try {
    const { context } = await requireMarketingPermission(
      'marketing.campaigns.view'
    );
    const parsed = campaignListQuerySchema.safeParse(rawQuery ?? {});
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid campaign filters.',
      };
    }
    const data = await listMarketingCampaignsData(context, parsed.data);
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: sanitizeErrorMessage(err, 'Unable to load marketing campaigns.'),
    };
  }
}

export async function getMarketingCampaignDetailAction(
  campaignId: string
): Promise<ActionResult<MarketingCampaignDetailResponseDTO>> {
  try {
    const { context } = await requireMarketingPermission(
      'marketing.campaigns.view'
    );
    const cleanId = typeof campaignId === 'string' ? campaignId.trim() : '';
    if (!cleanId) {
      return { ok: false, error: 'Campaign identifier is required.' };
    }
    const data = await getMarketingCampaignDetailData(context, cleanId);
    if (!data) {
      return { ok: false, error: 'Campaign not found in this workspace.' };
    }
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: sanitizeErrorMessage(err, 'Unable to load campaign detail.'),
    };
  }
}

export async function createMarketingCampaignAction(
  rawInput: unknown
): Promise<ActionResult<{ id: string; code: string }>> {
  try {
    const { user, context } = await requireMarketingPermission(
      'marketing.campaigns.manage'
    );
    const parsed = createMarketingCampaignSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid campaign details.',
      };
    }
    return await createMarketingCampaignService(user, context, parsed.data);
  } catch (err) {
    return {
      ok: false,
      error: sanitizeErrorMessage(err, 'Unable to create campaign.'),
    };
  }
}

export async function updateMarketingCampaignAction(
  rawInput: unknown
): Promise<ActionResult<{ id: string }>> {
  try {
    const { user, context } = await requireMarketingPermission(
      'marketing.campaigns.manage'
    );
    const parsed = updateMarketingCampaignSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid campaign update.',
      };
    }
    return await updateMarketingCampaignService(user, context, parsed.data);
  } catch (err) {
    return {
      ok: false,
      error: sanitizeErrorMessage(err, 'Unable to update campaign.'),
    };
  }
}

export async function recordManualCampaignMetricAction(
  rawInput: unknown
): Promise<ActionResult> {
  try {
    const { user, context } = await requireMarketingPermission(
      'marketing.campaigns.manage'
    );
    const parsed = recordCampaignMetricSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid campaign metrics.',
      };
    }
    const res = await recordManualCampaignMetricService(user, context, parsed.data);
    return res.ok ? { ok: true, data: undefined } : res;
  } catch (err) {
    return {
      ok: false,
      error: sanitizeErrorMessage(err, 'Unable to save campaign metrics.'),
    };
  }
}

export async function getMarketingLeadsAttributionAction(
  rawQuery?: unknown
): Promise<ActionResult<MarketingLeadsOverviewResponseDTO>> {
  try {
    const { context } = await requireMarketingPermission('marketing.leads.view');
    const parsed = leadsQuerySchema.safeParse(rawQuery ?? {});
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid attribution query.',
      };
    }
    const data = await getMarketingLeadsAndAttributionData(context, parsed.data);
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: sanitizeErrorMessage(err, 'Unable to load leads and attribution.'),
    };
  }
}

export async function upsertMarketingAttributionAction(
  rawInput: unknown
): Promise<ActionResult<{ id: string }>> {
  try {
    const { user, context } = await requireMarketingPermission(
      'marketing.leads.manage'
    );
    const parsed = upsertAttributionSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid attribution payload.',
      };
    }
    return await upsertMarketingAttributionService(user, context, parsed.data);
  } catch (err) {
    return {
      ok: false,
      error: sanitizeErrorMessage(err, 'Unable to save attribution record.'),
    };
  }
}

export async function getMarketingBudgetRoiAction(): Promise<
  ActionResult<BudgetRoiResponseDTO>
> {
  try {
    const { context } = await requireMarketingPermission('marketing.budget.view');
    const data = await getMarketingBudgetAndRoiData(context);
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: sanitizeErrorMessage(err, 'Unable to load budget and ROI data.'),
    };
  }
}

export async function upsertMarketingBudgetAction(
  rawInput: unknown
): Promise<ActionResult<{ id: string }>> {
  try {
    const { user, context } = await requireMarketingPermission(
      'marketing.budget.manage'
    );
    const parsed = upsertBudgetSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid budget entry.',
      };
    }
    return await upsertMarketingBudgetService(user, context, parsed.data);
  } catch (err) {
    return {
      ok: false,
      error: sanitizeErrorMessage(err, 'Unable to save campaign budget.'),
    };
  }
}

export async function getPlatformIntegrationDataAction(
  platform: 'GOOGLE_ADS' | 'META_ADS'
): Promise<ActionResult<PlatformPortalDataDTO>> {
  try {
    const { context } = await requireMarketingPermission(
      'marketing.integrations.manage'
    );
    if (platform !== 'GOOGLE_ADS' && platform !== 'META_ADS') {
      return { ok: false, error: 'Invalid ad platform.' };
    }
    const data = await getPlatformIntegrationData(context, platform);
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: sanitizeErrorMessage(err, 'Unable to load platform integration.'),
    };
  }
}

export async function getAllMarketingIntegrationsAction() {
  try {
    const { context } = await requireMarketingPermission(
      'marketing.integrations.manage'
    );
    const data = await getAllIntegrationsHubData(context);
    return { ok: true as const, data };
  } catch (err) {
    return {
      ok: false as const,
      error: sanitizeErrorMessage(err, 'Unable to load marketing integrations.'),
    };
  }
}

export async function initiatePlatformOAuthAction(
  platform: 'GOOGLE_ADS' | 'META_ADS'
): Promise<ActionResult<{ authorizeUrl: string }>> {
  try {
    const { user, context } = await requireMarketingPermission(
      'marketing.integrations.manage'
    );
    if (platform !== 'GOOGLE_ADS' && platform !== 'META_ADS') {
      return { ok: false, error: 'Unsupported OAuth platform.' };
    }
    const res = startPlatformOAuthService({
      workspaceId: context.workspaceId,
      userId: user.id,
      platform,
    });
    if (!res.ok) return res;
    return { ok: true, data: { authorizeUrl: res.url } };
  } catch (err) {
    return {
      ok: false,
      error: sanitizeErrorMessage(err, 'Unable to start OAuth authorization.'),
    };
  }
}

export async function updatePlatformSubAccountAction(
  rawInput: unknown
): Promise<ActionResult> {
  try {
    const { user, context } = await requireMarketingPermission(
      'marketing.integrations.manage'
    );
    const parsed = selectPlatformSubAccountSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid account update.',
      };
    }
    const res = await updatePlatformSubAccountService(user, context, parsed.data);
    return res.ok ? { ok: true, data: undefined } : res;
  } catch (err) {
    return {
      ok: false,
      error: sanitizeErrorMessage(err, 'Unable to update ad account selection.'),
    };
  }
}

export async function triggerManualPlatformSyncAction(
  rawInput: unknown
): Promise<
  ActionResult<{
    deduplicated: boolean;
    campaignsSynced: number;
    metricsUpserted: number;
  }>
> {
  try {
    const { user, context } = await requireMarketingPermission(
      'marketing.integrations.manage'
    );
    const parsed = triggerPlatformSyncSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid sync parameters.',
      };
    }
    const res = await triggerManualPlatformSyncService(user, context, parsed.data);
    if (!res.ok) return res;
    return {
      ok: true,
      data: {
        deduplicated: res.deduplicated,
        campaignsSynced: res.campaignsSynced,
        metricsUpserted: res.metricsUpserted,
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: sanitizeErrorMessage(err, 'Synchronization failed.'),
    };
  }
}

export async function getMarketingReportAction(
  rawQuery?: unknown
): Promise<ActionResult<MarketingReportResponseDTO>> {
  try {
    const { context } = await requireMarketingPermission('marketing.reports.view');
    const parsed = reportQuerySchema.safeParse(rawQuery ?? {});
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid report query.',
      };
    }
    const data = await getMarketingReportData(context, parsed.data);
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: sanitizeErrorMessage(err, 'Unable to load Marketing report.'),
    };
  }
}

export async function exportMarketingReportCsvAction(
  rawQuery?: unknown
): Promise<ActionResult<{ filename: string; content: string }>> {
  try {
    const { context } = await requireMarketingPermission(
      'marketing.reports.export'
    );
    const parsed = reportQuerySchema.safeParse(rawQuery ?? {});
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid export parameters.',
      };
    }
    const report = await getMarketingReportData(context, parsed.data);
    return { ok: true, data: serializeMarketingReportCsv(report) };
  } catch (err) {
    return {
      ok: false,
      error: sanitizeErrorMessage(err, 'Unable to export Marketing CSV.'),
    };
  }
}
