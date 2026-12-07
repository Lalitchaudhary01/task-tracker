import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { NextResponse } from 'next/server';
import { isRouteAllowedForUser } from '@/lib/auth-client';
import {
  BUSINESS_ANALYTICS_PERMISSION_KEYS,
  PERMISSION_CATALOG,
} from '@/lib/permissions-catalog';
import type { AuthUser } from '@/lib/rbac';
import type { TeamMember } from '@/types';
import { GET as cronGet, POST as cronPost } from '@/app/api/cron/analytics-reports/route';
import {
  ANALYTICS_PORTAL_PERMISSION_KEYS,
  ANALYTICS_PORTAL_ROUTES,
} from '@/features/business-analytics/constants';
import { scheduledReportCreateSchema } from '@/features/business-analytics/schemas';
import {
  buildCronExecutionKey,
  buildDuplicateScheduleSignature,
  computeNextRunAt,
  computeRetryDelayMinutes,
  isValidIanaTimeZone,
  zonedWallTimeToUtc,
} from '@/features/business-analytics/services/schedule-timing.service';
import {
  renderScheduledReportArtifact,
  revalidateWorkspaceRecipientAccess,
} from '@/features/business-analytics/services/scheduled-report-delivery.service';

function makeAuthUser(overrides: Partial<AuthUser> = {}): AuthUser {
  return {
    id: 'user-1',
    workspaceId: 'default',
    name: 'Schedule Manager',
    email: 'manager@arthovista.in',
    loginRole: 'Finance',
    roleTitle: 'Analytics Manager',
    roleId: 'role-analytics',
    roleName: 'MANAGER',
    isAdmin: false,
    isSystemRole: false,
    departmentId: 'dept-fin',
    departmentName: 'Finance',
    teamId: null,
    managerId: null,
    teamLeadId: null,
    employeeCode: 'AV-901',
    employmentType: 'FULL_TIME',
    phone: '',
    onboardingStatus: 'COMPLETED',
    offboardedAt: null,
    deletedAt: null,
    tokenVersion: 1,
    status: 'ACTIVE',
    availability: 'Available',
    avatarColor: '#635BDB',
    initials: 'SM',
    location: 'India',
    joinedDate: '2026-01-01',
    bio: '',
    permissions: [],
    memberProjectIds: new Set<string>(),
    ownedProjectIds: new Set<string>(),
    assignedTaskProjectIds: new Set<string>(),
    directLeadReportIds: new Set<string>(),
    directManagerReportIds: new Set<string>(),
    ...overrides,
  };
}

function makeClientMember(
  user: Pick<AuthUser, 'permissions' | 'roleName' | 'isAdmin'>
): Pick<TeamMember, 'permissions' | 'systemRole' | 'isAdminRole'> {
  return {
    permissions: user.permissions,
    systemRole: user.roleName,
    isAdminRole: user.isAdmin,
  };
}

test('Phase 9 registers granular analytics.schedules.* permissions and route guards', () => {
  const catalogKeys = new Set(PERMISSION_CATALOG.map((p) => p.key));
  for (const key of [
    'analytics.schedules.view',
    'analytics.schedules.manage',
    'analytics.schedules.execute',
  ] as const) {
    assert.ok(catalogKeys.has(key), `Missing catalog key ${key}`);
    assert.ok(BUSINESS_ANALYTICS_PERMISSION_KEYS.includes(key));
    assert.ok(ANALYTICS_PORTAL_PERMISSION_KEYS.includes(key));
  }

  const route = ANALYTICS_PORTAL_ROUTES.find((r) => r.key === 'scheduled-reports');
  assert.ok(route);
  assert.equal(route.requiredPermission, 'analytics.schedules.view');

  const withoutView = makeClientMember(
    makeAuthUser({ permissions: ['analytics.portal.view', 'analytics.reports.view'] })
  );
  assert.equal(isRouteAllowedForUser('/analytics/scheduled-reports', withoutView), false);

  const withView = makeClientMember(
    makeAuthUser({ permissions: ['analytics.portal.view', 'analytics.schedules.view'] })
  );
  assert.equal(isRouteAllowedForUser('/analytics/scheduled-reports', withView), true);
});

