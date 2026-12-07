import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import type { AuthUser } from '@/lib/rbac';
import { resolveAnalyticsPortalAuthorizationForUser } from '@/features/business-analytics/lib/authorization';
import {
  aggregateClientMetrics,
  aggregateEmployeeMetrics,
  aggregateFinanceMetrics,
  aggregateProjectTaskMetrics,
  buildExecutiveKpiSummary,
  buildOperationalAlerts,
  computeComparison,
  resolveAnalyticsDateRange,
  resolveDomainAccessFlags,
} from '@/features/business-analytics/services';

function makeAuthUser(overrides: Partial<AuthUser> = {}): AuthUser {
  return {
    id: 'user-1',
    workspaceId: 'ws-alpha',
    name: 'Test Lead',
    email: 'lead@arthovista.in',
    loginRole: 'Finance',
    roleTitle: 'Finance Head',
    roleId: 'role-1',
    roleName: 'MANAGER',
    isAdmin: false,
    isSystemRole: false,
    departmentId: 'dept-fin',
    departmentName: 'Finance',
    teamId: null,
    managerId: null,
    teamLeadId: null,
    employeeCode: 'AV-101',
    employmentType: 'FULL_TIME',
    phone: '',
    onboardingStatus: 'COMPLETED',
    offboardedAt: null,
    deletedAt: null,
    tokenVersion: 1,
    status: 'ACTIVE',
    availability: 'AVAILABLE',
    avatarColor: '#635BDB',
    initials: 'TL',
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

test('Revenue booked vs collected stays strictly separated and handles refunds, pending receipts & cancellations', () => {
  const dateRange = resolveAnalyticsDateRange({
    preset: 'CUSTOM',
    startDate: '2026-04-01',
    endDate: '2026-05-31',
    comparePreviousPeriod: true,
    timezone: 'Asia/Kolkata',
  });

  // Note previous window for 61-day span (Apr 1..May 31) is Jan 30..Mar 31
  const finance = aggregateFinanceMetrics({
    schedules: [
      // Active booked in April: Rs 1,00,000
      {
        id: 'sch-1',
        status: 'PARTIALLY_PAID',
        totalAmountPaise: 10_000_000,
        bookedIsoDate: '2026-04-05',
      },
      // Draft schedule: MUST be excluded
      {
        id: 'sch-draft',
        status: 'DRAFT',
        totalAmountPaise: 5_000_000,
        bookedIsoDate: '2026-04-10',
      },
      // Cancelled schedule: MUST be excluded
      {
        id: 'sch-cancel',
        status: 'CANCELLED',
        totalAmountPaise: 4_000_000,
        bookedIsoDate: '2026-04-12',
      },
      // Previous period active schedule in Feb: Rs 50,000
      {
        id: 'sch-prev',
        status: 'COMPLETED',
        totalAmountPaise: 5_000_000,
        bookedIsoDate: '2026-02-15',
      },
    ],
    installments: [
      // Inst 1: Rs 60,000 -> Rs 60,000 verified manual paid -> 0 remaining
      {
        id: 'inst-1',
        paymentScheduleId: 'sch-1',
        scheduleStatus: 'PARTIALLY_PAID',
        amountPaise: 6_000_000,
        dueDate: '2026-04-10',
        status: 'PAID',
        verifiedManualPaise: 6_000_000,
        pendingManualPaise: 0,
        capturedGatewayPaise: 0,
        processedRefundsPaise: 0,
      },
      // Inst 2: Rs 40,000 -> Rs 25,000 captured gateway - Rs 10,000 processed refund = Rs 15,000 net paid => Rs 25,000 overdue remaining!
      {
        id: 'inst-2',
        paymentScheduleId: 'sch-1',
        scheduleStatus: 'PARTIALLY_PAID',
        amountPaise: 4_000_000,
        dueDate: '2026-05-01',
        status: 'PARTIALLY_PAID',
        verifiedManualPaise: 0,
        pendingManualPaise: 500_000, // pending manual verification -> does NOT reduce outstanding or add to collected
        capturedGatewayPaise: 2_500_000,
        processedRefundsPaise: 1_000_000,
      },
      // Cancelled schedule installment -> excluded from outstanding
      {
        id: 'inst-cancel',
        paymentScheduleId: 'sch-cancel',
        scheduleStatus: 'CANCELLED',
        amountPaise: 4_000_000,
        dueDate: '2026-04-20',
        status: 'CANCELLED',
        verifiedManualPaise: 0,
        pendingManualPaise: 0,
        capturedGatewayPaise: 0,
        processedRefundsPaise: 0,
      },
      // Prev schedule paid in full
      {
        id: 'inst-prev',
        paymentScheduleId: 'sch-prev',
        scheduleStatus: 'COMPLETED',
        amountPaise: 5_000_000,
        dueDate: '2026-02-20',
        status: 'PAID',
        verifiedManualPaise: 5_000_000,
        pendingManualPaise: 0,
        capturedGatewayPaise: 0,
        processedRefundsPaise: 0,
      },
    ],
    cashEvents: [
      {
        kind: 'MANUAL_VERIFIED',
        scheduleStatus: 'PARTIALLY_PAID',
        amountPaise: 6_000_000,
        occurredIsoDate: '2026-04-10',
      },
      {
        kind: 'GATEWAY_CAPTURED',
        scheduleStatus: 'PARTIALLY_PAID',
        amountPaise: 2_500_000,
        occurredIsoDate: '2026-05-02',
      },
      {
        kind: 'REFUND_PROCESSED',
        scheduleStatus: 'PARTIALLY_PAID',
        amountPaise: 1_000_000,
        occurredIsoDate: '2026-05-05',
      },
      // Pending verification manual payment -> counted in pendingVerification, NOT collected
      {
        kind: 'MANUAL_PENDING',
        scheduleStatus: 'PARTIALLY_PAID',
        amountPaise: 500_000,
        occurredIsoDate: '2026-05-10',
      },
      // Previous period receipt
      {
        kind: 'MANUAL_VERIFIED',
        scheduleStatus: 'COMPLETED',
        amountPaise: 5_000_000,
        occurredIsoDate: '2026-02-16',
      },
    ],
    dateRange,
    todayIso: '2026-05-15',
  });

  // Booked excludes draft and cancelled -> Rs 1,00,000 in current window
  assert.equal(finance.bookedInPeriodPaise, 10_000_000);
  assert.equal(finance.prevBookedInPeriodPaise, 5_000_000);

  // Gross = 60k + 25k = 85k; Net = 85k - 10k refund = 75k
  assert.equal(finance.collectedGrossInPeriodPaise, 8_500_000);
  assert.equal(finance.refundsProcessedInPeriodPaise, 1_000_000);
  assert.equal(finance.collectedNetInPeriodPaise, 7_500_000);
  assert.equal(finance.prevCollectedNetInPeriodPaise, 5_000_000);

  // Outstanding = 25,000 remaining on inst-2 (overdue since dueDate 2026-05-01 < 2026-05-15)
  assert.equal(finance.outstandingPaise, 2_500_000);
  assert.equal(finance.overdueInstallmentCount, 1);
  assert.equal(finance.overdueInstallmentPaise, 2_500_000);
  assert.equal(finance.pendingVerificationCount, 1);
  assert.equal(finance.pendingVerificationPaise, 500_000);

  // Active total schedules lifetime = 1,00,000 + 50,000 = 1,50,000; Net paid = 75k + 50k = 1,25,000 -> 83.3%
  assert.equal(finance.collectionRatePercent, 83.3);

  // Monthly points separate Apr vs May
  assert.equal(finance.monthlyPoints.length, 2);
  assert.equal(finance.monthlyPoints[0].monthKey, '2026-04');
  assert.equal(finance.monthlyPoints[0].bookedPaise, 10_000_000);
  assert.equal(finance.monthlyPoints[0].collectedNetPaise, 6_000_000);
  assert.equal(finance.monthlyPoints[1].monthKey, '2026-05');
  assert.equal(finance.monthlyPoints[1].bookedPaise, 0);
  assert.equal(finance.monthlyPoints[1].collectedNetPaise, 1_500_000);
});

test('Empty datasets return zero counts cleanly and null/Unavailable for zero-denominator rates', () => {
  const dateRange = resolveAnalyticsDateRange({
    preset: 'THIS_MONTH',
    timezone: 'UTC',
    referenceDate: new Date('2026-05-15T10:00:00.000Z'),
  });

  const emptyFinance = aggregateFinanceMetrics({
    schedules: [],
    installments: [],
    cashEvents: [],
    dateRange,
    todayIso: '2026-05-15',
  });
  const emptyClients = aggregateClientMetrics([], dateRange);
  const emptyProjTask = aggregateProjectTaskMetrics({
    projects: [],
    tasks: [],
    milestones: [],
    dateRange,
    todayIso: '2026-05-15',
  });
  const emptyEmployees = aggregateEmployeeMetrics({
    employees: [],
    onboardingInProgressCount: 0,
    activeOffboardingCount: 0,
  });

  assert.equal(emptyFinance.collectionRatePercent, null);
  assert.equal(emptyProjTask.tasks.completionRatePercent, null);

  const summary = buildExecutiveKpiSummary({
    dateRange,
    currency: 'INR',
    access: resolveDomainAccessFlags([], true),
    grantedPermissions: [],
    finance: emptyFinance,
    clients: emptyClients,
    projectTask: emptyProjTask,
    employees: emptyEmployees,
  });

  assert.equal(summary.cards.length, 12);
  const collRate = summary.cards.find((c) => c.id === 'collection_rate');
  const arpc = summary.cards.find((c) => c.id === 'avg_revenue_per_client');
  assert.equal(collRate?.status, 'UNAVAILABLE');
  assert.equal(collRate?.value, null);
  assert.equal(collRate?.formattedValue, 'Unavailable');
  assert.equal(arpc?.status, 'UNAVAILABLE');
  assert.equal(arpc?.value, null);
  assert.equal(arpc?.formattedValue, 'Unavailable');
});

test('Previous-period comparison safely returns null percent on zero baseline instead of dividing by zero', () => {
  const fromZero = computeComparison(1500, 0, true);
  assert.ok(fromZero);
  assert.equal(fromZero.deltaAbsolute, 1500);
  assert.equal(fromZero.deltaPercent, null);
  assert.equal(fromZero.trend, 'UP');
  assert.equal(fromZero.isPositive, true);

  const normalGrowth = computeComparison(150, 100, true);
  assert.equal(normalGrowth?.deltaPercent, 50);
  assert.equal(normalGrowth?.trend, 'UP');

  const drop = computeComparison(80, 100, true);
  assert.equal(drop?.deltaPercent, -20);
  assert.equal(drop?.trend, 'DOWN');
  assert.equal(drop?.isPositive, false);
});

test('RBAC & Permission enforcement hides unauthorized domains and prevents link leakage', () => {
  const financeOnlyUser = makeAuthUser({
    permissions: [
      'analytics.portal.view',
      'analytics.overview.view',
      'analytics.revenue.view',
      'analytics.collections.view',
    ],
  });

  const decision = resolveAnalyticsPortalAuthorizationForUser(
    financeOnlyUser,
    'ws-alpha'
  );
  assert.equal(decision.authorized, true);
  if (!decision.authorized) return;

  const access = resolveDomainAccessFlags(
    decision.grantedPermissions,
    financeOnlyUser.isAdmin
  );
  assert.equal(access.canReadFinance, true);
  assert.equal(access.canReadCollections, true);
  assert.equal(access.canReadEmployees, false);
  assert.equal(access.canReadOperations, false);

  const dateRange = resolveAnalyticsDateRange({
    preset: 'THIS_MONTH',
    timezone: 'UTC',
    referenceDate: new Date('2026-05-15T10:00:00.000Z'),
  });

  const summary = buildExecutiveKpiSummary({
    dateRange,
    currency: 'INR',
    access,
    grantedPermissions: decision.grantedPermissions,
    finance: aggregateFinanceMetrics({
      schedules: [],
      installments: [],
      cashEvents: [],
      dateRange,
      todayIso: '2026-05-15',
    }),
    clients: aggregateClientMetrics([], dateRange),
    projectTask: null,
    employees: null,
  });

  const empCard = summary.cards.find((c) => c.id === 'active_employees');
  const taskCard = summary.cards.find((c) => c.id === 'pending_tasks');
  assert.equal(empCard?.status, 'RESTRICTED');
  assert.equal(empCard?.value, null);
  assert.equal(empCard?.href, null);
  assert.equal(taskCard?.status, 'RESTRICTED');
  assert.equal(taskCard?.href, null);

  // Cross-workspace enforcement rejects mismatch
  const crossWs = resolveAnalyticsPortalAuthorizationForUser(
    financeOnlyUser,
    'ws-beta'
  );
  assert.equal(crossWs.authorized, false);
});

test('Operational alerts filter accurately by permissions and include real counts & links', () => {
  const dateRange = resolveAnalyticsDateRange({
    preset: 'THIS_MONTH',
    timezone: 'UTC',
    referenceDate: new Date('2026-05-15T10:00:00.000Z'),
  });

  const finance = aggregateFinanceMetrics({
    schedules: [
      {
        id: 's1',
        status: 'ACTIVE',
        totalAmountPaise: 5_000_000,
        bookedIsoDate: '2026-05-01',
      },
    ],
    installments: [
      {
        id: 'i-overdue',
        paymentScheduleId: 's1',
        scheduleStatus: 'ACTIVE',
        amountPaise: 2_500_000,
        dueDate: '2026-05-05',
        status: 'DUE',
        verifiedManualPaise: 0,
        pendingManualPaise: 0,
        capturedGatewayPaise: 0,
        processedRefundsPaise: 0,
      },
      {
        id: 'i-upcoming',
        paymentScheduleId: 's1',
        scheduleStatus: 'ACTIVE',
        amountPaise: 2_500_000,
        dueDate: '2026-05-20',
        status: 'UPCOMING',
        verifiedManualPaise: 0,
        pendingManualPaise: 0,
        capturedGatewayPaise: 0,
        processedRefundsPaise: 0,
      },
    ],
    cashEvents: [],
    dateRange,
    todayIso: '2026-05-15',
    upcomingDueDays: 7,
  });

  const projectTask = aggregateProjectTaskMetrics({
    projects: [{ id: 'p1', status: 'Active' }],
    tasks: [
      {
        id: 't-late',
        status: 'In Progress',
        dueDate: '2026-05-10',
        completedIsoDate: null,
      },
    ],
    milestones: [
      {
        id: 'm-late',
        status: 'IN_PROGRESS',
        releaseState: 'BLOCKED',
        plannedCompletionDate: '2026-05-12',
      },
    ],
    dateRange,
    todayIso: '2026-05-15',
  });

  // Operations-only user should ONLY see task, milestone, and gap alerts (NOT finance payment alerts)
  const opsAlerts = buildOperationalAlerts({
    currency: 'INR',
    access: resolveDomainAccessFlags(['analytics.operations.view'], false),
    grantedPermissions: ['analytics.portal.view', 'analytics.operations.view'],
    finance,
    projectTask,
    unconfiguredIntegrationsCount: 2,
    unimplementedDomainsCount: 5,
  });

  assert.ok(opsAlerts.some((a) => a.category === 'OVERDUE_TASKS'));
  assert.ok(opsAlerts.some((a) => a.category === 'DELAYED_MILESTONES'));
  assert.equal(
    opsAlerts.some((a) => a.category === 'PENDING_PAYMENTS'),
    false
  );
  assert.equal(
    opsAlerts.some((a) => a.category === 'UPCOMING_DUES'),
    false
  );
});

test('Phase 2 executive server actions module exports only async functions or types', () => {
  const actionsPath = path.resolve(
    process.cwd(),
    'features/business-analytics/actions/executive-dashboard.actions.ts'
  );
  const source = fs.readFileSync(actionsPath, 'utf8');
  for (const line of source.split('\n')) {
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
