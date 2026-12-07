import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { isRouteAllowedForUser } from '@/lib/auth-client';
import { BUSINESS_ANALYTICS_PERMISSION_KEYS } from '@/lib/permissions-catalog';
import type { TeamMember } from '@/types';
import {
  ANALYTICS_PORTAL_PERMISSION_KEYS,
  ANALYTICS_PORTAL_ROUTES,
} from '@/features/business-analytics/constants';
import {
  analyticsFilterSchema,
  analyticsWorkspaceQuerySchema,
  dataSourceInventoryQuerySchema,
} from '@/features/business-analytics/schemas';
import { MAX_CUSTOM_REPORT_SCAN_ROWS } from '@/features/business-analytics/services/custom-report-query.service';
import {
  buildExecutiveKpiSummary,
  resolveDomainAccessFlags,
} from '@/features/business-analytics/services/executive-calculations.service';
import {
  dispatchScheduledReport,
  redactScheduleLogError,
  renderScheduledReportArtifact,
} from '@/features/business-analytics/services/scheduled-report-delivery.service';

test('Phase 10 schema validation preserves undefined workspaceId for non-default workspaces', () => {
  const ws = analyticsWorkspaceQuerySchema.parse({});
  const flt = analyticsFilterSchema.parse({});
  const inv = dataSourceInventoryQuerySchema.parse({});

  assert.equal(ws.workspaceId, undefined);
  assert.equal(flt.workspaceId, undefined);
  assert.equal(inv.workspaceId, undefined);
});

test('Phase 10 enforces FinanceModuleAccess on Executive Overview domain flags and KPI cards', () => {
  const withoutFinanceAccess = resolveDomainAccessFlags(
    [
      'analytics.overview.view',
      'analytics.revenue.view',
      'analytics.collections.view',
      'analytics.sales.view',
    ],
    false,
    false
  );

  assert.equal(withoutFinanceAccess.canReadFinance, false);
  assert.equal(withoutFinanceAccess.canReadCollections, false);
  assert.equal(withoutFinanceAccess.canReadClients, true);

  const summary = buildExecutiveKpiSummary({
    dateRange: {
      preset: 'THIS_MONTH',
      startDate: '2026-12-01',
      endDate: '2026-12-31',
      timezone: 'Asia/Kolkata',
      comparePreviousPeriod: true,
      previousStartDate: '2026-11-01',
      previousEndDate: '2026-11-30',
    },
    currency: 'INR',
    access: withoutFinanceAccess,
    grantedPermissions: [
      'analytics.overview.view',
      'analytics.revenue.view',
      'analytics.collections.view',
    ],
    finance: null,
    clients: {
      dateRange: {
        preset: 'THIS_MONTH',
        startDate: '2026-12-01',
        endDate: '2026-12-31',
        timezone: 'Asia/Kolkata',
        comparePreviousPeriod: true,
      },
      generatedAt: new Date().toISOString(),
      totalActiveClients: 5,
      archivedClients: 1,
      newClientsInPeriod: 2,
      activeAtPeriodEnd: 5,
      activeAtPrevEnd: 3,
      prevNewClientsInPeriod: 1,
      acquisitionTrend: [],
    },
    projectTask: null,
    employees: null,
  });

  const bookedCard = summary.cards.find((c) => c.id === 'revenue_booked');
  assert.equal(bookedCard?.status, 'RESTRICTED');
  assert.equal(bookedCard?.value, null);
});

test('Phase 10 verifies all 14 Analytics routes match catalog permissions and client/page guards', () => {
  assert.equal(ANALYTICS_PORTAL_ROUTES.length, 14);
  assert.equal(
    BUSINESS_ANALYTICS_PERMISSION_KEYS.length,
    ANALYTICS_PORTAL_PERMISSION_KEYS.length
  );

  const portalOnlyUser: Pick<
    TeamMember,
    'permissions' | 'systemRole' | 'isAdminRole'
  > = {
    permissions: ['analytics.portal.view'],
    systemRole: 'CUSTOM',
    isAdminRole: false,
  };

  for (const route of ANALYTICS_PORTAL_ROUTES) {
    assert.ok(
      ANALYTICS_PORTAL_PERMISSION_KEYS.includes(route.requiredPermission),
      `Missing permission key for route ${route.href}`
    );

    // Sub-routes under /analytics/* strictly require section permissions in client route guard;
    // /analytics portal root allows analytics.portal.view entry and enforces section gating server-side.
    if (route.href !== '/analytics') {
      assert.equal(
        isRouteAllowedForUser(route.href, portalOnlyUser),
        false,
        `Route ${route.href} should deny user lacking ${route.requiredPermission}`
      );
    }

    const authorizedUser: Pick<
      TeamMember,
      'permissions' | 'systemRole' | 'isAdminRole'
    > = {
      permissions: ['analytics.portal.view', route.requiredPermission],
      systemRole: 'CUSTOM',
      isAdminRole: false,
    };
    assert.equal(
      isRouteAllowedForUser(route.href, authorizedUser),
      true,
      `Route ${route.href} should allow user holding analytics.portal.view + ${route.requiredPermission}`
    );

    // Verify App Router page.tsx exists for every route in navigation catalog
    const relPage =
      route.href === '/analytics'
        ? 'app/analytics/page.tsx'
        : `app${route.href}/page.tsx`;
    assert.equal(
      fs.existsSync(path.join(process.cwd(), relPage)),
      true,
      `Missing Next.js route page file: ${relPage}`
    );
  }
});

