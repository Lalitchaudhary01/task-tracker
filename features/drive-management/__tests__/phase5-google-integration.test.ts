import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  buildGoogleOAuthAuthorizeUrl,
  exchangeOAuthCodeForTokens,
  inspectGoogleDriveEnvConfig,
  refreshOAuthAccessToken,
} from '../lib/google-drive/auth';
import { googleDriveFetchJson } from '../lib/google-drive/client';
import {
  GoogleDriveApiError,
  redactGoogleCredentials,
} from '../lib/google-drive/errors';
import {
  classifyGoogleMemberDomain,
  deriveGooglePermissionMapping,
} from '../lib/google-drive/permissions';
import { listGoogleSharedDrives } from '../lib/google-drive/shared-drives';
import {
  classifyDocumentSyncState,
  detectPermissionDriftFindings,
} from '../lib/google-drive/sync';
import {
  createOAuthStateToken,
  decryptGoogleToken,
  encryptGoogleToken,
  verifyOAuthStateToken,
} from '../lib/google-drive/tokens';
import {
  mapApplicationFolderSchema,
  sharedDriveMemberAddSchema,
  sharedDriveQuerySchema,
} from '../schemas';

const TEST_ENC_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

test('OAuth state CSRF token verifies identically and rejects tampering', () => {
  const { rawState, stateHash } = createOAuthStateToken();
  assert.equal(verifyOAuthStateToken(rawState, stateHash), true);
  assert.equal(verifyOAuthStateToken(`${rawState}tamper`, stateHash), false);
  assert.equal(verifyOAuthStateToken('', stateHash), false);

  const authUrl = buildGoogleOAuthAuthorizeUrl({
    clientId: 'test-client-id',
    redirectUri: 'https://arthovista.example.com/api/drive/google/callback',
    state: rawState,
    loginHint: 'admin@arthovista.com',
  });
  const parsed = new URL(authUrl);
  assert.equal(parsed.origin, 'https://accounts.google.com');
  assert.equal(parsed.searchParams.get('access_type'), 'offline');
  assert.equal(parsed.searchParams.get('prompt'), 'consent');
  assert.equal(parsed.searchParams.get('state'), rawState);
});

test('AES-256-GCM OAuth token encryption binds workspace AAD and fails cleanly without key', () => {
  const secretToken = '1//0gTestRefreshTokenValueXYZ';
  const bundle = encryptGoogleToken(secretToken, 'default', {
    GOOGLE_DRIVE_ENCRYPTION_KEY: TEST_ENC_KEY,
  });

  assert.notEqual(bundle.ciphertext, secretToken);
  const decrypted = decryptGoogleToken(bundle, 'default', {
    GOOGLE_DRIVE_ENCRYPTION_KEY: TEST_ENC_KEY,
  });
  assert.equal(decrypted, secretToken);

  // Cross-workspace AAD rejection
  assert.throws(() =>
    decryptGoogleToken(bundle, 'other-workspace', {
      GOOGLE_DRIVE_ENCRYPTION_KEY: TEST_ENC_KEY,
    })
  );

  // Missing encryption key reports CONFIGURATION_REQUIRED
  assert.throws(
    () => encryptGoogleToken(secretToken, 'default', {}),
    /CONFIGURATION_REQUIRED/
  );
});

test('Missing credentials inspection reports CONFIGURATION_REQUIRED accurately', () => {
  const empty = inspectGoogleDriveEnvConfig({});
  assert.equal(empty.anyConfigured, false);
  assert.equal(empty.oauthConfigured, false);
  assert.equal(empty.serviceAccountConfigured, false);
  assert.ok(empty.missingOAuthVars.includes('GOOGLE_DRIVE_CLIENT_ID'));
  assert.ok(empty.missingOAuthVars.includes('GOOGLE_DRIVE_ENCRYPTION_KEY'));

  const oauthReady = inspectGoogleDriveEnvConfig({
    GOOGLE_DRIVE_CLIENT_ID: 'cid',
    GOOGLE_DRIVE_CLIENT_SECRET: 'sec',
    GOOGLE_DRIVE_REDIRECT_URI: 'https://app.test/api/drive/google/callback',
    GOOGLE_DRIVE_ENCRYPTION_KEY: TEST_ENC_KEY,
  });
  assert.equal(oauthReady.oauthConfigured, true);
  assert.equal(oauthReady.anyConfigured, true);
});

