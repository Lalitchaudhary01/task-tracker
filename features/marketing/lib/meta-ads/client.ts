import {
  createSignedMarketingOAuthState,
  resolveMarketingEncryptionKey,
} from '../token-crypto';
import type { PlatformConnectionReadinessDTO } from '../../types';

export interface MetaAdsEnvConfig {
  appId: string;
  appSecret: string;
  redirectUri: string;
  envSystemToken: string;
  envAdAccountId: string;
  missingVars: string[];
  oauthConfigured: boolean;
}

export function inspectMetaAdsConfig(
  env: Record<string, string | undefined> = process.env
): MetaAdsEnvConfig {
  const appId =
    env.META_APP_ID?.trim() || env.META_ADS_APP_ID?.trim() || '';
  const appSecret =
    env.META_APP_SECRET?.trim() || env.META_ADS_APP_SECRET?.trim() || '';
  const redirectUri = env.META_ADS_REDIRECT_URI?.trim() || '';
  const envSystemToken = env.META_ADS_ACCESS_TOKEN?.trim() || '';
  const envAdAccountId = env.META_AD_ACCOUNT_ID?.trim() || '';
  const hasEncKey = Boolean(resolveMarketingEncryptionKey(env));

  const missingVars: string[] = [];
  if (!appId) missingVars.push('META_APP_ID');
  if (!appSecret) missingVars.push('META_APP_SECRET');
  if (!redirectUri) missingVars.push('META_ADS_REDIRECT_URI');
  if (!hasEncKey) missingVars.push('MARKETING_ENCRYPTION_KEY');

  const oauthConfigured = Boolean(appId && appSecret && redirectUri && hasEncKey);

  return {
    appId,
    appSecret,
    redirectUri,
    envSystemToken,
    envAdAccountId,
    missingVars,
    oauthConfigured,
  };
}

export function evaluateMetaAdsReadiness(
  connectedCount: number,
  env: Record<string, string | undefined> = process.env
): PlatformConnectionReadinessDTO {
  const cfg = inspectMetaAdsConfig(env);
  if (connectedCount > 0 && cfg.oauthConfigured) {
    return {
      platform: 'META_ADS',
      label: 'Meta Marketing API',
      envConfigured: true,
      oauthConfigured: true,
      missingEnvKeys: [],
      connectedAccountsCount: connectedCount,
      status: 'CONNECTED',
      statusDetail: `${connectedCount} Meta Business Ad Account(s) authorized.`,
      requirementsNotice:
        'Uses Graph API v21.0 (`ads_read`, `business_management`) respecting App Review tiers and rate limits.',
    };
  }
  if (cfg.oauthConfigured) {
    return {
      platform: 'META_ADS',
      label: 'Meta Marketing API',
      envConfigured: true,
      oauthConfigured: true,
      missingEnvKeys: [],
      connectedAccountsCount: 0,
      status: 'PENDING_OAUTH',
      statusDetail:
        'Meta App credentials verified. Connect a Meta Business account and select your Facebook Page & Ad Account.',
      requirementsNotice:
        'Requires Meta App Review approval for `ads_read` / `ads_management` in Live mode.',
    };
  }
  return {
    platform: 'META_ADS',
    label: 'Meta Marketing API',
    envConfigured: false,
    oauthConfigured: false,
    missingEnvKeys: cfg.missingVars,
    connectedAccountsCount: connectedCount,
    status: 'CONFIGURATION_REQUIRED',
    statusDetail: `Pending server credentials: ${cfg.missingVars.join(', ')}. Real Meta insights sync remains disabled until configured.`,
    requirementsNotice:
      'Requires Meta Business App ID, App Secret, OAuth Redirect URI, and `ads_read` permission.',
  };
}

export function buildMetaAdsOAuthAuthorizeUrl(params: {
  workspaceId: string;
  userId: string;
  env?: Record<string, string | undefined>;
}): { ok: true; url: string } | { ok: false; error: string } {
  const env = params.env ?? process.env;
  const cfg = inspectMetaAdsConfig(env);
  if (!cfg.oauthConfigured) {
    return {
      ok: false,
      error: `Meta OAuth requires: ${cfg.missingVars.join(', ')}.`,
    };
  }

  let state: string;
  try {
    state = createSignedMarketingOAuthState(
      {
        workspaceId: params.workspaceId,
        userId: params.userId,
        platform: 'META_ADS',
      },
      env
    );
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to sign Meta OAuth state.',
    };
  }

  const url = new URL('https://www.facebook.com/v21.0/dialog/oauth');
  url.searchParams.set('client_id', cfg.appId);
  url.searchParams.set('redirect_uri', cfg.redirectUri);
  url.searchParams.set('scope', 'ads_read,business_management,pages_show_list');
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('state', state);

  return { ok: true, url: url.toString() };
}

