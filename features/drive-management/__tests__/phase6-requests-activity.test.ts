import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { isRouteAllowedForUser } from '@/lib/auth-client';
import { sanitizeDriveMetadata } from '../lib/audit';
import {
  activityLogsFilterSchema,
  approveAccessRequestSchema,
  cancelAccessRequestSchema,
  rejectAccessRequestSchema,
  submitAccessRequestSchema,
} from '../schemas';
import {
  buildActivityLogsCsv,
  classifyAuditActionCategory,
  filterAndPaginateActivityLogs,
} from '../services/activity-logs.service';
import {
  computeEffectiveRequestStatus,
  hasDuplicatePendingRequest,
  parseRequestedCapabilities,
  serializeRequestedCapabilities,
} from '../services/requests.service';
import type { DriveActivityLogRowDTO } from '../types';

test('Access Request capability serialization and duplicate active request detection work reliably', () => {
  const serialized = serializeRequestedCapabilities({
    canView: true,
    canUpload: true,
    canEdit: false,
    canDownload: true,
    canDelete: false,
    canShare: false,
  });
  assert.equal(serialized, 'VIEW,UPLOAD,DOWNLOAD');

  const parsed = parseRequestedCapabilities(serialized);
  assert.equal(parsed.canView, true);
  assert.equal(parsed.canUpload, true);
  assert.equal(parsed.canEdit, false);
  assert.equal(parsed.canDownload, true);

  const existing = [
    { requesterId: 'u1', folderId: 'f1', status: 'PENDING' },
    { requesterId: 'u1', folderId: 'f2', status: 'APPROVED' },
    { requesterId: 'u1', folderId: 'f3', status: 'REJECTED' },
  ];
  assert.equal(hasDuplicatePendingRequest(existing, 'u1', 'f1'), true);
  assert.equal(hasDuplicatePendingRequest(existing, 'u1', 'f2'), false);
  assert.equal(hasDuplicatePendingRequest(existing, 'u1', 'f3'), false);
  assert.equal(hasDuplicatePendingRequest(existing, 'u2', 'f1'), false);

  const now = new Date('2026-12-03T12:00:00.000Z');
  assert.equal(
    computeEffectiveRequestStatus('PENDING', new Date('2026-12-01T12:00:00.000Z'), now),
    'EXPIRED'
  );
  assert.equal(
    computeEffectiveRequestStatus('PENDING', new Date('2026-12-10T12:00:00.000Z'), now),
    'PENDING'
  );
});

test('Phase 6 Zod validation schemas enforce mandatory reasons and valid capability payloads', () => {
  assert.equal(
    submitAccessRequestSchema.safeParse({
      clientId: 'c1',
      folderId: 'f1',
      capabilities: {
        canView: true,
        canUpload: false,
        canEdit: false,
        canDownload: false,
        canDelete: false,
        canShare: false,
      },
      requestedDurationDays: 14,
      reason: 'Need tax return documents for Q4 audit verification.',
    }).success,
    true
  );

  // Reason too short
  assert.equal(
    submitAccessRequestSchema.safeParse({
      clientId: 'c1',
      folderId: 'f1',
      capabilities: {
        canView: true,
        canUpload: false,
        canEdit: false,
        canDownload: false,
        canDelete: false,
        canShare: false,
      },
      reason: 'short',
    }).success,
    false
  );

  assert.equal(cancelAccessRequestSchema.safeParse({ requestId: '' }).success, false);
  assert.equal(
    rejectAccessRequestSchema.safeParse({ requestId: 'r1', internalNote: 'no' }).success,
    false
  );
  assert.equal(
    approveAccessRequestSchema.safeParse({
      requestId: 'r1',
      approvedCapabilities: {
        canView: true,
        canUpload: true,
        canEdit: false,
        canDownload: true,
        canDelete: false,
        canShare: false,
      },
    }).success,
    true
  );
  assert.equal(
    activityLogsFilterSchema.safeParse({ sortOrder: 'oldest', category: 'SECURITY' }).success,
    true
  );
});

test('Route authorization grants /dashboard/my-drive/requests to non-Admins while locking /admin routes', () => {
  const employee = {
    systemRole: 'EMPLOYEE' as const,
    isAdminRole: false,
    permissions: [],
  };
  assert.equal(isRouteAllowedForUser('/dashboard/my-drive/requests', employee), true);
  assert.equal(isRouteAllowedForUser('/admin/drive-management/requests', employee), false);
  assert.equal(isRouteAllowedForUser('/admin/drive-management/activity', employee), false);

  const admin = {
    systemRole: 'ADMIN' as const,
    isAdminRole: true,
    permissions: [],
  };
  assert.equal(isRouteAllowedForUser('/admin/drive-management/requests', admin), true);
  assert.equal(isRouteAllowedForUser('/admin/drive-management/activity', admin), true);
});

