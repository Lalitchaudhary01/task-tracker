import { NextRequest, NextResponse } from 'next/server';
import { requireMarketingPermission } from '@/features/marketing/lib/authorization';
import { inspectMetaAdsConfig } from '@/features/marketing/lib/meta-ads/client';
import { verifySignedMarketingOAuthState } from '@/features/marketing/lib/token-crypto';
import { saveEncryptedOAuthAccountConnection } from '@/features/marketing/services/integrations.service';

export async function GET(request: NextRequest) {
  try {
    const { user, context } = await requireMarketingPermission(
      'marketing.integrations.manage'
    );

    const code = request.nextUrl.searchParams.get('code')?.trim() || '';
    const state = request.nextUrl.searchParams.get('state')?.trim() || '';
    const oauthErr = request.nextUrl.searchParams.get('error')?.trim() || '';

    const redirectBase = new URL('/marketing/meta-ads', request.url);
    if (oauthErr) {
      redirectBase.searchParams.set('oauthError', oauthErr);
      return NextResponse.redirect(redirectBase);
    }

    const verifiedState = verifySignedMarketingOAuthState(state, 'META_ADS');
    if (
      !verifiedState ||
      verifiedState.userId !== user.id ||
      verifiedState.workspaceId !== context.workspaceId ||
      !code
    ) {
      redirectBase.searchParams.set('oauthError', 'Invalid or expired Meta OAuth state.');
      return NextResponse.redirect(redirectBase);
    }

    const cfg = inspectMetaAdsConfig();
    if (!cfg.oauthConfigured) {
      redirectBase.searchParams.set(
        'oauthError',
        'Meta Marketing API credentials are not configured.'
      );
      return NextResponse.redirect(redirectBase);
    }

    const tokenUrl = new URL('https://graph.facebook.com/v21.0/oauth/access_token');
    tokenUrl.searchParams.set('client_id', cfg.appId);
    tokenUrl.searchParams.set('client_secret', cfg.appSecret);
    tokenUrl.searchParams.set('redirect_uri', cfg.redirectUri);
    tokenUrl.searchParams.set('code', code);

    const tokenRes = await fetch(tokenUrl.toString());
    if (!tokenRes.ok) {
      redirectBase.searchParams.set(
        'oauthError',
        `Meta OAuth exchange failed (HTTP ${tokenRes.status}).`
      );
      return NextResponse.redirect(redirectBase);
    }

    const tokenJson = (await tokenRes.json()) as {
      access_token?: string;
      expires_in?: number;
    };
    if (!tokenJson.access_token) {
      redirectBase.searchParams.set('oauthError', 'Missing Meta access token.');
      return NextResponse.redirect(redirectBase);
    }

    let adAccountId = 'pending-selection';
    let adAccountName = 'Meta Business Account';
    let pageId: string | null = null;
    let pageName: string | null = null;

    try {
      const [adAccRes, pagesRes] = await Promise.all([
        fetch(
          `https://graph.facebook.com/v21.0/me/adaccounts?fields=id,name,account_status&access_token=${encodeURIComponent(tokenJson.access_token)}`
        ),
        fetch(
          `https://graph.facebook.com/v21.0/me/accounts?fields=id,name&access_token=${encodeURIComponent(tokenJson.access_token)}`
        ),
      ]);
      if (adAccRes.ok) {
        const adData = (await adAccRes.json()) as {
          data?: Array<{ id?: string; name?: string }>;
        };
        const firstAd = adData.data?.[0];
        if (firstAd?.id) {
          adAccountId = firstAd.id;
          adAccountName = firstAd.name || `Meta (${firstAd.id})`;
        }
      }
      if (pagesRes.ok) {
        const pageData = (await pagesRes.json()) as {
          data?: Array<{ id?: string; name?: string }>;
        };
        const firstPage = pageData.data?.[0];
        if (firstPage?.id) {
          pageId = firstPage.id;
          pageName = firstPage.name || null;
        }
      }
    } catch {
      // Proceed with pending selection if Graph sub-account enumeration fails
    }

    await saveEncryptedOAuthAccountConnection({
      workspaceId: context.workspaceId,
      userId: user.id,
      platform: 'META_ADS',
      accountName: adAccountName,
      externalAccountId: adAccountId,
      facebookPageId: pageId,
      facebookPageName: pageName,
      accessToken: tokenJson.access_token,
      expiresAt: tokenJson.expires_in
        ? new Date(Date.now() + tokenJson.expires_in * 1000)
        : null,
      oauthScope: 'ads_read,business_management,pages_show_list',
      appReviewTier: 'STANDARD',
    });

    redirectBase.searchParams.set('connected', '1');
    return NextResponse.redirect(redirectBase);
  } catch (err) {
    const redirectUrl = new URL('/marketing/meta-ads', request.url);
    redirectUrl.searchParams.set(
      'oauthError',
      err instanceof Error ? err.message : 'Meta OAuth connection failed.'
    );
    return NextResponse.redirect(redirectUrl);
  }
}
