import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import type { AuthUser } from '@/lib/rbac';
import {
  buildAnalyticsPortalAccessContext,
  resolveAnalyticsPortalAuthorizationForUser,
} from '@/features/business-analytics/lib/authorization';
import {
  goalCancelSchema,
  goalCreateSchema,
  goalUpdateSchema,
} from '@/features/business-analytics/schemas';
import {
  buildGoalsCsvFromDashboard,
  canUserViewGoal,
  computeGoalDashboardSummary,
  computeGoalProgress,
  exportGoalsCsv,
  findGoalMetricSpec,
  GOAL_METRIC_CATALOG,
} from '@/features/business-analytics/services';
import type {
  AnalyticsGoalDTO,
  AnalyticsPortalPermissionKey,
  GoalsDashboardDTO,
} from '@/features/business-analytics/types';

function makeAuthUser(overrides: Partial<AuthUser> = {}): AuthUser {
  return {
    id: 'user-p8',
    workspaceId: 'ws-p8',
    name: 'Goals Admin',
    email: 'goals@arthovista.in',
    loginRole: 'Finance',
    roleTitle: 'VP Delivery',
    roleId: 'role-vp',
    roleName: 'MANAGER',
    isAdmin: false,
    isSystemRole: false,
    departmentId: 'dept-ops',
    departmentName: 'Operations',
    teamId: null,
    managerId: null,
    teamLeadId: null,
    employeeCode: 'AV-801',
    employmentType: 'FULL_TIME',
    phone: '',
    onboardingStatus: 'COMPLETED',
    offboardedAt: null,
    deletedAt: null,
    tokenVersion: 1,
    status: 'ACTIVE',
    availability: 'AVAILABLE',
    avatarColor: '#635BDB',
    initials: 'GA',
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

test('Goal creation, update, and cancellation Zod schemas enforce safe bounds and reject unavailable metrics', () => {
  // 1. Valid HIGHER_IS_BETTER revenue goal
  const okRev = goalCreateSchema.safeParse({
    title: 'May Booked Revenue',
    category: 'REVENUE',
    metricKey: 'REVENUE_BOOKED',
    targetValue: 500000,
    unit: 'CURRENCY_INR',
    direction: 'HIGHER_IS_BETTER',
    frequency: 'MONTHLY',
    startDate: '2026-05-01',
    endDate: '2026-05-31',
    visibility: 'WORKSPACE',
  });
  assert.equal(okRev.success, true);

  // 2. Reject target <= 0 for HIGHER_IS_BETTER
  const zeroHigher = goalCreateSchema.safeParse({
    title: 'Bad Zero Target',
    category: 'SALES',
    metricKey: 'NEW_CLIENTS',
    targetValue: 0,
    unit: 'COUNT',
    direction: 'HIGHER_IS_BETTER',
    startDate: '2026-05-01',
    endDate: '2026-05-31',
  });
  assert.equal(zeroHigher.success, false);

  // 3. Allow target = 0 for LOWER_IS_BETTER (e.g., 0 overdue tasks ceiling)
  const zeroLower = goalCreateSchema.safeParse({
    title: 'Zero Overdue Tasks',
    category: 'OPERATIONS',
    metricKey: 'OVERDUE_TASKS_MAX',
    targetValue: 0,
    unit: 'COUNT',
    direction: 'LOWER_IS_BETTER',
    startDate: '2026-05-01',
    endDate: '2026-05-31',
  });
  assert.equal(zeroLower.success, true);

  // 4. Reject startDate > endDate and percent > 100
  const badDates = goalCreateSchema.safeParse({
    title: 'Bad Dates',
    category: 'OPERATIONS',
    metricKey: 'MILESTONE_COMPLETION_RATE',
    targetValue: 120,
    unit: 'PERCENT',
    direction: 'HIGHER_IS_BETTER',
    startDate: '2026-06-01',
    endDate: '2026-05-01',
  });
  assert.equal(badDates.success, false);

  // 5. Marketing & Partner metrics are explicitly unavailable in catalog
  assert.equal(findGoalMetricSpec('MARKETING_ROAS')?.available, false);
  assert.equal(findGoalMetricSpec('PARTNER_REVENUE')?.available, false);
  assert.ok(GOAL_METRIC_CATALOG.some((m) => m.available && m.category === 'REVENUE'));

  // 6. Update & Cancel schemas validate cleanly
  assert.equal(
    goalUpdateSchema.safeParse({
      goalId: 'g-1',
      title: 'Updated Title',
      targetValue: 10,
      direction: 'HIGHER_IS_BETTER',
      frequency: 'MONTHLY',
      startDate: '2026-05-01',
      endDate: '2026-05-31',
      visibility: 'DEPARTMENT',
    }).success,
    true
  );
  assert.equal(
    goalCancelSchema.safeParse({ goalId: 'g-1', reason: 'abc' }).success,
    false
  );
  assert.equal(
    goalCancelSchema.safeParse({
      goalId: 'g-1',
      reason: 'Q2 target shifted to consolidated entity',
    }).success,
    true
  );
});

test('Goal progress engine calculates HIGHER_IS_BETTER, LOWER_IS_BETTER, EXACT_TARGET, zero targets, and status transitions accurately', () => {
  // 1. Higher is better -> ON_TRACK (400k / 500k = 80% halfway through May)
  const onTrack = computeGoalProgress({
    actualValue: 400000,
    targetValue: 500000,
    unit: 'CURRENCY_INR',
    direction: 'HIGHER_IS_BETTER',
    dbStatus: 'ACTIVE',
    startDate: '2026-05-01',
    endDate: '2026-05-31',
    todayIso: '2026-05-15',
    currency: 'INR',
  });
  assert.equal(onTrack.achievementPercent, 80);
  assert.equal(onTrack.remainingValue, 100000);
  assert.equal(onTrack.computedStatus, 'ON_TRACK');

  // 2. Achieved automatically when actual >= target
  const achieved = computeGoalProgress({
    actualValue: 12,
    targetValue: 10,
    unit: 'COUNT',
    direction: 'HIGHER_IS_BETTER',
    dbStatus: 'ACTIVE',
    startDate: '2026-05-01',
    endDate: '2026-05-31',
    todayIso: '2026-05-15',
    currency: 'INR',
  });
  assert.equal(achieved.achievementPercent, 120);
  assert.equal(achieved.remainingValue, 0);
  assert.equal(achieved.computedStatus, 'ACHIEVED');

  // 3. Lower-is-better with target = 0 and actual = 3 -> 0% & AT_RISK/BEHIND or OVERDUE if past end
  const lowerZeroMiss = computeGoalProgress({
    actualValue: 3,
    targetValue: 0,
    unit: 'COUNT',
    direction: 'LOWER_IS_BETTER',
    dbStatus: 'ACTIVE',
    startDate: '2026-05-01',
    endDate: '2026-05-31',
    todayIso: '2026-05-20',
    currency: 'INR',
  });
  assert.equal(lowerZeroMiss.achievementPercent, 0);
  assert.equal(lowerZeroMiss.remainingValue, 3);
  assert.equal(lowerZeroMiss.computedStatus, 'BEHIND');

  // 4. Lower-is-better satisfied (actual 2 <= target 5) -> 100% ACHIEVED
  const lowerAchieved = computeGoalProgress({
    actualValue: 2,
    targetValue: 5,
    unit: 'COUNT',
    direction: 'LOWER_IS_BETTER',
    dbStatus: 'ACTIVE',
    startDate: '2026-05-01',
    endDate: '2026-05-31',
    todayIso: '2026-05-15',
    currency: 'INR',
  });
  assert.equal(lowerAchieved.achievementPercent, 100);
  assert.equal(lowerAchieved.computedStatus, 'ACHIEVED');

  // 5. Exact-target (+/-10% band): actual 9.5 vs target 10 -> within 5% -> ACHIEVED
  const exactOk = computeGoalProgress({
    actualValue: 9.5,
    targetValue: 10,
    unit: 'COUNT',
    direction: 'EXACT_TARGET',
    dbStatus: 'ACTIVE',
    startDate: '2026-05-01',
    endDate: '2026-05-31',
    todayIso: '2026-05-15',
    currency: 'INR',
  });
  assert.equal(exactOk.achievementPercent, 95);
  assert.equal(exactOk.computedStatus, 'ACHIEVED');

  // 6. NOT_STARTED, OVERDUE, CANCELLED, and Finance Restricted states
  assert.equal(
    computeGoalProgress({
      actualValue: 0,
      targetValue: 10,
      unit: 'COUNT',
      direction: 'HIGHER_IS_BETTER',
      dbStatus: 'ACTIVE',
      startDate: '2026-06-01',
      endDate: '2026-06-30',
      todayIso: '2026-05-15',
      currency: 'INR',
    }).computedStatus,
    'NOT_STARTED'
  );
  assert.equal(
    computeGoalProgress({
      actualValue: 5,
      targetValue: 10,
      unit: 'COUNT',
      direction: 'HIGHER_IS_BETTER',
      dbStatus: 'ACTIVE',
      startDate: '2026-04-01',
      endDate: '2026-04-30',
      todayIso: '2026-05-15',
      currency: 'INR',
    }).computedStatus,
    'OVERDUE'
  );
  assert.equal(
    computeGoalProgress({
      actualValue: 5,
      targetValue: 10,
      unit: 'COUNT',
      direction: 'HIGHER_IS_BETTER',
      dbStatus: 'CANCELLED',
      startDate: '2026-05-01',
      endDate: '2026-05-31',
      todayIso: '2026-05-15',
      currency: 'INR',
    }).computedStatus,
    'CANCELLED'
  );

  const restricted = computeGoalProgress({
    actualValue: null,
    targetValue: 500000,
    unit: 'CURRENCY_INR',
    direction: 'HIGHER_IS_BETTER',
    dbStatus: 'ACTIVE',
    startDate: '2026-05-01',
    endDate: '2026-05-31',
    todayIso: '2026-05-15',
    currency: 'INR',
    restricted: true,
  });
  assert.equal(restricted.actualValue, null);
  assert.equal(restricted.actualFormatted, 'Restricted');
});

test('Workspace isolation, department/owner visibility rules, and CSV export RBAC & formula escaping hold strictly', async () => {
  // Visibility checks
  assert.equal(
    canUserViewGoal({
      goal: {
        workspaceId: 'ws-a',
        visibility: 'OWNER_ONLY',
        departmentId: 'dept-tax',
        ownerId: 'user-1',
        createdById: 'user-1',
      },
      viewer: {
        id: 'user-2',
        workspaceId: 'ws-a',
        departmentId: 'dept-tax',
        isAdmin: false,
        roleName: 'MANAGER',
      },
    }),
    false
  );
  assert.equal(
    canUserViewGoal({
      goal: {
        workspaceId: 'ws-a',
        visibility: 'DEPARTMENT',
        departmentId: 'dept-tax',
        ownerId: 'user-1',
        createdById: 'user-1',
      },
      viewer: {
        id: 'user-2',
        workspaceId: 'ws-a',
        departmentId: 'dept-audit',
        isAdmin: false,
        roleName: 'MANAGER',
      },
    }),
    false
  );
  assert.equal(
    canUserViewGoal({
      goal: {
        workspaceId: 'ws-a',
        visibility: 'DEPARTMENT',
        departmentId: 'dept-tax',
        ownerId: 'user-1',
        createdById: 'user-1',
      },
      viewer: {
        id: 'user-2',
        workspaceId: 'ws-a',
        departmentId: 'dept-tax',
        isAdmin: false,
        roleName: 'MANAGER',
      },
    }),
    true
  );

  // Cross-workspace block
  const user = makeAuthUser({
    workspaceId: 'ws-a',
    permissions: ['analytics.portal.view', 'analytics.goals.manage'],
  });
  assert.equal(
    resolveAnalyticsPortalAuthorizationForUser(user, 'ws-b').authorized,
    false
  );

  // Export without analytics.reports.export -> 403
  const ctx = buildAnalyticsPortalAccessContext(
    user,
    ['analytics.portal.view', 'analytics.goals.manage'] as AnalyticsPortalPermissionKey[],
    'ws-a',
    'WS A'
  );
  await assert.rejects(
    () =>
      exportGoalsCsv({
        user,
        context: ctx,
        dataset: 'GOALS_OVERVIEW',
      }),
    /Missing analytics\.reports\.export/
  );

  // CSV Formula Injection Escaping & Summary Aggregation
  const sampleGoal: AnalyticsGoalDTO = {
    id: 'g-1',
    workspaceId: 'ws-a',
    title: '=EvilGoalTitle',
    description: '',
    category: 'OPERATIONS',
    metricKey: 'TASKS_COMPLETED',
    metricLabel: 'Tasks Completed',
    linkedAnalyticsHref: '/analytics/operations',
    sourceModel: 'Task',
    targetValue: 50,
    unit: 'COUNT',
    direction: 'HIGHER_IS_BETTER',
    frequency: 'MONTHLY',
    startDate: '2026-04-01',
    endDate: '2026-04-30',
    departmentId: 'dept-1',
    departmentName: '+TaxDept',
    ownerId: 'user-1',
    ownerName: 'Lead',
    clientId: null,
    projectId: null,
    visibility: 'WORKSPACE',
    dbStatus: 'ACTIVE',
    cancellationReason: '',
    progress: computeGoalProgress({
      actualValue: 30,
      targetValue: 50,
      unit: 'COUNT',
      direction: 'HIGHER_IS_BETTER',
      dbStatus: 'ACTIVE',
      startDate: '2026-04-01',
      endDate: '2026-04-30',
      todayIso: '2026-05-15',
      currency: 'INR',
    }),
    createdById: 'user-1',
    createdByName: 'Lead',
    createdAt: '2026-04-01T00:00:00.000Z',
    updatedAt: '2026-04-01T00:00:00.000Z',
  };

  const mockDash: GoalsDashboardDTO = {
    todayIso: '2026-05-15',
    currency: 'INR',
    generatedAt: new Date().toISOString(),
    canManageGoals: true,
    canExportReports: true,
    hasFinancePortalAccess: true,
    summary: computeGoalDashboardSummary([sampleGoal], '2026-05-15'),
    goals: [sampleGoal],
    metricCatalog: [],
    unavailableCategories: [],
    filterOptions: { departments: [], owners: [], clients: [], projects: [] },
  };
  assert.equal(mockDash.summary.overdueGoals, 1);

  const csvOut = buildGoalsCsvFromDashboard({
    dataset: 'OVERDUE_GOALS',
    dashboard: mockDash,
  });
  assert.ok(csvOut.csvContent.includes(`"'=EvilGoalTitle"`));
  assert.ok(csvOut.csvContent.includes(`"'+TaxDept"`));
});

test('Phase 8 goals server actions module exports only async functions or types', () => {
  const filePath = path.resolve(
    process.cwd(),
    'features/business-analytics/actions/goals.actions.ts'
  );
  const source = fs.readFileSync(filePath, 'utf8');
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
