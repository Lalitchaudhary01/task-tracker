import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { isRouteAllowedForUser } from '@/lib/auth-client';
import {
  DRIVE_MANAGEMENT_ROUTES,
  DRIVE_PERMISSION_CAPABILITIES,
} from '../constants';
import { sanitizeDriveMetadata } from '../lib/audit';
import { getGoogleDriveIntegrationStatus } from '../lib/integration';
import { driveOverviewQuerySchema, driveSectionPathSchema } from '../schemas';

describe('Drive Management Phase 1: Module Foundation & Security Boundaries', () => {
  it('defines all 10 required Admin Drive Management routes and 6 permission capabilities', () => {
    assert.equal(DRIVE_MANAGEMENT_ROUTES.length, 10);

    const expectedPaths = [
      '/admin/drive-management',
      '/admin/drive-management/clients',
      '/admin/drive-management/folders',
      '/admin/drive-management/access',
      '/admin/drive-management/permissions',
      '/admin/drive-management/team',
      '/admin/drive-management/shared-drives',
      '/admin/drive-management/requests',
      '/admin/drive-management/activity',
      '/admin/drive-management/security',
    ];
    assert.deepEqual(
      DRIVE_MANAGEMENT_ROUTES.map((r) => r.href),
      expectedPaths
    );

    // Confirm corresponding Next.js route page files exist cleanly under app/
    for (const routePath of expectedPaths) {
      const pageFile = path.join(process.cwd(), 'app', routePath, 'page.tsx');
      assert.equal(fs.existsSync(pageFile), true, `Missing route file: ${pageFile}`);
    }

    assert.deepEqual(
      DRIVE_PERMISSION_CAPABILITIES.map((c) => c.key),
      ['VIEW', 'UPLOAD', 'EDIT', 'DOWNLOAD', 'DELETE', 'SHARE']
    );
  });

  it('never fakes Google Drive Connected status when server credentials are missing', () => {
    const unconfigured = getGoogleDriveIntegrationStatus({});
    assert.equal(unconfigured.connected, false);
    assert.equal(unconfigured.mode, 'NOT_CONNECTED');
    assert.equal(unconfigured.providerLabel, 'Not Connected');

    const serviceAccount = getGoogleDriveIntegrationStatus({
      GOOGLE_DRIVE_CLIENT_EMAIL: 'svc@arthovista-test.iam.gserviceaccount.com',
      GOOGLE_DRIVE_PRIVATE_KEY: '-----BEGIN PRIVATE KEY-----\nTEST\n-----END PRIVATE KEY-----',
    });
    assert.equal(serviceAccount.connected, true);
    assert.equal(serviceAccount.mode, 'SERVICE_ACCOUNT');

    const oauth = getGoogleDriveIntegrationStatus({
      GOOGLE_DRIVE_CLIENT_ID: 'client-id',
      GOOGLE_DRIVE_CLIENT_SECRET: 'client-secret',
      GOOGLE_DRIVE_REFRESH_TOKEN: 'refresh-token',
    });
    assert.equal(oauth.connected, true);
    assert.equal(oauth.mode, 'OAUTH');
  });

  it('enforces default-deny RBAC on /admin/drive-management routes for non-Admin users', () => {
    const adminUser = {
      systemRole: 'ADMIN' as const,
      isAdminRole: true,
      permissions: [],
    };
    const employeeUser = {
      systemRole: 'EMPLOYEE' as const,
      isAdminRole: false,
      permissions: ['projects.view', 'tasks.view'] as never[],
    };
    const managerUser = {
      systemRole: 'MANAGER' as const,
      isAdminRole: false,
      permissions: ['projects.view', 'tasks.view', 'users.view'] as never[],
    };

    for (const route of DRIVE_MANAGEMENT_ROUTES) {
      assert.equal(isRouteAllowedForUser(route.href, adminUser), true);
      assert.equal(isRouteAllowedForUser(route.href, employeeUser), false);
      assert.equal(isRouteAllowedForUser(route.href, managerUser), false);
    }
  });

  it('validates Zod schemas and strips sensitive credential fields from Drive audit metadata', () => {
    assert.equal(driveOverviewQuerySchema.safeParse({ workspaceId: 'default' }).success, true);
    assert.equal(driveOverviewQuerySchema.safeParse({ workspaceId: '' }).success, false);
    assert.equal(driveSectionPathSchema.safeParse('/admin/drive-management/security').success, true);
    assert.equal(driveSectionPathSchema.safeParse('/admin/unknown').success, false);

    const sanitized = sanitizeDriveMetadata({
      clientCode: 'ACME-01',
      folderCount: 6,
      accessToken: 'ya29.secret',
      refreshToken: '1//secret',
      privateKey: 'pem-key',
      clientSecret: 'oauth-secret',
    });
    assert.equal(sanitized.clientCode, 'ACME-01');
    assert.equal(sanitized.folderCount, 6);
    assert.equal('accessToken' in sanitized, false);
    assert.equal('refreshToken' in sanitized, false);
    assert.equal('privateKey' in sanitized, false);
    assert.equal('clientSecret' in sanitized, false);
  });
});
