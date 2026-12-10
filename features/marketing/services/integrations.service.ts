import { createHash } from 'node:crypto';
import { recordAuditLog } from '@/lib/audit';
import { prisma } from '@/lib/prisma';
import type { AuthUser } from '@/lib/rbac';
import { runAfterResponseSafely } from '@/lib/server-after';
import {
  buildGoogleAdsOAuthAuthorizeUrl,
  evaluateGoogleAdsReadiness,
  fetchGoogleAdsCampaignMetrics,
  refreshGoogleAdsAccessToken,
  type GoogleAdsApiTransport,
} from '../lib/google-ads/client';
import {
  buildMetaAdsOAuthAuthorizeUrl,
  evaluateMetaAdsReadiness,
  fetchMetaCampaignInsights,
  type MetaApiTransport,
} from '../lib/meta-ads/client';
import { evaluateSalesCrmReadiness } from '../lib/crm-connector/client';
import {
  decryptMarketingOAuthToken,
  encryptMarketingOAuthToken,
} from '../lib/token-crypto';
import {
  findMarketingAccountTokenBundle,
  findMarketingAttributions,
  findMarketingCampaigns,
  findMarketingPlatformAccounts,
  findMarketingSyncLogs,
  isMarketingTableMissingError,
  upsertCampaignMetricRecord,
} from '../repositories/marketing.repository';
import { buildEnrichedCampaigns } from './marketing-dashboard.service';
import type {
  MarketingCampaignDTO,
  MarketingPlatformAccountDTO,
  MarketingPlatformType,
  MarketingPortalContextDTO,
  MarketingSyncLogDTO,
  PlatformConnectionReadinessDTO,
} from '../types';

export interface PlatformPortalDataDTO {
  context: MarketingPortalContextDTO;
  readiness: PlatformConnectionReadinessDTO;
  accounts: MarketingPlatformAccountDTO[];
  campaigns: MarketingCampaignDTO[];
  syncLogs: MarketingSyncLogDTO[];
}

export async function getPlatformIntegrationData(
  context: MarketingPortalContextDTO,
  platform: 'GOOGLE_ADS' | 'META_ADS'
): Promise<PlatformPortalDataDTO> {
  const emptyReadiness =
    platform === 'GOOGLE_ADS'
      ? evaluateGoogleAdsReadiness(0)
      : evaluateMetaAdsReadiness(0);

  try {
    const [accounts, campaigns, metrics, attributions, syncLogs] =
      await Promise.all([
        findMarketingPlatformAccounts({
          workspaceId: context.workspaceId,
          platform,
        }),
        findMarketingCampaigns({
          workspaceId: context.workspaceId,
          platform,
        }),
        prisma.marketingCampaignMetric.findMany({
          where: { workspaceId: context.workspaceId },
          include: {
            campaign: { select: { code: true, name: true, platform: true } },
          },
        }),
        findMarketingAttributions({ workspaceId: context.workspaceId }),
        findMarketingSyncLogs({
          workspaceId: context.workspaceId,
          platform,
          limit: 20,
        }),
      ]);

    const connectedCount = accounts.filter(
      (a) => a.status === 'CONNECTED'
    ).length;

    const readiness =
      platform === 'GOOGLE_ADS'
        ? evaluateGoogleAdsReadiness(connectedCount)
        : evaluateMetaAdsReadiness(connectedCount);

    return {
      context,
      readiness,
      accounts,
      campaigns: buildEnrichedCampaigns({
        campaigns,
        metrics,
        attributions,
      }),
      syncLogs,
    };
  } catch (err) {
    if (!isMarketingTableMissingError(err)) throw err;
    return {
      context: { ...context, schemaPendingSync: true },
      readiness: emptyReadiness,
      accounts: [],
      campaigns: [],
      syncLogs: [],
    };
  }
}