test('Deep recursive audit metadata redactor removes tokens, passwords, private keys, and document contents', () => {
  const sanitized = sanitizeDriveMetadata({
    actorRole: 'Admin',
    nested: {
      accessToken: 'ya29.supersecret',
      refreshToken: '1//secret',
      clientSecret: 'sec-123',
      privateKey: '-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----',
      documentContent: 'Confidential raw content',
      safeFlag: true,
    },
    logs: [
      { note: 'Header Bearer eyJhbGciOiJIUzI1NiJ9.payload.sig', password: 'pw' },
    ],
  });

  const serialized = JSON.stringify(sanitized);
  assert.equal(serialized.includes('ya29.supersecret'), false);
  assert.equal(serialized.includes('1//secret'), false);
  assert.equal(serialized.includes('sec-123'), false);
  assert.equal(serialized.includes('Confidential raw content'), false);
  assert.equal(serialized.includes('pw'), false);
  assert.equal(serialized.includes('eyJhbGciOiJIUzI1NiJ9'), false);
  assert.equal(serialized.includes('Bearer [REDACTED]'), true);
  assert.equal(serialized.includes('"safeFlag":true'), true);
});

test('Activity logs filtering, categorization, summary metrics, sorting, and CSV export behave deterministically', () => {
  assert.equal(classifyAuditActionCategory('DOCUMENT_PREVIEWED'), 'FILE_OPERATIONS');
  assert.equal(classifyAuditActionCategory('PERMISSION_GRANTED'), 'PERMISSIONS');
  assert.equal(classifyAuditActionCategory('ACCESS_REQUEST_APPROVED'), 'ACCESS_REQUESTS');
  assert.equal(classifyAuditActionCategory('GOOGLE_SYNC_FAILED'), 'GOOGLE_SYNC');
  assert.equal(classifyAuditActionCategory('UNAUTHORIZED_ACCESS_ATTEMPT'), 'SECURITY');

  const sampleRows: DriveActivityLogRowDTO[] = [
    {
      id: 'log-1',
      actorId: 'u1',
      actorName: 'Aarav',
      actorEmail: 'aarav@arthovista.com',
      affectedUserName: null,
      action: 'DOCUMENT_DOWNLOADED',
      category: 'FILE_OPERATIONS',
      clientId: 'c1',
      clientName: 'Acme Corp',
      folderId: 'f1',
      folderPath: '/Acme/GST',
      documentId: 'd1',
      documentName: 'GST_Q4.pdf',
      targetLabel: 'GST_Q4.pdf',
      ipAddress: '10.0.0.1',
      userAgent: 'Mozilla/5.0',
      success: true,
      metadata: {},
      createdAt: '2026-12-03T10:00:00.000Z',
    },
    {
      id: 'log-2',
      actorId: 'u2',
      actorName: 'Diya',
      actorEmail: 'diya@arthovista.com',
      affectedUserName: null,
      action: 'ACCESS_DENIED',
      category: 'SECURITY',
      clientId: 'c1',
      clientName: 'Acme Corp',
      folderId: 'f2',
      folderPath: '/Acme/Restricted',
      documentId: null,
      documentName: null,
      targetLabel: '=HYPERLINK("http://evil")',
      ipAddress: '10.0.0.2',
      userAgent: 'Mozilla/5.0',
      success: false,
      metadata: {},
      createdAt: '2026-12-03T11:00:00.000Z',
    },
  ];

  const evaluated = filterAndPaginateActivityLogs(sampleRows, {
    category: 'SECURITY',
    outcome: 'FAILED',
    sortOrder: 'newest',
  });
  assert.equal(evaluated.stats.totalEvents, 2);
  assert.equal(evaluated.stats.failedActions, 1);
  assert.equal(evaluated.stats.accessDeniedEvents, 1);
  assert.equal(evaluated.total, 1);
  assert.equal(evaluated.paged[0]?.id, 'log-2');

  const csv = buildActivityLogsCsv(evaluated.matched);
  assert.equal(csv.includes('ACCESS_DENIED'), true);
  // Formula payload must be prefixed cleanly inside CSV
  assert.equal(csv.includes(`"'=HYPERLINK(""http://evil"")"`), true);
});

test('Audit log immutability, admin boundaries, and approval transaction invariants hold in Server Actions', () => {
  const activityActions = fs.readFileSync(
    path.join(process.cwd(), 'features/drive-management/actions/activity.actions.ts'),
    'utf8'
  );
  assert.equal(activityActions.includes('requireDrivePortalPermission'), true);
  assert.equal(activityActions.includes('driveActivityLog.update'), false);
  assert.equal(activityActions.includes('driveActivityLog.delete'), false);

  const requestActions = fs.readFileSync(
    path.join(process.cwd(), 'features/drive-management/actions/requests.actions.ts'),
    'utf8'
  );
  assert.equal(requestActions.includes('requireAuth'), true);
  assert.equal(requestActions.includes('requireDrivePortalPermission'), true);
  assert.equal(requestActions.includes('prisma.$transaction'), true);
  assert.equal(requestActions.includes('syncSinglePermissionWithGoogle'), true);
  assert.equal(requestActions.includes('notifyWorkspaceAdminsOfAccessRequest'), true);
  assert.equal(requestActions.includes('notifyEmployeeOfRequestDecision'), true);
});