test('Zod validation blocks unsupported WhatsApp channel, external In-App recipients, and invalid bounds', () => {
  const basePayload = {
    name: 'Weekly Revenue Summary',
    reportType: 'STANDARD_MIS' as const,
    reportKey: 'REVENUE_SUMMARY',
    frequency: 'WEEKLY' as const,
    timezone: 'Asia/Kolkata',
    runTime: '09:00',
    dayOfWeek: 1,
    startDate: '2026-12-07',
    deliveryChannel: 'IN_APP' as const,
    exportFormat: 'CSV' as const,
    recipients: [{ recipientType: 'WORKSPACE_USER' as const, userId: 'u-1' }],
  };

  assert.equal(scheduledReportCreateSchema.safeParse(basePayload).success, true);

  const whatsAppRes = scheduledReportCreateSchema.safeParse({
    ...basePayload,
    deliveryChannel: 'WHATSAPP',
  });
  assert.equal(whatsAppRes.success, false);

  const externalInAppRes = scheduledReportCreateSchema.safeParse({
    ...basePayload,
    deliveryChannel: 'IN_APP',
    recipients: [{ recipientType: 'EXTERNAL_EMAIL', email: 'ceo@example.com' }],
  });
  assert.equal(externalInAppRes.success, false);

  const monthlyNoDayRes = scheduledReportCreateSchema.safeParse({
    ...basePayload,
    frequency: 'MONTHLY',
    dayOfWeek: null,
    dayOfMonth: null,
  });
  assert.equal(monthlyNoDayRes.success, false);

  const badDatesRes = scheduledReportCreateSchema.safeParse({
    ...basePayload,
    startDate: '2026-12-20',
    endDate: '2026-12-10',
  });
  assert.equal(badDatesRes.success, false);
});

test('Schedule timing computes IST, DST, monthly clamping, quarterly anchors, and expiry accurately', () => {
  assert.equal(isValidIanaTimeZone('Asia/Kolkata'), true);
  assert.equal(isValidIanaTimeZone('Invalid/Zone'), false);

  // Asia/Kolkata +05:30: 09:00 IST == 03:30 UTC
  const istUtc = zonedWallTimeToUtc({
    year: 2026,
    month: 12,
    day: 10,
    hour: 9,
    minute: 0,
    timezone: 'Asia/Kolkata',
  });
  assert.equal(istUtc.toISOString(), '2026-12-10T03:30:00.000Z');

  // Daily schedule before 09:00 IST picks same day 03:30Z
  const dailyNext = computeNextRunAt({
    frequency: 'DAILY',
    timezone: 'Asia/Kolkata',
    runTime: '09:00',
    startDate: '2026-12-05',
    referenceNow: new Date('2026-12-05T02:00:00.000Z'),
  });
  assert.equal(dailyNext?.toISOString(), '2026-12-05T03:30:00.000Z');

  // Monthly dayOfMonth=31 clamps safely to Feb 28 in non-leap year 2027
  const febClamp = computeNextRunAt({
    frequency: 'MONTHLY',
    timezone: 'UTC',
    runTime: '10:00',
    dayOfMonth: 31,
    startDate: '2027-02-01',
    referenceNow: new Date('2027-02-01T00:00:00.000Z'),
  });
  assert.equal(febClamp?.toISOString(), '2027-02-28T10:00:00.000Z');

  // Quarterly end option picks Mar 31 / Jun 30 / Sep 30 / Dec 31
  const qEnd = computeNextRunAt({
    frequency: 'QUARTERLY',
    timezone: 'UTC',
    runTime: '18:00',
    quarterTiming: 'QUARTER_END',
    startDate: '2026-04-02',
    referenceNow: new Date('2026-04-02T00:00:00.000Z'),
  });
  assert.equal(qEnd?.toISOString(), '2026-06-30T18:00:00.000Z');

  // Expired endDate yields null
  const expired = computeNextRunAt({
    frequency: 'DAILY',
    timezone: 'UTC',
    runTime: '08:00',
    startDate: '2026-01-01',
    endDate: '2026-12-01',
    referenceNow: new Date('2026-12-02T00:00:00.000Z'),
  });
  assert.equal(expired, null);

  // DST-safe New York summer EDT (-04:00) vs winter EST (-05:00)
  const summerNy = zonedWallTimeToUtc({
    year: 2026,
    month: 7,
    day: 15,
    hour: 9,
    minute: 0,
    timezone: 'America/New_York',
  });
  assert.equal(summerNy.toISOString(), '2026-07-15T13:00:00.000Z');

  const winterNy = zonedWallTimeToUtc({
    year: 2026,
    month: 12,
    day: 15,
    hour: 9,
    minute: 0,
    timezone: 'America/New_York',
  });
  assert.equal(winterNy.toISOString(), '2026-12-15T14:00:00.000Z');

  // Deterministic idempotency key & retry backoff
  assert.equal(
    buildCronExecutionKey(new Date('2026-12-10T03:30:00.000Z')),
    'CRON:2026-12-10T03:30:00.000Z'
  );
  assert.equal(computeRetryDelayMinutes(1), 5);
  assert.equal(computeRetryDelayMinutes(2), 15);
  assert.equal(computeRetryDelayMinutes(3), 45);
});

