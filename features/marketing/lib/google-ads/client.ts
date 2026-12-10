import {
  createSignedMarketingOAuthState,
  decryptMarketingOAuthToken,
  encryptMarketingOAuthToken,
  resolveMarketingEncryptionKey,
} from '../token-crypto';
import type { PlatformConnectionReadinessDTO } from '../../types';

export interface GoogleAdsEnvConfig {
  clientId: string;
  clientSecret: string;
  developerToken: string;
  redirectUri: string;
  loginCustomerId: string;
  missingVars: string[];
  oauthConfigured: boolean;
  apiConfigured: boolean;
}

export function inspectGoogleAdsConfig(
  env: Record<string, string | undefined> = process.env
): GoogleAdsEnvConfig {
  const clientId = env.GOOGLE_ADS_CLIENT_ID?.trim() || '';
  const clientSecret = env.GOOGLE_ADS_CLIENT_SECRET?.trim() || '';
  const developerToken = env.GOOGLE_ADS_DEVELOPER_TOKEN?.trim() || '';
  const redirectUri = env.GOOGLE_ADS_REDIRECT_URI?.trim() || '';
  const loginCustomerId = env.GOOGLE_ADS_LOGIN_CUSTOMER_ID?.trim() || '';
  const hasEncKey = Boolean(resolveMarketingEncryptionKey(env));

  const missingVars: string[] = [];
  if (!clientId) missingVars.push('GOOGLE_ADS_CLIENT_ID');
  if (!clientSecret) missingVars.push('GOOGLE_ADS_CLIENT_SECRET');
  if (!redirectUri) missingVars.push('GOOGLE_ADS_REDIRECT_URI');
  if (!developerToken) missingVars.push('GOOGLE_ADS_DEVELOPER_TOKEN');
  if (!hasEncKey) missingVars.push('MARKETING_ENCRYPTION_KEY');

  const oauthConfigured = Boolean(clientId && clientSecret && redirectUri && hasEncKey);
  const apiConfigured = Boolean(oauthConfigured && developerToken);

  return {
    clientId,
    clientSecret,
    developerToken,
    redirectUri,
    loginCustomerId,
    missingVars,
    oauthConfigured,
    apiConfigured,
  };
}

export function evaluateGoogleAdsReadiness(
  connectedCount: number,
  env: Record<string, string | undefined> = process.env
): PlatformConnectionReadinessDTO {
  const cfg = inspectGoogleAdsConfig(env);
  if (connectedCount > 0 && cfg.apiConfigured) {
    return {
      platform: 'GOOGLE_ADS',
      label: 'Google Ads API',
      envConfigured: true,
      oauthConfigured: true,
      missingEnvKeys: [],
      connectedAccountsCount: connectedCount,
      status: 'CONNECTED',
      statusDetail: `${connectedCount} Google Ads account(s) authorized.`,
      requirementsNotice:
        'Using official Google Ads API v18 GAQL queries via OAuth 2.0 encrypted credentials.',
    };
  }
  if (cfg.oauthConfigured && cfg.apiConfigured) {
    return {
      platform: 'GOOGLE_ADS',
      label: 'Google Ads API',
      envConfigured: true,
      oauthConfigured: true,
      missingEnvKeys: [],
      connectedAccountsCount: 0,
      status: 'PENDING_OAUTH',
      statusDetail:
        'OAuth credentials and developer token configured. Complete Google Ads OAuth authorization to link an Ads customer account.',
      requirementsNotice:
        'Requires Google Ads API OAuth consent (`https://www.googleapis.com/auth/adwords`).',
    };
  }
  return {
    platform: 'GOOGLE_ADS',
    label: 'Google Ads API',
    envConfigured: false,
    oauthConfigured: cfg.oauthConfigured,
    missingEnvKeys: cfg.missingVars,
    connectedAccountsCount: connectedCount,
    status: 'CONFIGURATION_REQUIRED',
    statusDetail: `Pending server configuration: ${cfg.missingVars.join(', ')}. Real API sync remains disabled until configured.`,
    requirementsNotice:
      'Requires approved Google Ads Developer Token and OAuth 2.0 client credentials.',
  };
}