export interface MetaSyncInsightRow {
  externalCampaignId: string;
  campaignName: string;
  status: 'ACTIVE' | 'PAUSED' | 'COMPLETED';
  adExternalId: string;
  adName: string;
  metricDate: string;
  impressions: number;
  reach: number;
  clicks: number;
  spendPaise: number;
  leadsCount: number;
  conversionsCount: number;
  revenuePaise: number;
}

export interface MetaApiTransport {
  fetchImpl?: typeof fetch;
}

export async function fetchMetaCampaignInsights(params: {
  accessToken: string;
  adAccountId: string;
  dateFrom: string;
  dateTo: string;
  transport?: MetaApiTransport;
}): Promise<
  | {
      ok: true;
      rows: MetaSyncInsightRow[];
      rateLimitHeader: string;
    }
  | { ok: false; error: string; rateLimited?: boolean }
> {
  const normalizedAcc = params.adAccountId.startsWith('act_')
    ? params.adAccountId
    : `act_${params.adAccountId.replace(/[^0-9]/g, '')}`;

  if (normalizedAcc === 'act_') {
    return { ok: false, error: 'Valid Meta Ad Account ID is required.' };
  }

  const url = new URL(
    `https://graph.facebook.com/v21.0/${encodeURIComponent(normalizedAcc)}/insights`
  );
  url.searchParams.set('level', 'ad');
  url.searchParams.set(
    'fields',
    'campaign_id,campaign_name,ad_id,ad_name,impressions,reach,clicks,spend,actions,action_values,date_start'
  );
  url.searchParams.set('time_increment', '1');
  url.searchParams.set(
    'time_range',
    JSON.stringify({ since: params.dateFrom, until: params.dateTo })
  );
  url.searchParams.set('limit', '200');
  url.searchParams.set('access_token', params.accessToken);

  const fetchFn = params.transport?.fetchImpl ?? fetch;
  const res = await fetchFn(url.toString(), { method: 'GET' });
  const rateLimitHeader =
    res.headers.get('x-business-use-case-usage') ||
    res.headers.get('x-app-usage') ||
    '{}';

  if (res.status === 429 || res.status === 613) {
    return {
      ok: false,
      rateLimited: true,
      error: 'Meta Graph API rate limit reached. Retry after usage window resets.',
    };
  }
  if (!res.ok) {
    return {
      ok: false,
      error: `Meta Marketing API returned HTTP ${res.status}.`,
    };
  }

  const json = (await res.json()) as {
    data?: Array<{
      campaign_id?: string;
      campaign_name?: string;
      ad_id?: string;
      ad_name?: string;
      impressions?: string;
      reach?: string;
      clicks?: string;
      spend?: string;
      date_start?: string;
      actions?: Array<{ action_type?: string; value?: string }>;
      action_values?: Array<{ action_type?: string; value?: string }>;
    }>;
  };

  const rows: MetaSyncInsightRow[] = (json.data ?? []).map((item) => {
    const actions = item.actions ?? [];
    const leadAction = actions.find(
      (a) =>
        a.action_type === 'lead' ||
        a.action_type === 'onsite_conversion.lead_grouped'
    );
    const convAction = actions.find(
      (a) =>
        a.action_type === 'purchase' ||
        a.action_type === 'offsite_conversion.fb_pixel_purchase' ||
        a.action_type === 'lead'
    );
    const revAction = (item.action_values ?? []).find(
      (a) =>
        a.action_type === 'purchase' ||
        a.action_type === 'offsite_conversion.fb_pixel_purchase'
    );

    return {
      externalCampaignId: String(item.campaign_id ?? ''),
      campaignName: String(item.campaign_name ?? 'Meta Ads Campaign'),
      status: 'ACTIVE',
      adExternalId: String(item.ad_id ?? 'CAMPAIGN_AGGREGATE'),
      adName: String(item.ad_name ?? ''),
      metricDate: String(item.date_start ?? params.dateTo),
      impressions: Math.max(0, Math.round(Number(item.impressions ?? 0))),
      reach: Math.max(0, Math.round(Number(item.reach ?? 0))),
      clicks: Math.max(0, Math.round(Number(item.clicks ?? 0))),
      spendPaise: Math.max(0, Math.round(Number(item.spend ?? 0) * 100)),
      leadsCount: Math.max(0, Math.round(Number(leadAction?.value ?? 0))),
      conversionsCount: Math.max(0, Math.round(Number(convAction?.value ?? 0))),
      revenuePaise: Math.max(0, Math.round(Number(revAction?.value ?? 0) * 100)),
    };
  });

  return {
    ok: true,
    rows: rows.filter((r) => Boolean(r.externalCampaignId)),
    rateLimitHeader,
  };
}