test('Duplicate signature normalizes recipient ordering so duplicate active schedules are caught', () => {
  const sigA = buildDuplicateScheduleSignature({
    reportType: 'STANDARD_MIS',
    reportKey: 'EXECUTIVE_BUSINESS_SUMMARY',
    frequency: 'WEEKLY',
    timezone: 'Asia/Kolkata',
    runTime: '09:00',
    dayOfWeek: 1,
    deliveryChannel: 'IN_APP',
    exportFormat: 'CSV',
    recipients: [
      { recipientType: 'WORKSPACE_USER', userId: 'u-b' },
      { recipientType: 'WORKSPACE_USER', userId: 'u-a' },
    ],
  });
  const sigB = buildDuplicateScheduleSignature({
    reportType: 'STANDARD_MIS',
    reportKey: 'EXECUTIVE_BUSINESS_SUMMARY',
    frequency: 'WEEKLY',
    timezone: 'Asia/Kolkata',
    runTime: '09:00',
    dayOfWeek: 1,
    deliveryChannel: 'IN_APP',
    exportFormat: 'CSV',
    recipients: [
      { recipientType: 'WORKSPACE_USER', userId: 'u-a' },
      { recipientType: 'WORKSPACE_USER', userId: 'u-b' },
    ],
  });
  assert.equal(sigA, sigB);
});

test('Scheduled report rendering protects CSV formulas, escapes HTML, and produces valid PDF 1.4', () => {
  const columns = [
    { key: 'client', label: 'Client' },
    { key: 'notes', label: 'Notes' },
  ];
  const rows = [
    { client: '=CMD|calc', notes: '<script>alert(1)</script>' },
  ];

  const csvArtifact = renderScheduledReportArtifact({
    scheduleName: 'Safety Check',
    reportLabel: 'Client Revenue',
    generatedAtIso: '2026-12-05T10:00:00.000Z',
    periodLabel: '2026-11-01 to 2026-11-30',
    timezone: 'Asia/Kolkata',
    columns,
    rows,
    exportFormat: 'CSV',
  });
  const csvText = csvArtifact.contentBuffer.toString('utf8');
  assert.ok(csvText.includes("'=CMD|calc"), 'CSV formula injection must be neutralized');

  const htmlArtifact = renderScheduledReportArtifact({
    scheduleName: 'Safety Check',
    reportLabel: 'Client Revenue',
    generatedAtIso: '2026-12-05T10:00:00.000Z',
    periodLabel: '2026-11-01 to 2026-11-30',
    timezone: 'Asia/Kolkata',
    columns,
    rows,
    exportFormat: 'HTML',
  });
  const htmlText = htmlArtifact.contentBuffer.toString('utf8');
  assert.equal(htmlText.includes('<script>alert(1)</script>'), false);
  assert.ok(htmlText.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));

  const pdfArtifact = renderScheduledReportArtifact({
    scheduleName: 'Safety Check',
    reportLabel: 'Client Revenue',
    generatedAtIso: '2026-12-05T10:00:00.000Z',
    periodLabel: '2026-11-01 to 2026-11-30',
    timezone: 'Asia/Kolkata',
    columns,
    rows,
    exportFormat: 'PDF',
  });
  assert.equal(pdfArtifact.contentBuffer.toString('utf8', 0, 8), '%PDF-1.4');
});

