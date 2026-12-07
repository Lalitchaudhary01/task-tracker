import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { isRouteAllowedForUser } from '@/lib/auth-client';
import {
  BUSINESS_ANALYTICS_PERMISSION_KEYS,
  PERMISSION_CATALOG,
  SYSTEM_ROLE_SPECS,
} from '@/lib/permissions-catalog';
import type { AuthUser } from '@/lib/rbac';
import type { TeamMember } from '@/types';
import {
  ANALYTICS_PORTAL_PERMISSION_KEYS,
  ANALYTICS_PORTAL_ROUTES,
} from '@/features/business-analytics/constants';
import {
  buildAnalyticsPortalAccessContext,
  evaluateSectionAuthorizationDecision,
  resolveAnalyticsPortalAuthorizationForUser,
} from '@/features/business-analytics/lib/authorization';
import {
  ANALYTICS_DATA_SOURCE_CATALOG,
  filterDataSources,
  resolveAnalyticsDateRange,
  summarizeDataSourceStatuses,
} from '@/features/business-analytics/services';

function makeAuthUser(overrides: Partial<AuthUser> = {}): AuthUser {
  return {
    id: 'user-1',
    workspaceId: 'default',
    name: 'Test User',
    email: 'test@arthovista.in',
    loginRole: 'Operation',
    roleTitle: 'Staff Member',
    roleId: 'role-employee',
    roleName: 'EMPLOYEE',
    isAdmin: false,
    isSystemRole: true,
    departmentId: 'dept-1',
    departmentName: 'Operations',
    teamId: null,
    managerId: null,
    teamLeadId: null,
    employeeCode: 'AV-001',
    employmentType: 'FULL_TIME',
    phone: '',
    onboardingStatus: 'COMPLETED',
    offboardedAt: null,
    deletedAt: null,
    tokenVersion: 1,
    status: 'ACTIVE',
    availability: 'AVAILABLE',
    avatarColor: '#635BDB',
    initials: 'TU',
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

test('Analytics portal registers all 18 analytics.* keys without exposing portal access to default employees', () => {
  assert.equal(BUSINESS_ANALYTICS_PERMISSION_KEYS.length, 18);
  assert.equal(ANALYTICS_PORTAL_PERMISSION_KEYS.length, 18);

  const catalogKeys = new Set(PERMISSION_CATALOG.map((p) => p.key));
  for (const key of ANALYTICS_PORTAL_PERMISSION_KEYS) {
    assert.ok(catalogKeys.has(key), `Missing permission catalog entry: ${key}`);
  }

  // Legacy analytics keys must remain intact
  assert.ok(catalogKeys.has('analytics.view'));
  assert.ok(catalogKeys.has('analytics.team_view'));

  // Non-admin default system roles must NOT include analytics.portal.view
  for (const nonAdminRole of ['EMPLOYEE', 'TEAM_LEAD', 'MANAGER', 'VIEWER'] as const) {
    const spec = SYSTEM_ROLE_SPECS.find((s) => s.name === nonAdminRole);
    assert.ok(spec, `Missing SYSTEM_ROLE_SPECS entry for ${nonAdminRole}`);
    assert.equal(
      spec.permissions.includes('analytics.portal.view'),
      false,
      `${nonAdminRole} should not automatically receive Business Analytics portal access`
    );
  }
});

test('Unauthorized users and legacy-only employees cannot bypass portal or direct section URLs', () => {
  const legacyEmployee = makeAuthUser({
    permissions: ['analytics.view', 'analytics.team_view', 'tasks.view'],
  });

  const decision = resolveAnalyticsPortalAuthorizationForUser(legacyEmployee);
  assert.equal(decision.authorized, false);
  if (!decision.authorized) {
    assert.equal(decision.reason, 'NO_ANALYTICS_ACCESS');
  }

  const clientMember = makeClientMember(legacyEmployee);
  assert.equal(isRouteAllowedForUser('/analytics', clientMember), false);
  assert.equal(isRouteAllowedForUser('/analytics/revenue', clientMember), false);
  assert.equal(isRouteAllowedForUser('/analytics/settings', clientMember), false);

  // Existing /dashboard/analytics stays reachable for legacy analytics.view holders
  assert.equal(
    isRouteAllowedForUser('/dashboard/analytics', clientMember),
    true
  );
});

test('Inactive, deleted, and cross-workspace users are strictly denied', () => {
  const inactiveAdmin = makeAuthUser({
    isAdmin: true,
    roleName: 'ADMIN',
    status: 'INACTIVE',
  });
  const inactiveDecision =
    resolveAnalyticsPortalAuthorizationForUser(inactiveAdmin);
  assert.equal(inactiveDecision.authorized, false);
  if (!inactiveDecision.authorized) {
    assert.equal(inactiveDecision.reason, 'ACCOUNT_INACTIVE');
  }

  const wrongWorkspaceUser = makeAuthUser({
    workspaceId: 'ws-other',
    permissions: ['analytics.portal.view', 'analytics.overview.view'],
  });
  const wsDecision = resolveAnalyticsPortalAuthorizationForUser(
    wrongWorkspaceUser,
    'default'
  );
  assert.equal(wsDecision.authorized, false);
  if (!wsDecision.authorized) {
    assert.equal(wsDecision.reason, 'WORKSPACE_MISMATCH');
  }
});

test('Granular role permissions restrict section routes and sidebar visibility cleanly', () => {
  const financeAnalyst = makeAuthUser({
    roleName: 'MANAGER',
    roleTitle: 'Finance MIS Lead',
    permissions: [
      'analytics.portal.view',
      'analytics.overview.view',
      'analytics.revenue.view',
      'analytics.collections.view',
      'analytics.reports.view',
    ],
  });

  const decision = resolveAnalyticsPortalAuthorizationForUser(financeAnalyst);
  assert.equal(decision.authorized, true);
  if (!decision.authorized) return;

  const context = buildAnalyticsPortalAccessContext(
    financeAnalyst,
    decision.grantedPermissions,
    financeAnalyst.workspaceId,
    'ArthoVista'
  );

  const clientMember = makeClientMember(financeAnalyst);

  // Permitted routes pass client and server section guards
  assert.equal(isRouteAllowedForUser('/analytics', clientMember), true);
  assert.equal(isRouteAllowedForUser('/analytics/revenue', clientMember), true);
  assert.equal(
    isRouteAllowedForUser('/analytics/collections', clientMember),
    true
  );

  // Unauthorized direct URLs fail server-side guard
  const salesGuard = evaluateSectionAuthorizationDecision(
    { user: financeAnalyst, context, deniedReason: null, isMainAdmin: false },
    'analytics.sales.view'
  );
  assert.equal(salesGuard.status, 'FORBIDDEN_SECTION');

  const settingsGuard = evaluateSectionAuthorizationDecision(
    { user: financeAnalyst, context, deniedReason: null, isMainAdmin: false },
    'analytics.settings.manage'
  );
  assert.equal(settingsGuard.status, 'FORBIDDEN_SECTION');

  assert.equal(isRouteAllowedForUser('/analytics/sales', clientMember), false);
  assert.equal(
    isRouteAllowedForUser('/analytics/settings', clientMember),
    false
  );
});

test('Confidential HR & Vault isolation guardrails remain locked even for Admin users', () => {
  const workspaceAdmin = makeAuthUser({
    isAdmin: true,
    roleName: 'ADMIN',
    roleTitle: 'Workspace Admin',
    permissions: ['analytics.portal.view'],
  });

  const decision = resolveAnalyticsPortalAuthorizationForUser(workspaceAdmin);
  assert.equal(decision.authorized, true);
  if (!decision.authorized) return;

  // Admin gets all 18 analytics.* keys inside workspace
  assert.equal(decision.grantedPermissions.length, 18);

  const adminCtx = buildAnalyticsPortalAccessContext(
    workspaceAdmin,
    decision.grantedPermissions,
    workspaceAdmin.workspaceId,
    'ArthoVista'
  );

  // Zero-knowledge vault is always false; HR sensitive docs/offboarding stay false without explicit hr.* grants
  assert.equal(adminCtx.confidentialBoundaries.canReadVaultSecrets, false);
  assert.equal(adminCtx.confidentialBoundaries.canReadSalaryDocuments, false);
  assert.equal(adminCtx.confidentialBoundaries.canReadOffboardingReasons, false);
  assert.equal(adminCtx.confidentialBoundaries.canExportReports, true);
});

test('Navigation route definitions cover all 14 portal paths with distinct analytics.* permissions', () => {
  assert.equal(ANALYTICS_PORTAL_ROUTES.length, 14);
  const hrefSet = new Set(ANALYTICS_PORTAL_ROUTES.map((r) => r.href));
  assert.equal(hrefSet.size, 14);
  assert.ok(hrefSet.has('/analytics'));
  assert.ok(hrefSet.has('/analytics/revenue'));
  assert.ok(hrefSet.has('/analytics/settings'));
});

test('Date range engine resolves Indian fiscal year (April-March) and comparison windows accurately', () => {
  // February 15, 2026 belongs to FY 2025-26 starting 2025-04-01
  const preAprilFy = resolveAnalyticsDateRange({
    preset: 'THIS_FY',
    timezone: 'UTC',
    fiscalYearStartMonth: 4,
    referenceDate: new Date('2026-02-15T10:00:00.000Z'),
  });
  assert.equal(preAprilFy.startDate, '2025-04-01');
  assert.equal(preAprilFy.endDate, '2026-02-15');
  assert.ok(preAprilFy.previousStartDate && preAprilFy.previousEndDate);

  // May 10, 2026 belongs to FY 2026-27 starting 2026-04-01
  const postAprilFy = resolveAnalyticsDateRange({
    preset: 'THIS_FY',
    timezone: 'UTC',
    fiscalYearStartMonth: 4,
    referenceDate: new Date('2026-05-10T10:00:00.000Z'),
  });
  assert.equal(postAprilFy.startDate, '2026-04-01');
  assert.equal(postAprilFy.endDate, '2026-05-10');

  const customRange = resolveAnalyticsDateRange({
    preset: 'CUSTOM',
    startDate: '2026-01-01',
    endDate: '2026-01-10',
    comparePreviousPeriod: true,
  });
  assert.equal(customRange.previousStartDate, '2025-12-22');
  assert.equal(customRange.previousEndDate, '2025-12-31');
});

test('Data source catalog maps all 11 audited domains accurately without inventing missing schemas', () => {
  assert.equal(ANALYTICS_DATA_SOURCE_CATALOG.length, 11);
  const summary = summarizeDataSourceStatuses(ANALYTICS_DATA_SOURCE_CATALOG);
  assert.equal(summary.AVAILABLE, 4);
  assert.equal(summary.PARTIALLY_AVAILABLE, 2);
  assert.equal(summary.NOT_IMPLEMENTED, 5);

  const unimplemented = filterDataSources(ANALYTICS_DATA_SOURCE_CATALOG, {
    status: 'NOT_IMPLEMENTED',
  }).map((s) => s.domain);

  assert.deepEqual(unimplemented.sort(), [
    'crm_leads',
    'government_schemes',
    'marketing',
    'partners',
    'telecaller',
  ]);
});

test('Business Analytics server actions module exports only async functions or types', () => {
  const actionsPath = path.resolve(
    process.cwd(),
    'features/business-analytics/actions/analytics.actions.ts'
  );
  const source = fs.readFileSync(actionsPath, 'utf8');
  const lines = source.split('\n');
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('export ')) continue;
    const valid =
      trimmed.startsWith('export async function ') ||
      trimmed.startsWith('export type ') ||
      trimmed.startsWith('export interface ');
    assert.ok(
      valid,
      `Disallowed non-async export in "use server" module: ${trimmed}`
    );
  }
});