export function buildGoogleAdsOAuthAuthorizeUrl(params: {
  workspaceId: string;
  userId: string;
  env?: Record<string, string | undefined>;
}): { ok: true; url: string } | { ok: false; error: string } {
  const env = params.env ?? process.env;
  const cfg = inspectGoogleAdsConfig(env);
  if (!cfg.oauthConfigured) {
    return {
      ok: false,
      error: `Google Ads OAuth requires: ${cfg.missingVars.join(', ')}.`,
    };
  }

  let state: string;
  try {
    state = createSignedMarketingOAuthState(
      {
        workspaceId: params.workspaceId,
        userId: params.userId,
        platform: 'GOOGLE_ADS',
      },
      env
    );
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to sign OAuth state.',
    };
  }

  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.searchParams.set('client_id', cfg.clientId);
  url.searchParams.set('redirect_uri', cfg.redirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', 'https://www.googleapis.com/auth/adwords');
  url.searchParams.set('access_type', 'offline');
  url.searchParams.set('prompt', 'consent');
  url.searchParams.set('state', state);

  return { ok: true, url: url.toString() };
}

export interface GoogleAdsSyncCampaignMetricRow {
  externalCampaignId: string;
  campaignName: string;
  status: 'ACTIVE' | 'PAUSED' | 'COMPLETED';
  metricDate: string;
  impressions: number;
  clicks: number;
  spendPaise: number;
  conversionsCount: number;
  revenuePaise: number;
}

export interface GoogleAdsApiTransport {
  fetchImpl?: typeof fetch;
}

async function fetchWithRetry(
  fetchImpl: typeof fetch,
  input: string,
  init: RequestInit,
  attempts = 2
): Promise<Response> {
  let lastRes: Response | null = null;
  for (let i = 0; i < attempts; i += 1) {
    const res = await fetchImpl(input, init);
    lastRes = res;
    if (res.ok || (res.status !== 429 && res.status < 500)) {
      return res;
    }
  }
  return lastRes!;
}

export async function refreshGoogleAdsAccessToken(params: {
  encryptedRefreshToken: string;
  refreshTokenIv: string;
  refreshTokenTag: string;
  workspaceId: string;
  env?: Record<string, string | undefined>;
  transport?: GoogleAdsApiTransport;
}): Promise<
  | {
      ok: true;
      accessToken: string;
      expiresAt: Date;
      encryptedBundle: ReturnType<typeof encryptMarketingOAuthToken>;
    }
  | { ok: false; error: string }