export async function getAllIntegrationsHubData(
  context: MarketingPortalContextDTO
): Promise<{
  context: MarketingPortalContextDTO;
  readiness: PlatformConnectionReadinessDTO[];
  accounts: MarketingPlatformAccountDTO[];
  syncLogs: MarketingSyncLogDTO[];
}> {
  try {
    const [accounts, syncLogs, attributions] = await Promise.all([
      findMarketingPlatformAccounts({ workspaceId: context.workspaceId }),
      findMarketingSyncLogs({ workspaceId: context.workspaceId, limit: 30 }),
      findMarketingAttributions({ workspaceId: context.workspaceId }),
    ]);

    const googleConnected = accounts.filter(
      (a) => a.platform === 'GOOGLE_ADS' && a.status === 'CONNECTED'
    ).length;
    const metaConnected = accounts.filter(
      (a) => a.platform === 'META_ADS' && a.status === 'CONNECTED'
    ).length;
    const crmLinked = attributions.filter((a) =>
      Boolean(a.externalLeadId || a.crmDealId)
    ).length;

    return {
      context,
      readiness: [
        evaluateGoogleAdsReadiness(googleConnected),
        evaluateMetaAdsReadiness(metaConnected),
        evaluateSalesCrmReadiness(crmLinked),
      ],
      accounts,
      syncLogs,
    };
  } catch (err) {
    if (!isMarketingTableMissingError(err)) throw err;
    return {
      context: { ...context, schemaPendingSync: true },
      readiness: [
        evaluateGoogleAdsReadiness(0),
        evaluateMetaAdsReadiness(0),
        evaluateSalesCrmReadiness(0),
      ],
      accounts: [],
      syncLogs: [],
    };
  }
}

export function startPlatformOAuthService(params: {
  workspaceId: string;
  userId: string;
  platform: 'GOOGLE_ADS' | 'META_ADS';
}) {
  if (params.platform === 'GOOGLE_ADS') {
    return buildGoogleAdsOAuthAuthorizeUrl(params);
  }
  return buildMetaAdsOAuthAuthorizeUrl(params);
}

export async function saveEncryptedOAuthAccountConnection(params: {
  workspaceId: string;
  userId: string;
  platform: 'GOOGLE_ADS' | 'META_ADS';
  accountName: string;
  externalAccountId: string;
  accessToken: string;
  refreshToken?: string;
  expiresAt?: Date | null;
  oauthScope: string;
  managerAccountId?: string | null;
  facebookPageId?: string | null;
  facebookPageName?: string | null;
  appReviewTier?: string;
  env?: Record<string, string | undefined>;
}) {
  const accessBundle = encryptMarketingOAuthToken(
    params.accessToken,
    params.workspaceId,
    params.platform,
    params.env
  );
  const refreshBundle = params.refreshToken
    ? encryptMarketingOAuthToken(
        params.refreshToken,
        params.workspaceId,
        params.platform,
        params.env
      )
    : null;

  return prisma.marketingPlatformAccount.upsert({
    where: {
      workspaceId_platform_externalAccountId: {
        workspaceId: params.workspaceId,
        platform: params.platform,
        externalAccountId: params.externalAccountId,
      },
    },
    update: {
      accountName: params.accountName,
      status: 'CONNECTED',
      oauthScope: params.oauthScope,
      ...(params.appReviewTier ? { appReviewTier: params.appReviewTier } : {}),
      ...(params.managerAccountId !== undefined
        ? { managerAccountId: params.managerAccountId }
        : {}),
      ...(params.facebookPageId !== undefined
        ? { facebookPageId: params.facebookPageId }
        : {}),
      ...(params.facebookPageName !== undefined
        ? { facebookPageName: params.facebookPageName }
        : {}),
      encryptedAccessToken: accessBundle.ciphertext,
      accessTokenIv: accessBundle.iv,
      accessTokenTag: accessBundle.tag,
      ...(refreshBundle
        ? {
            encryptedRefreshToken: refreshBundle.ciphertext,
            refreshTokenIv: refreshBundle.iv,
            refreshTokenTag: refreshBundle.tag,
          }
        : {}),
      tokenExpiresAt: params.expiresAt ?? null,
      connectedById: params.userId,
      lastSyncError: '',
    },
    create: {
      workspaceId: params.workspaceId,
      platform: params.platform,
      accountName: params.accountName,
      externalAccountId: params.externalAccountId,
      managerAccountId: params.managerAccountId ?? null,
      facebookPageId: params.facebookPageId ?? null,
      facebookPageName: params.facebookPageName ?? null,
      status: 'CONNECTED',
      oauthScope: params.oauthScope,
      appReviewTier: params.appReviewTier ?? 'STANDARD',
      encryptedAccessToken: accessBundle.ciphertext,
      accessTokenIv: accessBundle.iv,
      accessTokenTag: accessBundle.tag,
      encryptedRefreshToken: refreshBundle?.ciphertext ?? '',
      refreshTokenIv: refreshBundle?.iv ?? '',
      refreshTokenTag: refreshBundle?.tag ?? '',
      tokenExpiresAt: params.expiresAt ?? null,
      connectedById: params.userId,
    },
    select: { id: true, accountName: true, externalAccountId: true },
  });
}