test('Phase 10 static security scan confirms zero raw SQL, zero innerHTML, and bounded custom scans', () => {
  assert.equal(MAX_CUSTOM_REPORT_SCAN_ROWS, 5000);

  const scanDirs = [
    path.join(process.cwd(), 'features/business-analytics'),
    path.join(process.cwd(), 'app/analytics'),
  ];

  const violations: string[] = [];
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== '__tests__') walk(full);
      } else if (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) {
        const text = fs.readFileSync(full, 'utf8');
        if (/\$queryRaw|\$executeRaw|dangerouslySetInnerHTML|\.innerHTML\s*=/.test(text)) {
          violations.push(path.relative(process.cwd(), full));
        }
      }
    }
  };
  for (const d of scanDirs) walk(d);

  assert.deepEqual(
    violations,
    [],
    `Found forbidden raw SQL or unsafe HTML sinks: ${violations.join(', ')}`
  );

  const redacted = redactScheduleLogError(
    'Failed Bearer re_1234567890abcdef token=secret_xyz'
  );
  assert.equal(redacted.includes('re_1234567890abcdef'), false);
  assert.equal(redacted.includes('secret_xyz'), false);
});

test('Phase 10 parallel email recipient dispatch enforces workspace & Finance revalidation safely', async () => {
  const prevProvider = process.env.FINANCE_EMAIL_PROVIDER;
  const prevKey = process.env.EMAIL_API_KEY;
  const prevFrom = process.env.EMAIL_FROM_ADDRESS;
  try {
    process.env.FINANCE_EMAIL_PROVIDER = 'RESEND';
    process.env.EMAIL_API_KEY = 're_test_dummy_key_123';
    process.env.EMAIL_FROM_ADDRESS = 'noreply@arthovista.in';

    const artifact = renderScheduledReportArtifact({
      scheduleName: 'Security Test Digest',
      reportLabel: 'Revenue Summary',
      generatedAtIso: '2026-12-05T09:00:00.000Z',
      periodLabel: '2026-12-01 to 2026-12-05',
      timezone: 'Asia/Kolkata',
      columns: [{ key: 'metric', label: 'Metric' }],
      rows: [{ metric: 'Test Row' }],
      exportFormat: 'CSV',
    });

    const sentTargets: string[] = [];
    const dispatchRes = await dispatchScheduledReport({
      scheduleId: 'sch-1',
      scheduleName: 'Security Test Digest',
      reportLabel: 'Revenue Summary',
      workspaceId: 'ws-a',
      periodLabel: '2026-12-01 to 2026-12-05',
      deliveryChannel: 'EMAIL',
      recipients: [
        {
          recipientType: 'WORKSPACE_USER',
          userId: 'u-authorized',
          email: null,
          displayName: 'Authorized User',
        },
        {
          recipientType: 'WORKSPACE_USER',
          userId: 'u-other-ws',
          email: null,
          displayName: 'Wrong Workspace User',
        },
        {
          recipientType: 'EXTERNAL_EMAIL',
          userId: null,
          email: 'board@example.com',
          displayName: 'Board External',
        },
      ],
      artifact,
      requirements: {
        requiredPermission: 'analytics.revenue.view',
        requiresFinanceAccess: true,
        requiresHrAccess: false,
        targetLink: '/analytics/reports',
      },
      loadUserFn: async (uid) => ({
        id: uid,
        workspaceId: uid === 'u-other-ws' ? 'ws-b' : 'ws-a',
        name: uid === 'u-other-ws' ? 'Cross WS' : 'Authorized',
        email: `${uid}@arthovista.in`,
        loginRole: 'Finance',
        roleTitle: 'Manager',
        roleId: 'r-1',
        roleName: 'MANAGER',
        isAdmin: false,
        isSystemRole: false,
        departmentId: 'd-1',
        departmentName: 'Finance',
        teamId: null,
        managerId: null,
        teamLeadId: null,
        employeeCode: 'AV-1',
        employmentType: 'FULL_TIME',
        phone: '',
        onboardingStatus: 'COMPLETED',
        offboardedAt: null,
        deletedAt: null,
        tokenVersion: 1,
        status: 'ACTIVE',
        availability: 'Available',
        avatarColor: '#635BDB',
        initials: 'AU',
        location: 'India',
        joinedDate: '2026-01-01',
        bio: '',
        permissions: ['analytics.portal.view', 'analytics.revenue.view'],
        memberProjectIds: new Set(),
        ownedProjectIds: new Set(),
        assignedTaskProjectIds: new Set(),
        directLeadReportIds: new Set(),
        directManagerReportIds: new Set(),
      }),
      checkFinanceFn: async () => true,
      emailTransport: {
        async sendEmail(params) {
          sentTargets.push(params.to);
          return { ok: true };
        },
      },
    });

    assert.equal(dispatchRes.deliveredCount, 2);
    assert.equal(dispatchRes.skippedCount, 1);
    assert.equal(dispatchRes.failedCount, 0);
    assert.ok(sentTargets.includes('u-authorized@arthovista.in'));
    assert.ok(sentTargets.includes('board@example.com'));
    assert.equal(sentTargets.includes('u-other-ws@arthovista.in'), false);
  } finally {
    if (prevProvider === undefined) delete process.env.FINANCE_EMAIL_PROVIDER;
    else process.env.FINANCE_EMAIL_PROVIDER = prevProvider;
    if (prevKey === undefined) delete process.env.EMAIL_API_KEY;
    else process.env.EMAIL_API_KEY = prevKey;
    if (prevFrom === undefined) delete process.env.EMAIL_FROM_ADDRESS;
    else process.env.EMAIL_FROM_ADDRESS = prevFrom;
  }
});