> {
  const env = params.env ?? process.env;
  const cfg = inspectGoogleAdsConfig(env);
  if (!cfg.oauthConfigured) {
    return {
      ok: false,
      error: `Google Ads OAuth not configured (${cfg.missingVars.join(', ')}).`,
    };
  }

  const refreshToken = decryptMarketingOAuthToken(
    {
      ciphertext: params.encryptedRefreshToken,
      iv: params.refreshTokenIv,
      tag: params.refreshTokenTag,
    },
    params.workspaceId,
    'GOOGLE_ADS',
    env
  );

  const fetchFn = params.transport?.fetchImpl ?? fetch;
  const body = new URLSearchParams({
    client_id: cfg.clientId,
    client_secret: cfg.clientSecret,
    refresh_token: refreshToken,
    grant_type: 'refresh_token',
  });

  const res = await fetchWithRetry(fetchFn, 'https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });

  if (!res.ok) {
    return {
      ok: false,
      error: `Google OAuth token refresh failed with HTTP ${res.status}.`,
    };
  }

  const json = (await res.json()) as {
    access_token?: string;
    expires_in?: number;
  };
  if (!json.access_token) {
    return {
      ok: false,
      error: 'Google OAuth refresh response did not return an access_token.',
    };
  }

  const encryptedBundle = encryptMarketingOAuthToken(
    json.access_token,
    params.workspaceId,
    'GOOGLE_ADS',
    env
  );
  const expiresAt = new Date(
    Date.now() + Math.max(60, Number(json.expires_in ?? 3500)) * 1000
  );

  return { ok: true, accessToken: json.access_token, expiresAt, encryptedBundle };
}

export async function fetchGoogleAdsCampaignMetrics(params: {
  accessToken: string;
  customerId: string;
  managerCustomerId?: string | null;
  dateFrom: string;
  dateTo: string;
  env?: Record<string, string | undefined>;
  transport?: GoogleAdsApiTransport;
}): Promise<
  | { ok: true; rows: GoogleAdsSyncCampaignMetricRow[] }
  | { ok: false; error: string; rateLimited?: boolean }
> {
  const env = params.env ?? process.env;
  const cfg = inspectGoogleAdsConfig(env);
  if (!cfg.developerToken) {
    return {
      ok: false,
      error: 'GOOGLE_ADS_DEVELOPER_TOKEN is required to query Google Ads API.',
    };
  }

  const cleanCustomerId = params.customerId.replace(/[^0-9]/g, '');
  if (!cleanCustomerId) {
    return { ok: false, error: 'Valid numeric Google Ads Customer ID is required.' };
  }

  const gaql = `
    SELECT
      campaign.id,
      campaign.name,
      campaign.status,
      segments.date,
      metrics.impressions,
      metrics.clicks,
      metrics.cost_micros,
      metrics.conversions,
      metrics.conversions_value
    FROM campaign
    WHERE segments.date BETWEEN '${params.dateFrom}' AND '${params.dateTo}'
      AND campaign.status != 'REMOVED'
  `.trim();

  const headers: Record<string, string> = {
    Authorization: `Bearer ${params.accessToken}`,
    'developer-token': cfg.developerToken,
    'Content-Type': 'application/json',
  };
  const cleanMcc = (params.managerCustomerId || cfg.loginCustomerId).replace(
    /[^0-9]/g,
    ''
  );
  if (cleanMcc) {
    headers['login-customer-id'] = cleanMcc;
  }

  const fetchFn = params.transport?.fetchImpl ?? fetch;
  const res = await fetchWithRetry(
    fetchFn,
    `https://googleads.googleapis.com/v18/customers/${cleanCustomerId}/googleAds:search`,
    {
      method: 'POST',
      headers,
      body: JSON.stringify({ query: gaql }),
    }
  );

  if (res.status === 429) {
    return {
      ok: false,
      rateLimited: true,
      error: 'Google Ads API rate limit reached (HTTP 429). Retry later.',
    };
  }
  if (!res.ok) {
    return {
      ok: false,
      error: `Google Ads API request failed with HTTP ${res.status}.`,
    };
  }

  const payload = (await res.json()) as {
    results?: Array<{
      campaign?: { id?: string; name?: string; status?: string };
      segments?: { date?: string };
      metrics?: {
        impressions?: string | number;
        clicks?: string | number;
        costMicros?: string | number;
        conversions?: number;
        conversionsValue?: number;
      };
    }>;
  };

  const rows: GoogleAdsSyncCampaignMetricRow[] = (payload.results ?? []).map(
    (entry) => {
      const costMicros = Number(entry.metrics?.costMicros ?? 0);
      // 1 unit = 1_000_000 micros; 1 unit = 100 paise -> micros / 10_000
      const spendPaise = Math.max(0, Math.round(costMicros / 10_000));
      const convValue = Number(entry.metrics?.conversionsValue ?? 0);
      const revenuePaise = Math.max(0, Math.round(convValue * 100));
      const rawStatus = entry.campaign?.status ?? 'ENABLED';
      const status: GoogleAdsSyncCampaignMetricRow['status'] =
        rawStatus === 'PAUSED'
          ? 'PAUSED'
          : rawStatus === 'REMOVED'
            ? 'COMPLETED'
            : 'ACTIVE';

      return {
        externalCampaignId: String(entry.campaign?.id ?? ''),
        campaignName: String(entry.campaign?.name ?? 'Google Ads Campaign'),
        status,
        metricDate: String(entry.segments?.date ?? params.dateTo),
        impressions: Math.max(0, Math.round(Number(entry.metrics?.impressions ?? 0))),
        clicks: Math.max(0, Math.round(Number(entry.metrics?.clicks ?? 0))),
        spendPaise,
        conversionsCount: Math.max(
          0,
          Math.round(Number(entry.metrics?.conversions ?? 0))
        ),
        revenuePaise,
      };
    }
  );

  return { ok: true, rows: rows.filter((r) => Boolean(r.externalCampaignId)) };
}