export async function updatePlatformSubAccountService(
  user: AuthUser,
  context: MarketingPortalContextDTO,
  input: {
    platformAccountId: string;
    externalAccountId?: string;
    accountName?: string;
    facebookPageId?: string | null;
    facebookPageName?: string | null;
    managerAccountId?: string | null;
  }
) {
  try {
    const existing = await prisma.marketingPlatformAccount.findFirst({
      where: {
        id: input.platformAccountId,
        workspaceId: context.workspaceId,
      },
      select: { id: true, platform: true, accountName: true },
    });
    if (!existing) {
      return { ok: false as const, error: 'Platform account not found in workspace.' };
    }

    await prisma.marketingPlatformAccount.update({
      where: { id: existing.id },
      data: {
        ...(input.externalAccountId !== undefined && {
          externalAccountId: input.externalAccountId.trim(),
        }),
        ...(input.accountName !== undefined && {
          accountName: input.accountName.trim(),
        }),
        ...(input.facebookPageId !== undefined && {
          facebookPageId: input.facebookPageId,
        }),
        ...(input.facebookPageName !== undefined && {
          facebookPageName: input.facebookPageName,
        }),
        ...(input.managerAccountId !== undefined && {
          managerAccountId: input.managerAccountId,
        }),
      },
    });

    await runAfterResponseSafely('marketing:account:update', async () => {
      await recordAuditLog({
        actor: user,
        action: 'MARKETING_PLATFORM_ACCOUNT_UPDATED',
        targetType: 'MARKETING_PLATFORM_ACCOUNT',
        targetId: existing.id,
        targetLabel: input.accountName || existing.accountName,
        metadata: { workspaceId: context.workspaceId, platform: existing.platform },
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

export async function triggerManualPlatformSyncService(
  user: AuthUser,
  context: MarketingPortalContextDTO,
  input: {
    platform: 'GOOGLE_ADS' | 'META_ADS';
    platformAccountId: string;
    dateFrom: string;
    dateTo: string;
    idempotencyKey?: string;
  },
  deps?: {
    googleTransport?: GoogleAdsApiTransport;
    metaTransport?: MetaApiTransport;
    env?: Record<string, string | undefined>;
  }
) {
  const env = deps?.env ?? process.env;
  const computedIdempKey =
    input.idempotencyKey ||
    createHash('sha256')
      .update(
        `${context.workspaceId}:${input.platform}:${input.platformAccountId}:${input.dateFrom}:${input.dateTo}`
      )
      .digest('hex')
      .slice(0, 32);

  try {
    const existingSync = await prisma.marketingSyncLog.findUnique({
      where: {
        workspaceId_idempotencyKey: {
          workspaceId: context.workspaceId,
          idempotencyKey: computedIdempKey,
        },
      },
      select: { id: true, status: true, campaignsSynced: true, metricsUpserted: true },
    });

    if (
      existingSync &&
      (existingSync.status === 'COMPLETED' || existingSync.status === 'RUNNING')
    ) {
      return {
        ok: true as const,
        deduplicated: true,
        campaignsSynced: existingSync.campaignsSynced,
        metricsUpserted: existingSync.metricsUpserted,
      };
    }

    const tokenBundle = await findMarketingAccountTokenBundle(
      context.workspaceId,
      input.platformAccountId
    );
    if (!tokenBundle || tokenBundle.platform !== input.platform) {
      return {
        ok: false as const,
        error: 'Authorized platform account not found in this workspace.',
      };
    }
    if (tokenBundle.status !== 'CONNECTED' || !tokenBundle.encryptedAccessToken) {
      return {
        ok: false as const,
        error:
          'Account authorization is pending. Complete OAuth connection before triggering synchronization.',
      };
    }

    let accessToken = decryptMarketingOAuthToken(
      {
        ciphertext: tokenBundle.encryptedAccessToken,
        iv: tokenBundle.accessTokenIv,
        tag: tokenBundle.accessTokenTag,
      },
      context.workspaceId,
      input.platform,
      env
    );

    const syncLog = await prisma.marketingSyncLog.create({
      data: {
        workspaceId: context.workspaceId,
        platformAccountId: tokenBundle.id,
        platform: input.platform,
        syncType: 'MANUAL_SYNC',
        status: 'RUNNING',
        idempotencyKey: computedIdempKey,
        triggeredById: user.id,
      },
      select: { id: true },
    });

    let campaignsSynced = 0;
    let metricsUpserted = 0;
    let adsSynced = 0;
    let rateLimitInfoJson = '{}';

    if (input.platform === 'GOOGLE_ADS') {
      if (
        tokenBundle.tokenExpiresAt &&
        tokenBundle.tokenExpiresAt.getTime() < Date.now() + 60_000 &&
        tokenBundle.encryptedRefreshToken
      ) {
        const refreshed = await refreshGoogleAdsAccessToken({
          encryptedRefreshToken: tokenBundle.encryptedRefreshToken,
          refreshTokenIv: tokenBundle.refreshTokenIv,
          refreshTokenTag: tokenBundle.refreshTokenTag,
          workspaceId: context.workspaceId,
          env,
          transport: deps?.googleTransport,
        });
        if (!refreshed.ok) {
          await prisma.marketingSyncLog.update({
            where: { id: syncLog.id },
            data: {
              status: 'FAILED',
              errorSummary: refreshed.error,
              completedAt: new Date(),
            },
          });
          return { ok: false as const, error: refreshed.error };
        }
        accessToken = refreshed.accessToken;
        await prisma.marketingPlatformAccount.update({
          where: { id: tokenBundle.id },
          data: {
            encryptedAccessToken: refreshed.encryptedBundle.ciphertext,
            accessTokenIv: refreshed.encryptedBundle.iv,
            accessTokenTag: refreshed.encryptedBundle.tag,
            tokenExpiresAt: refreshed.expiresAt,
          },
        });
      }

      const apiRes = await fetchGoogleAdsCampaignMetrics({
        accessToken,
        customerId: tokenBundle.externalAccountId,
        managerCustomerId: tokenBundle.managerAccountId,
        dateFrom: input.dateFrom,
        dateTo: input.dateTo,
        env,
        transport: deps?.googleTransport,
      });

      if (!apiRes.ok) {
        await Promise.all([
          prisma.marketingSyncLog.update({
            where: { id: syncLog.id },
            data: {
              status: 'FAILED',
              errorSummary: apiRes.error,
              completedAt: new Date(),
            },
          }),
          prisma.marketingPlatformAccount.update({
            where: { id: tokenBundle.id },
            data: {
              lastSyncedAt: new Date(),
              lastSyncStatus: 'FAILED',
              lastSyncError: apiRes.error,
            },
          }),
        ]);
        return { ok: false as const, error: apiRes.error };
      }

      const seenCampaignIds = new Set<string>();
      for (const row of apiRes.rows) {
        let localCampaign = await prisma.marketingCampaign.findFirst({
          where: {
            workspaceId: context.workspaceId,
            platform: 'GOOGLE_ADS',
            externalCampaignId: row.externalCampaignId,
          },
          select: { id: true },
        });
        if (!localCampaign) {
          localCampaign = await prisma.marketingCampaign.create({
            data: {
              workspaceId: context.workspaceId,
              code: `GADS-${row.externalCampaignId.slice(-6)}`,
              name: row.campaignName,
              platform: 'GOOGLE_ADS',
              status: row.status,
              externalCampaignId: row.externalCampaignId,
              platformAccountId: tokenBundle.id,
              startDate: input.dateFrom,
              utmSource: 'google',
              utmMedium: 'cpc',
              utmCampaign: row.campaignName.toLowerCase().replace(/\s+/g, '_'),
              createdById: user.id,
            },
            select: { id: true },
          });
        }
        seenCampaignIds.add(localCampaign.id);
        await upsertCampaignMetricRecord({
          workspaceId: context.workspaceId,
          campaignId: localCampaign.id,
          platformAccountId: tokenBundle.id,
          metricDate: row.metricDate,
          impressions: row.impressions,
          reach: 0,
          clicks: row.clicks,
          spendPaise: row.spendPaise,
          leadsCount: row.conversionsCount,
          conversionsCount: row.conversionsCount,
          revenuePaise: row.revenuePaise,
          sourceType: 'GOOGLE_ADS_API',
        });
        metricsUpserted += 1;
      }
      campaignsSynced = seenCampaignIds.size;
    } else {
      const metaRes = await fetchMetaCampaignInsights({
        accessToken,
        adAccountId: tokenBundle.externalAccountId,
        dateFrom: input.dateFrom,
        dateTo: input.dateTo,
        transport: deps?.metaTransport,
      });

      if (!metaRes.ok) {
        await Promise.all([
          prisma.marketingSyncLog.update({
            where: { id: syncLog.id },
            data: {
              status: 'FAILED',
              errorSummary: metaRes.error,
              completedAt: new Date(),
            },
          }),
          prisma.marketingPlatformAccount.update({
            where: { id: tokenBundle.id },
            data: {
              lastSyncedAt: new Date(),
              lastSyncStatus: 'FAILED',
              lastSyncError: metaRes.error,
            },
          }),
        ]);
        return { ok: false as const, error: metaRes.error };
      }

      rateLimitInfoJson = metaRes.rateLimitHeader;
      const seenCampaignIds = new Set<string>();
      const seenAdIds = new Set<string>();

      for (const row of metaRes.rows) {
        let localCampaign = await prisma.marketingCampaign.findFirst({
          where: {
            workspaceId: context.workspaceId,
            platform: 'META_ADS',
            externalCampaignId: row.externalCampaignId,
          },
          select: { id: true },
        });
        if (!localCampaign) {
          localCampaign = await prisma.marketingCampaign.create({
            data: {
              workspaceId: context.workspaceId,
              code: `META-${row.externalCampaignId.slice(-6)}`,
              name: row.campaignName,
              platform: 'META_ADS',
              status: row.status,
              externalCampaignId: row.externalCampaignId,
              platformAccountId: tokenBundle.id,
              startDate: input.dateFrom,
              utmSource: 'meta',
              utmMedium: 'paid_social',
              utmCampaign: row.campaignName.toLowerCase().replace(/\s+/g, '_'),
              createdById: user.id,
            },
            select: { id: true },
          });
        }
        seenCampaignIds.add(localCampaign.id);
        seenAdIds.add(row.adExternalId);
        await upsertCampaignMetricRecord({
          workspaceId: context.workspaceId,
          campaignId: localCampaign.id,
          platformAccountId: tokenBundle.id,
          metricDate: row.metricDate,
          impressions: row.impressions,
          reach: row.reach,
          clicks: row.clicks,
          spendPaise: row.spendPaise,
          leadsCount: row.leadsCount,
          conversionsCount: row.conversionsCount,
          revenuePaise: row.revenuePaise,
          sourceType: 'META_MARKETING_API',
          adExternalId: row.adExternalId,
          adName: row.adName,
        });
        metricsUpserted += 1;
      }
      campaignsSynced = seenCampaignIds.size;
      adsSynced = seenAdIds.size;
    }

    await Promise.all([
      prisma.marketingSyncLog.update({
        where: { id: syncLog.id },
        data: {
          status: 'COMPLETED',
          campaignsSynced,
          metricsUpserted,
          adsSynced,
          rateLimitInfoJson,
          completedAt: new Date(),
        },
      }),
      prisma.marketingPlatformAccount.update({
        where: { id: tokenBundle.id },
        data: {
          lastSyncedAt: new Date(),
          lastSyncStatus: 'COMPLETED',
          lastSyncError: '',
        },
      }),
    ]);

    await runAfterResponseSafely('marketing:sync:complete', async () => {
      await recordAuditLog({
        actor: user,
        action: 'MARKETING_PLATFORM_SYNC_COMPLETED',
        targetType: 'MARKETING_PLATFORM_ACCOUNT',
        targetId: tokenBundle.id,
        targetLabel: tokenBundle.accountName,
        metadata: {
          workspaceId: context.workspaceId,
          platform: input.platform,
          campaignsSynced,
          metricsUpserted,
        },
      });
    });

    return {
      ok: true as const,
      deduplicated: false,
      campaignsSynced,
      metricsUpserted,
    };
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

export function disconnectMarketingAccountNotice(platform: MarketingPlatformType) {
  return `Disconnected ${platform} account.`;
}
