import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { isRouteAllowedForUser } from '@/lib/auth-client';
import type { AuthUser } from '@/lib/rbac';
import { config as proxyConfig } from '@/proxy';
import { FINANCE_ROUTES } from '../constants/navigation';
import {
  buildFinanceAccessContext,
  getFinanceCapabilities,
  resolveFinanceAuthorizationForUser,
} from '../lib/authorization';
import {
  grantFinanceAccessSchema,
  revokeFinanceAccessSchema,
  updateFinanceAccessRoleSchema,
} from '../schemas/finance-access.schema';
import { updateFinanceProfileSchema } from '../schemas/finance-settings.schema';
import { buildOverviewSummaryCards } from '../services/finance-dashboard.service';
import { serializeFinanceProfile } from '../services/finance-profile.service';
import { formatFinanceCurrencyZero } from '../utils/format';

const ROOT = process.cwd();

function makeUser(overrides: Partial<AuthUser> = {}): AuthUser {
  return {
    id: 'user-emp-1',
    workspaceId: 'default',
    name: 'Finance Team Member',
    email: 'finance.emp@arthovista.com',
    loginRole: 'Finance',
    roleTitle: 'Accounts Associate',
    roleId: 'role-employee',
    roleName: 'EMPLOYEE',
    isAdmin: false,
    isSystemRole: true,
    departmentId: 'dept-finance',
    departmentName: 'Finance',
    teamId: null,
    managerId: null,
    teamLeadId: null,
    employeeCode: null,
    employmentType: 'FULL_TIME',
    phone: '',
    onboardingStatus: 'COMPLETED',
    offboardedAt: null,
    deletedAt: null,
    tokenVersion: 1,
    status: 'ACTIVE',
    availability: 'Available',
    avatarColor: '#635BDB',
    initials: 'FT',
    location: 'India',
    joinedDate: '2026-01-01',
    bio: '',
    permissions: ['projects.view', 'tasks.view', 'tasks.update_status'],
    memberProjectIds: new Set<string>(),
    ownedProjectIds: new Set<string>(),
    assignedTaskProjectIds: new Set<string>(),
    directLeadReportIds: new Set<string>(),
    directManagerReportIds: new Set<string>(),
    ...overrides,
  };
}

