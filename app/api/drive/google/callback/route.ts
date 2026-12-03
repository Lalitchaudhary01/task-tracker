import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { AuthError, requireAdmin } from '@/lib/rbac';
import { recordDriveActivityLog } from '@/features/drive-management/lib/audit';
import {
  exchangeOAuthCodeForTokens,
  fetchGoogleAboutUser,
  inspectGoogleDriveEnvConfig,
} from '@/features/drive-management/lib/google-drive/auth';
import { redactGoogleCredentials } from '@/features/drive-management/lib/google-drive/errors';
import {
  encryptGoogleToken,
  verifyOAuthStateToken,
} from '@/features/drive-management/lib/google-drive/tokens';

const WORKSPACE_ID = 'default';

function redirectWithStatus(request: NextRequest, params: Record<string, string>) {
  const url = new URL('/admin/drive-management/shared-drives', request.url);
  for (const [k, v] of Object.entries(params)) {
    url.searchParams.set(k, v);
  }
  return NextResponse.redirect(url);
}

export async function GET(request: NextRequest) {
  try {
    const admin = await requireAdmin();
    const { searchParams } = request.nextUrl;
    const oauthError = searchParams.get('error');
    const code = searchParams.get('code') ?? '';
    const state = searchParams.get('state') ?? '';

    if (oauthError) {
      return redirectWithStatus(request, {
        googleAuthError: `Google authorization was declined (${oauthError}).`,
      });
    }

    if (!code || !state) {
      return redirectWithStatus(request, {
        googleAuthError: 'Missing OAuth authorization code or state parameter.',
      });
    }

    const envCfg = inspectGoogleDriveEnvConfig();
    if (
      !envCfg.oauthConfigured ||
      !envCfg.clientId ||
      !envCfg.clientSecret ||
      !envCfg.redirectUri
    ) {
      return redirectWithStatus(request, {
        googleAuthError: 'Google OAuth environment variables are not configured on the server.',
      });
    }

    const existing = await prisma.driveGoogleIntegration.findUnique({
      where: { workspaceId: WORKSPACE_ID },
    });

    if (
      !existing ||
      !existing.oauthStateHash ||
      !existing.oauthStateExpiresAt ||
      existing.oauthStateExpiresAt <= new Date() ||
      !verifyOAuthStateToken(state, existing.oauthStateHash)
    ) {
      return redirectWithStatus(request, {
        googleAuthError: 'Invalid or expired OAuth state parameter. Restart authorization.',
      });
    }

    const tokenRes = await exchangeOAuthCodeForTokens({
      code,
      clientId: envCfg.clientId,
      clientSecret: envCfg.clientSecret,
      redirectUri: envCfg.redirectUri,
    });

    const aboutUser = await fetchGoogleAboutUser(tokenRes.access_token);
    const encAccess = encryptGoogleToken(tokenRes.access_token, WORKSPACE_ID);
    const encRefresh = tokenRes.refresh_token
      ? encryptGoogleToken(tokenRes.refresh_token, WORKSPACE_ID)
      : existing.encryptedRefreshToken
        ? {
            ciphertext: existing.encryptedRefreshToken,
            iv: existing.refreshTokenIv,
            tag: existing.refreshTokenTag,
          }
        : null;

    if (!encRefresh) {
      return redirectWithStatus(request, {
        googleAuthError:
          'Google did not return a refresh token. Reconnect with offline consent enabled.',
      });
    }

    const expiresAt = new Date(Date.now() + (tokenRes.expires_in || 3600) * 1000);
    const now = new Date();

    await prisma.driveGoogleIntegration.update({
      where: { workspaceId: WORKSPACE_ID },
      data: {
        authMethod: 'OAUTH',
        status: 'CONNECTED',
        connectedEmail: aboutUser.emailAddress,
        connectedDisplayName: aboutUser.displayName,
        connectedById: admin.id,
        connectedAt: now,
        lastHealthCheckAt: now,
        lastError: '',
        encryptedAccessToken: encAccess.ciphertext,
        accessTokenIv: encAccess.iv,
        accessTokenTag: encAccess.tag,
        encryptedRefreshToken: encRefresh.ciphertext,
        refreshTokenIv: encRefresh.iv,
        refreshTokenTag: encRefresh.tag,
        tokenExpiresAt: expiresAt,
        oauthStateHash: '',
        oauthStateExpiresAt: null,
      },
    });

    await recordDriveActivityLog({
      workspaceId: WORKSPACE_ID,
      actorId: admin.id,
      action: 'SHARED_DRIVE_UPDATED',
      targetLabel: `Connected Google Workspace OAuth (${aboutUser.emailAddress || 'verified account'})`,
      metadata: {
        authMethod: 'OAUTH',
        connectedEmail: aboutUser.emailAddress,
      },
    });

    return redirectWithStatus(request, { googleAuth: 'connected' });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    const clean = redactGoogleCredentials(
      err instanceof Error ? err.message : 'Google OAuth callback failed.'
    );
    return redirectWithStatus(request, { googleAuthError: clean.slice(0, 220) });
  }
}