test('Recipient RBAC revalidation rejects inactive, cross-workspace, and finance/HR-revoked users', async () => {
  const req = {
    requiredPermission: 'analytics.revenue.view' as const,
    requiresFinanceAccess: true,
    requiresHrAccess: false,
    targetLink: '/analytics/reports',
  };

  const inactive = await revalidateWorkspaceRecipientAccess({
    recipientUserId: 'u-inactive',
    workspaceId: 'default',
    requirements: req,
    loadUserFn: async () => makeAuthUser({ status: 'INACTIVE' }),
    checkFinanceFn: async () => true,
  });
  assert.equal(inactive.authorized, false);

  const wrongWs = await revalidateWorkspaceRecipientAccess({
    recipientUserId: 'u-ws',
    workspaceId: 'default',
    requirements: req,
    loadUserFn: async () =>
      makeAuthUser({
        workspaceId: 'ws-other',
        permissions: ['analytics.portal.view', 'analytics.revenue.view'],
      }),
    checkFinanceFn: async () => true,
  });
  assert.equal(wrongWs.authorized, false);

  const missingFinance = await revalidateWorkspaceRecipientAccess({
    recipientUserId: 'u-nofin',
    workspaceId: 'default',
    requirements: req,
    loadUserFn: async () =>
      makeAuthUser({
        permissions: ['analytics.portal.view', 'analytics.revenue.view'],
      }),
    checkFinanceFn: async () => false,
  });
  assert.equal(missingFinance.authorized, false);

  const valid = await revalidateWorkspaceRecipientAccess({
    recipientUserId: 'u-ok',
    workspaceId: 'default',
    requirements: req,
    loadUserFn: async () =>
      makeAuthUser({
        id: 'u-ok',
        permissions: ['analytics.portal.view', 'analytics.revenue.view'],
      }),
    checkFinanceFn: async () => true,
  });
  assert.equal(valid.authorized, true);
});

test('Cron endpoint rejects missing secret with 503 and invalid token with 401', async () => {
  const prevSecret = process.env.CRON_SECRET;
  try {
    delete process.env.CRON_SECRET;
    const reqUnset = new Request('http://localhost/api/cron/analytics-reports');
    const resUnset: NextResponse = await cronGet(reqUnset);
    assert.equal(resUnset.status, 503);

    process.env.CRON_SECRET = 'phase9-test-cron-secret-value';
    const reqNoAuth = new Request('http://localhost/api/cron/analytics-reports', {
      method: 'POST',
    });
    const resNoAuth: NextResponse = await cronPost(reqNoAuth);
    assert.equal(resNoAuth.status, 401);

    const reqWrong = new Request('http://localhost/api/cron/analytics-reports', {
      headers: { authorization: 'Bearer wrong-token' },
    });
    const resWrong: NextResponse = await cronGet(reqWrong);
    assert.equal(resWrong.status, 401);
  } finally {
    if (prevSecret === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = prevSecret;
  }
});

test('Phase 9 server actions preserve pure use server export rules', () => {
  const actionsPath = path.join(
    process.cwd(),
    'features/business-analytics/actions/scheduled-reports.actions.ts'
  );
  const src = fs.readFileSync(actionsPath, 'utf8');
  assert.ok(src.startsWith("'use server';"));
  assert.equal(src.includes('CRON_SECRET'), false);
});