describe('Finance Panel Phase 1: Foundation, RBAC, Settings & Security', () => {
  it('registers active Phase 1-3 routes, Phase 4 planned routes, and required App Router pages', () => {
    const active = FINANCE_ROUTES.filter((r) => r.status === 'ACTIVE');
    const planned = FINANCE_ROUTES.filter((r) => r.status === 'PLANNED');

    assert.deepEqual(
      active.map((r) => r.href),
      [
        '/finance/overview',
        '/finance/schedules',
        '/finance/installments',
        '/finance/payment-links',
        '/finance/transactions',
        '/finance/refunds',
        '/finance/reconciliation',
        '/finance/milestones',
        '/finance/collections',
        '/finance/contracts',
        '/finance/reports',
        '/finance/settings',
      ]
    );
    assert.ok(planned.length >= 1);
    for (const item of planned) {
      assert.ok(item.phase >= 2);
      const plannedPage = path.join(ROOT, 'app', item.href, 'page.tsx');
      assert.equal(
        fs.existsSync(plannedPage),
        false,
        `Phase ${item.phase} route should not exist as a fake page yet: ${plannedPage}`
      );
    }

    const requiredFiles = [
      'app/finance/layout.tsx',
      'app/finance/loading.tsx',
      'app/finance/error.tsx',
      'app/finance/page.tsx',
      'app/finance/overview/page.tsx',
      'app/finance/settings/page.tsx',
      'app/admin/finance-access/page.tsx',
    ];
    for (const relPath of requiredFiles) {
      assert.equal(
        fs.existsSync(path.join(ROOT, relPath)),
        true,
        `Missing required Phase 1 route file: ${relPath}`
      );
    }
  });

  it('protects /finance and /finance/:path* routes in Next.js proxy matcher', () => {
    assert.ok(proxyConfig.matcher.includes('/finance'));
    assert.ok(proxyConfig.matcher.includes('/finance/:path*'));
  });

  it('denies Finance access by default for employees, managers, and Finance-department users without explicit assignment', () => {
    const financeDeptEmployee = makeUser({ loginRole: 'Finance', roleName: 'EMPLOYEE' });
    const managerUser = makeUser({ roleName: 'MANAGER', loginRole: 'Operation' });
    const viewerUser = makeUser({ roleName: 'VIEWER', loginRole: 'IT' });

    assert.equal(
      resolveFinanceAuthorizationForUser(financeDeptEmployee, null).authorized,
      false
    );
    assert.equal(
      resolveFinanceAuthorizationForUser(managerUser, null).authorized,
      false
    );
    assert.equal(
      resolveFinanceAuthorizationForUser(viewerUser, null).authorized,
      false
    );

    // Revoked assignment must also fail immediately
    const revoked = resolveFinanceAuthorizationForUser(financeDeptEmployee, {
      financeRole: 'FINANCE_ADMIN',
      isActive: false,
    });
    assert.equal(revoked.authorized, false);

    // Inactive workspace account must fail even with active Finance access
    const inactiveAccount = makeUser({ status: 'INACTIVE' });
    assert.equal(
      resolveFinanceAuthorizationForUser(inactiveAccount, {
        financeRole: 'FINANCE_VIEWER',
        isActive: true,
      }).authorized,
      false
    );
  });

  it('grants distinct capabilities across FINANCE_ADMIN, FINANCE_EXECUTIVE, FINANCE_VIEWER, and Main ADMIN oversight', () => {
    const employee = makeUser();

    const adminGrant = resolveFinanceAuthorizationForUser(employee, {
      financeRole: 'FINANCE_ADMIN',
      isActive: true,
    });
    assert.equal(adminGrant.authorized, true);
    if (adminGrant.authorized) {
      assert.equal(adminGrant.effectiveRole, 'FINANCE_ADMIN');
      assert.ok(adminGrant.capabilities.includes('finance.settings.manage'));
      assert.ok(adminGrant.capabilities.includes('finance.users.view'));
    }

    const execGrant = resolveFinanceAuthorizationForUser(employee, {
      financeRole: 'FINANCE_EXECUTIVE',
      isActive: true,
    });
    assert.equal(execGrant.authorized, true);
    if (execGrant.authorized) {
      assert.equal(execGrant.capabilities.includes('finance.settings.manage'), false);
      assert.equal(execGrant.capabilities.includes('finance.overview.view'), true);
      assert.equal(execGrant.capabilities.includes('finance.users.view'), true);
    }

    const viewerGrant = resolveFinanceAuthorizationForUser(employee, {
      financeRole: 'FINANCE_VIEWER',
      isActive: true,
    });
    assert.equal(viewerGrant.authorized, true);
    if (viewerGrant.authorized) {
      assert.deepEqual(
        viewerGrant.capabilities,
        getFinanceCapabilities('FINANCE_VIEWER')
      );
      assert.equal(viewerGrant.capabilities.includes('finance.settings.manage'), false);
      assert.equal(viewerGrant.capabilities.includes('finance.users.view'), false);
    }

    const mainAdmin = makeUser({
      id: 'admin-1',
      roleName: 'ADMIN',
      isAdmin: true,
      loginRole: 'Admin',
    });
    const oversight = resolveFinanceAuthorizationForUser(mainAdmin, null);
    assert.equal(oversight.authorized, true);
    if (oversight.authorized) {
      assert.equal(oversight.effectiveRole, 'ADMIN_OVERSIGHT');
      const ctx = buildFinanceAccessContext(mainAdmin, oversight, 'default', 'ArthoVista');
      assert.equal(ctx.canManageFinanceAccessInAdmin, true);
      assert.equal(ctx.canEditSettings, true);
    }
  });

  it('prevents Finance roles from granting Main Admin, Drive Management, or User Management privileges', () => {
    const employeeWithFinance = {
      systemRole: 'EMPLOYEE' as const,
      isAdminRole: false,
      permissions: ['projects.view', 'tasks.view'] as never[],
    };

    assert.equal(isRouteAllowedForUser('/admin/finance-access', employeeWithFinance), false);
    assert.equal(isRouteAllowedForUser('/admin/drive-management', employeeWithFinance), false);
    assert.equal(isRouteAllowedForUser('/dashboard/users', employeeWithFinance), false);
    assert.equal(isRouteAllowedForUser('/dashboard/roles', employeeWithFinance), false);
  });

  it('validates Finance Settings & Access Zod schemas strictly and rejects gateway secrets', () => {
    const validSettings = updateFinanceProfileSchema.safeParse({
      workspaceId: 'default',
      legalBusinessName: 'ArthoVista Technologies Pvt Ltd',
      defaultCurrency: 'INR',
      currencyFormat: 'en-IN',
      timezone: 'Asia/Kolkata (IST, UTC+05:30)',
      dateFormat: 'DD MMM YYYY',
      fiscalYearStartMonth: 4,
      supportedMethods: ['UPI', 'BANK_TRANSFER', 'RAZORPAY_LINK'],
      remindersEnabled: false,
      defaultPaymentTerms: 'Net 15 Days',
    });
    assert.equal(validSettings.success, true);

    // .strict() rejects unrequested payment secrets in Phase 1
    const withSecrets = updateFinanceProfileSchema.safeParse({
      workspaceId: 'default',
      legalBusinessName: 'ArthoVista',
      defaultCurrency: 'INR',
      currencyFormat: 'en-IN',
      timezone: 'Asia/Kolkata',
      dateFormat: 'DD MMM YYYY',
      fiscalYearStartMonth: 4,
      supportedMethods: ['UPI'],
      remindersEnabled: false,
      defaultPaymentTerms: 'Net 15 Days',
      razorpayKeySecret: 'rzp_live_secret_do_not_accept',
    });
    assert.equal(withSecrets.success, false);

    assert.equal(
      grantFinanceAccessSchema.safeParse({
        userId: 'usr-123',
        financeRole: 'FINANCE_EXECUTIVE',
        notes: 'Accounts lead',
      }).success,
      true
    );
    assert.equal(
      grantFinanceAccessSchema.safeParse({
        userId: 'usr-123',
        financeRole: 'SUPER_ADMIN',
      }).success,
      false
    );
    assert.equal(
      updateFinanceAccessRoleSchema.safeParse({
        userId: 'usr-123',
        financeRole: 'FINANCE_ADMIN',
      }).success,
      true
    );
    assert.equal(
      revokeFinanceAccessSchema.safeParse({
        userId: 'usr-123',
        reason: 'Role rotated',
      }).success,
      true
    );
  });

  it('builds honest zero-data Overview KPI cards and INR-default profile with NOT_CONFIGURED Razorpay status', () => {
    const profile = serializeFinanceProfile({
      id: 'fp-1',
      workspaceId: 'default',
      legalBusinessName: 'ArthoVista Workspace',
      defaultCurrency: 'INR',
      currencyFormat: 'en-IN',
      timezone: 'Asia/Kolkata (IST, UTC+05:30)',
      dateFormat: 'DD MMM YYYY',
      fiscalYearStartMonth: 4,
      supportedMethodsJson: '["UPI","BANK_TRANSFER"]',
      razorpayStatus: 'NOT_CONFIGURED',
      remindersEnabled: false,
      defaultPaymentTerms: 'Net 15 Days',
      updatedAt: new Date('2026-12-04T00:00:00.000Z'),
    });

    assert.equal(profile.defaultCurrency, 'INR');
    assert.equal(profile.razorpayStatus, 'NOT_CONFIGURED');
    assert.equal(profile.razorpayStatusLabel, 'Not configured');
    assert.equal(formatFinanceCurrencyZero('INR', 'en-IN'), '₹0.00');

    const cards = buildOverviewSummaryCards({
      profile,
      schedulesCount: 0,
      totalDealPaise: 0,
      totalReceivedPaise: 0,
      onlineReceivedPaise: 0,
      onlineThisMonthPaise: 0,
      manualReceivedPaise: 0,
      outstandingPaise: 0,
      overduePaise: 0,
      overdueCount: 0,
      upcomingCount: 0,
      upcomingPaise: 0,
      partiallyPaidCount: 0,
      partiallyPaidRemainingPaise: 0,
      pendingLinksCount: 0,
      expiredLinksCount: 0,
      failedGatewayCount: 0,
      refundsPendingCount: 0,
      refundsProcessedPaise: 0,
      reconciliationOpenCount: 0,
    });
    assert.equal(cards.length, 6);
    assert.equal(cards[0].valueDisplay, '₹0.00');
    assert.equal(cards[1].valueDisplay, '₹0.00');
    assert.equal(cards[2].valueDisplay, '₹0.00');
    assert.equal(cards[4].valueDisplay, '₹0.00');
  });
});