test('OAuth token exchange, refresh, Shared Drive pagination, and rate-limit retry work with Google API HTTP client', async () => {
  const tokenRes = await exchangeOAuthCodeForTokens({
    code: 'auth-code-123',
    clientId: 'cid',
    clientSecret: 'csec',
    redirectUri: 'https://app.test/callback',
    fetchImpl: async () =>
      new Response(
        JSON.stringify({
          access_token: 'ya29.mock-access',
          refresh_token: '1//mock-refresh',
          expires_in: 3600,
          token_type: 'Bearer',
        }),
        { status: 200 }
      ),
  });
  assert.equal(tokenRes.access_token, 'ya29.mock-access');
  assert.equal(tokenRes.refresh_token, '1//mock-refresh');

  const refreshed = await refreshOAuthAccessToken({
    refreshToken: '1//mock-refresh',
    clientId: 'cid',
    clientSecret: 'csec',
    fetchImpl: async () =>
      new Response(
        JSON.stringify({ access_token: 'ya29.new-access', expires_in: 3600, token_type: 'Bearer' }),
        { status: 200 }
      ),
  });
  assert.equal(refreshed.access_token, 'ya29.new-access');

  // Paginated Shared Drives across two pages
  let driveCall = 0;
  const drives = await listGoogleSharedDrives({
    token: 'ya29.mock',
    fetchImpl: async () => {
      driveCall += 1;
      if (driveCall === 1) {
        return new Response(
          JSON.stringify({
            nextPageToken: 'page-2',
            drives: [{ id: '0ADrive1', name: 'Client Docs' }],
          }),
          { status: 200 }
        );
      }
      return new Response(
        JSON.stringify({
          drives: [{ id: '0ADrive2', name: 'Audit Archive' }],
        }),
        { status: 200 }
      );
    },
  });
  assert.equal(drives.length, 2);
  assert.equal(drives[1]?.id, '0ADrive2');

  // Exponential backoff retry on 429 rate-limit, but non-retry on 403
  let retryCalls = 0;
  const recovered = await googleDriveFetchJson<{ ok: boolean }>({
    token: 'ya29.mock',
    url: 'https://www.googleapis.com/drive/v3/about',
    baseDelayMs: 5,
    maxRetries: 2,
    fetchImpl: async () => {
      retryCalls += 1;
      if (retryCalls === 1) {
        return new Response(
          JSON.stringify({ error: { code: 429, errors: [{ reason: 'rateLimitExceeded' }] } }),
          { status: 429 }
        );
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    },
  });
  assert.equal(recovered.ok, true);
  assert.equal(retryCalls, 2);

  await assert.rejects(
    () =>
      googleDriveFetchJson({
        token: 'ya29.mock',
        url: 'https://www.googleapis.com/drive/v3/files/bad',
        baseDelayMs: 5,
        fetchImpl: async () =>
          new Response(JSON.stringify({ error: { message: 'Forbidden' } }), { status: 403 }),
      }),
    GoogleDriveApiError
  );
});

test('Credential redaction removes Bearer, OAuth tokens, client secrets, and PEM private keys', () => {
  const dirty =
    'Authorization: Bearer ya29.abc123 client_secret=supersecret refresh_token=1//refXYZ -----BEGIN PRIVATE KEY-----\nSECRETKEY\n-----END PRIVATE KEY-----';
  const clean = redactGoogleCredentials(dirty);
  assert.equal(clean.includes('ya29.abc123'), false);
  assert.equal(clean.includes('supersecret'), false);
  assert.equal(clean.includes('1//refXYZ'), false);
  assert.equal(clean.includes('SECRETKEY'), false);
  assert.equal(clean.includes('[REDACTED]'), true);
});

test('Document synchronization classifier detects conflicts and remote deletions without silent overwrite', () => {
  const syncAt = new Date('2026-12-03T10:00:00.000Z');
  const afterSync = new Date('2026-12-03T10:05:00.000Z');
  const beforeSync = new Date('2026-12-03T09:50:00.000Z');

  assert.equal(classifyDocumentSyncState({ googleFileId: null }), 'LOCAL_ONLY');
  assert.equal(
    classifyDocumentSyncState({ googleFileId: 'g1', remoteTrashed: true }),
    'REMOTE_DELETED'
  );
  assert.equal(
    classifyDocumentSyncState({
      googleFileId: 'g1',
      localModifiedAt: afterSync,
      remoteModifiedAt: afterSync,
      lastSyncedAt: syncAt,
    }),
    'CONFLICT'
  );
  assert.equal(
    classifyDocumentSyncState({
      googleFileId: 'g1',
      localModifiedAt: beforeSync,
      remoteModifiedAt: beforeSync,
      lastSyncedAt: syncAt,
    }),
    'SYNCED'
  );
});

test('Permission mapping layer translates ArthoVista capabilities safely and detects permission drift', () => {
  const readOnly = deriveGooglePermissionMapping({
    canView: true,
    canUpload: false,
    canEdit: false,
    canDownload: false,
    canDelete: false,
    canShare: false,
  });
  assert.equal(readOnly.role, 'reader');
  assert.equal(readOnly.requiresDownloadRestriction, true);

  const fullContributor = deriveGooglePermissionMapping({
    canView: true,
    canUpload: true,
    canEdit: true,
    canDownload: true,
    canDelete: true,
    canShare: true,
  });
  assert.equal(fullContributor.role, 'fileOrganizer');

  assert.equal(classifyGoogleMemberDomain('external@gmail.com', ['arthovista.com']), true);
  assert.equal(classifyGoogleMemberDomain('staff@arthovista.com', ['arthovista.com']), false);

  const findings = detectPermissionDriftFindings({
    folderId: 'fol-1',
    folderPath: '/Acme/Tax',
    googleFolderId: 'gFol1',
    internalDomains: ['arthovista.com'],
    knownEmployeeEmails: new Set(['alice@arthovista.com', 'revoked@arthovista.com']),
    appGrants: [
      {
        id: 'perm-missing',
        folderId: 'fol-1',
        folderPath: '/Acme/Tax',
        googleFolderId: 'gFol1',
        userId: 'u1',
        userName: 'Missing User',
        userEmail: 'missing@arthovista.com',
        googlePermissionId: null,
        status: 'ACTIVE',
        capabilities: {
          canView: true,
          canUpload: false,
          canEdit: false,
          canDownload: true,
          canDelete: false,
          canShare: false,
        },
      },
      {
        id: 'perm-revoked',
        folderId: 'fol-1',
        folderPath: '/Acme/Tax',
        googleFolderId: 'gFol1',
        userId: 'u2',
        userName: 'Revoked User',
        userEmail: 'revoked@arthovista.com',
        googlePermissionId: 'gp-2',
        status: 'REVOKED',
        capabilities: {
          canView: true,
          canUpload: false,
          canEdit: false,
          canDownload: true,
          canDelete: false,
          canShare: false,
        },
      },
      {
        id: 'perm-mismatch',
        folderId: 'fol-1',
        folderPath: '/Acme/Tax',
        googleFolderId: 'gFol1',
        userId: 'u3',
        userName: 'Alice',
        userEmail: 'alice@arthovista.com',
        googlePermissionId: 'gp-3',
        status: 'ACTIVE',
        capabilities: {
          canView: true,
          canUpload: false,
          canEdit: false,
          canDownload: true,
          canDelete: false,
          canShare: false,
        },
      },
    ],
    remotePermissions: [
      {
        id: 'gp-2',
        type: 'user',
        role: 'reader',
        emailAddress: 'revoked@arthovista.com',
      },
      {
        id: 'gp-3',
        type: 'user',
        role: 'writer',
        emailAddress: 'alice@arthovista.com',
      },
      {
        id: 'gp-ext',
        type: 'user',
        role: 'reader',
        emailAddress: 'guest@external-partner.io',
      },
    ],
  });

  const types = findings.map((f) => f.findingType);
  assert.ok(types.includes('GOOGLE_PERMISSION_MISSING'));
  assert.ok(types.includes('REVOKED_REMOTE_STILL_ACTIVE'));
  assert.ok(types.includes('ROLE_MISMATCH'));
  assert.ok(types.includes('EXTERNAL_USER_ACCESS'));
});

test('Phase 5 schemas, admin guards, and zero NEXT_PUBLIC credential exposure hold', () => {
  assert.equal(
    sharedDriveQuerySchema.safeParse({ driveId: '0ADrive12345' }).success,
    true
  );
  assert.equal(
    sharedDriveQuerySchema.safeParse({ driveId: '../../bad' }).success,
    false
  );
  assert.equal(
    mapApplicationFolderSchema.safeParse({ folderId: 'f1', createRemoteIfMissing: true }).success,
    true
  );
  assert.equal(
    sharedDriveMemberAddSchema.safeParse({
      targetId: '0ADrive12345',
      emailAddress: 'user@arthovista.com',
      role: 'writer',
    }).success,
    true
  );

  for (const [rel, guardFn] of [
    ['features/drive-management/actions/shared-drives.actions.ts', 'requireDrivePortalPermission'],
    ['features/drive-management/actions/security.actions.ts', 'requireDrivePortalPermission'],
    ['app/api/drive/google/callback/route.ts', 'requireAdmin'],
  ] as const) {
    const content = fs.readFileSync(path.join(process.cwd(), rel), 'utf8');
    assert.equal(content.includes(guardFn), true, `${rel} must call ${guardFn}`);
    assert.equal(
      content.includes('NEXT_PUBLIC_GOOGLE'),
      false,
      `${rel} must never reference NEXT_PUBLIC_GOOGLE`
    );
  }
});
