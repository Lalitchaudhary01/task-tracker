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
  buildPhase5CsvFromComputed,
  computeOperationsAnalytics,
  computeServiceDeliveryAnalytics,
  generatePhase5CsvExport,
  resolveAnalyticsDateRange,
  type RawOperationActivityInput,
  type RawOperationDepartmentRow,
  type RawOperationEmployeeRow,
  type RawOperationMilestoneRow,
  type RawOperationProjectRow,
  type RawOperationTaskRow,
  type RawServiceClientRow,
  type RawServiceMilestoneRow,
  type RawServiceProjectRow,
  type RawServiceTaskRow,
} from '@/features/business-analytics/services';
import type { AnalyticsPortalPermissionKey } from '@/features/business-analytics/types';

function makeAuthUser(overrides: Partial<AuthUser> = {}): AuthUser {
  return {
    id: 'user-p5',
    workspaceId: 'ws-p5',
    name: 'Operations Lead',
    email: 'ops@arthovista.in',
    loginRole: 'Finance',
    roleTitle: 'Delivery Head',
    roleId: 'role-ops',
    roleName: 'MANAGER',
    isAdmin: false,
    isSystemRole: false,
    departmentId: 'dept-1',
    departmentName: 'Delivery',
    teamId: null,
    managerId: null,
    teamLeadId: null,
    employeeCode: 'AV-501',
    employmentType: 'FULL_TIME',
    phone: '',
    onboardingStatus: 'COMPLETED',
    offboardedAt: null,
    deletedAt: null,
    tokenVersion: 1,
    status: 'ACTIVE',
    availability: 'AVAILABLE',
    avatarColor: '#635BDB',
    initials: 'OL',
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

function buildServiceTestInput() {
  const projects: RawServiceProjectRow[] = [
    {
      id: 'prj-1',
      code: 'PRJ-101',
      name: '=DelayedGSTProject', // Formula probe
      departmentId: 'dept-tax',
      departmentName: 'Tax Advisory',
      status: 'Active',
      startDate: '2026-04-01',
      deadline: '2026-05-10', // 5d past todayIso 2026-05-15 -> Delayed!
      createdIsoDate: '2026-04-01',
      updatedIsoDate: '2026-05-14',
    },
    {
      id: 'prj-2',
      code: 'PRJ-102',
      name: 'Annual Audit',
      departmentId: 'dept-aud',
      departmentName: 'Assurance',
      status: 'Completed',
      startDate: '2026-04-02',
      deadline: '2026-05-05',
      createdIsoDate: '2026-04-02',
      updatedIsoDate: '2026-05-04',
    },
    {
      id: 'prj-3',
      code: 'PRJ-103',
      name: 'Incorporation Hold',
      departmentId: 'dept-tax',
      departmentName: 'Tax Advisory',
      status: 'On Hold',
      startDate: '2026-04-10',
      deadline: '2026-06-01',
      createdIsoDate: '2026-04-10',
      updatedIsoDate: '2026-04-25',
    },
  ];

  const milestones: RawServiceMilestoneRow[] = [
    {
      id: 'ms-1',
      milestoneReference: 'MS-2026-0001',
      name: 'Data Collection',
      projectId: 'prj-1',
      projectCode: 'PRJ-101',
      projectName: '=DelayedGSTProject',
      clientId: 'cli-1',
      clientName: 'Acme Corp',
      sequenceNumber: 1,
      plannedStartDate: '2026-04-01',
      plannedCompletionDate: '2026-04-20',
      completedDateIso: '2026-04-18',
      status: 'COMPLETED',
      releaseState: 'RELEASED',
      workCompleted: true,
      createdIsoDate: '2026-04-01',
      updatedIsoDate: '2026-04-18',
      installmentRefs: ['INST-101'],
    },
    {
      id: 'ms-2',
      milestoneReference: 'MS-2026-0002',
      name: 'Filing Submission',
      projectId: 'prj-1',
      projectCode: 'PRJ-101',
      projectName: '=DelayedGSTProject',
      clientId: 'cli-1',
      clientName: 'Acme Corp',
      sequenceNumber: 2,
      plannedStartDate: '2026-04-21',
      plannedCompletionDate: '2026-05-08', // 7d overdue vs 2026-05-15
      completedDateIso: null,
      status: 'IN_PROGRESS',
      releaseState: 'BLOCKED',
      workCompleted: false,
      createdIsoDate: '2026-04-01',
      updatedIsoDate: '2026-05-09',
      installmentRefs: ['INST-102'],
    },
    {
      id: 'ms-3',
      milestoneReference: 'MS-2026-0003',
      name: 'Sign-off Report',
      projectId: 'prj-2',
      projectCode: 'PRJ-102',
      projectName: 'Annual Audit',
      clientId: 'cli-2',
      clientName: '+BetaGlobal', // Formula probe
      sequenceNumber: 1,
      plannedStartDate: '2026-04-10',
      plannedCompletionDate: '2026-05-05',
      completedDateIso: '2026-05-04',
      status: 'COMPLETED',
      releaseState: 'RELEASED',
      workCompleted: true,
      createdIsoDate: '2026-04-10',
      updatedIsoDate: '2026-05-04',
      installmentRefs: [],
    },
    {
      id: 'ms-4',
      milestoneReference: 'MS-2026-0004',
      name: 'Upcoming MCA Filing',
      projectId: 'prj-3',
      projectCode: 'PRJ-103',
      projectName: 'Incorporation Hold',
      clientId: 'cli-1',
      clientName: 'Acme Corp',
      sequenceNumber: 1,
      plannedStartDate: '2026-05-01',
      plannedCompletionDate: '2026-05-20', // +5d upcoming
      completedDateIso: null,
      status: 'NOT_STARTED',
      releaseState: 'BLOCKED',
      workCompleted: false,
      createdIsoDate: '2026-05-01',
      updatedIsoDate: '2026-05-01',
      installmentRefs: [],
    },
    {
      id: 'ms-cancel',
      milestoneReference: 'MS-2026-0099',
      name: 'Cancelled Gate',
      projectId: 'prj-3',
      projectCode: 'PRJ-103',
      projectName: 'Incorporation Hold',
      clientId: 'cli-1',
      clientName: 'Acme Corp',
      sequenceNumber: 2,
      plannedStartDate: null,
      plannedCompletionDate: '2026-05-01',
      completedDateIso: null,
      status: 'CANCELLED',
      releaseState: 'BLOCKED',
      workCompleted: false,
      createdIsoDate: '2026-04-15',
      updatedIsoDate: '2026-04-16',
      installmentRefs: [],
    },
  ];

  const tasks: RawServiceTaskRow[] = [
    {
      id: 'st-1',
      projectId: 'prj-1',
      status: 'Completed',
      dueDate: '2026-05-01',
      createdIsoDate: '2026-04-10',
      completedIsoDate: '2026-04-28',
      updatedIsoDate: '2026-04-28',
    },
    {
      id: 'st-2',
      projectId: 'prj-1',
      status: 'In Progress',
      dueDate: '2026-05-12', // Overdue
      createdIsoDate: '2026-05-01',
      completedIsoDate: null,
      updatedIsoDate: '2026-05-13',
    },
  ];

  const clients: RawServiceClientRow[] = [
    { id: 'cli-1', name: 'Acme Corp', code: 'CL-01', status: 'ACTIVE' },
    { id: 'cli-2', name: '+BetaGlobal', code: 'CL-02', status: 'ACTIVE' },
  ];

  return {
    projects,
    milestones,
    tasks,
    clients,
    clientProjectLinks: [
      { clientId: 'cli-1', projectId: 'prj-1' },
      { clientId: 'cli-1', projectId: 'prj-3' },
      { clientId: 'cli-2', projectId: 'prj-2' },
    ],
    clientOutstandingPaise: { 'cli-1': 5_000_000, 'cli-2': 0 },
    milestoneHistories: [{ projectId: 'prj-1', isoDate: '2026-05-14' }],
  };
}

function buildOperationsTestInput() {
  const departments: RawOperationDepartmentRow[] = [
    { id: 'dept-tax', name: 'Tax Advisory', isActive: true },
    { id: 'dept-aud', name: 'Assurance', isActive: true },
  ];
  const employees: RawOperationEmployeeRow[] = [
    {
      id: 'emp-1',
      name: 'Aarav',
      employeeCode: 'AV-10',
      roleTitle: 'Tax Lead',
      departmentId: 'dept-tax',
      departmentName: 'Tax Advisory',
      status: 'ACTIVE',
      deletedAt: null,
      offboardedAt: null,
    },
    {
      id: 'emp-2',
      name: 'Diya',
      employeeCode: 'AV-11',
      roleTitle: 'Audit Associate',
      departmentId: 'dept-aud',
      departmentName: 'Assurance',
      status: 'ACTIVE',
      deletedAt: null,
      offboardedAt: null,
    },
  ];
  const projects: RawOperationProjectRow[] = [
    {
      id: 'prj-1',
      code: 'PRJ-101',
      name: 'GST Compliance',
      departmentId: 'dept-tax',
      departmentName: 'Tax Advisory',
      status: 'Active',
      deadline: '2026-05-25',
    },
    {
      id: 'prj-2',
      code: 'PRJ-102',
      name: 'Audit FY26',
      departmentId: 'dept-aud',
      departmentName: 'Assurance',
      status: 'Completed',
      deadline: '2026-05-10',
    },
  ];

  // Give emp-1 5 pending tasks -> triggers capacity workload review (>= 5) + department backlog + project pending/overdue
  const tasks: RawOperationTaskRow[] = [
    ...Array.from({ length: 5 }, (_, idx) => ({
      id: `op-t-${idx + 1}`,
      code: `TSK-${idx + 1}`,
      title: `Return Filing Step ${idx + 1}`,
      projectId: 'prj-1',
      projectName: 'GST Compliance',
      departmentId: 'dept-tax',
      departmentName: 'Tax Advisory',
      assigneeId: 'emp-1',
      priority: idx < 2 ? 'High' : 'Medium',
      status: 'In Progress',
      dueDate: idx < 2 ? '2026-05-10' : '2026-05-22', // 2 overdue
      createdIsoDate: '2026-05-02',
      createdAtMs: Date.parse('2026-05-02T00:00:00.000Z'),
      completedIsoDate: null,
      completedAtMs: null,
      updatedIsoDate: '2026-05-14',
    })),
    {
      id: 'op-t-done',
      code: 'TSK-6',
      title: 'Audit Signoff',
      projectId: 'prj-2',
      projectName: 'Audit FY26',
      departmentId: 'dept-aud',
      departmentName: 'Assurance',
      assigneeId: 'emp-2',
      priority: 'Low',
      status: 'Completed',
      dueDate: '2026-05-09',
      createdIsoDate: '2026-05-03',
      createdAtMs: Date.parse('2026-05-03T00:00:00.000Z'),
      completedIsoDate: '2026-05-07', // on-time, 4 days
      completedAtMs: Date.parse('2026-05-07T00:00:00.000Z'),
      updatedIsoDate: '2026-05-07',
    },
  ];

  const milestones: RawOperationMilestoneRow[] = [
    {
      id: 'ms-ov',
      milestoneReference: 'MS-1',
      name: 'Overdue Filing',
      projectId: 'prj-1',
      projectName: 'GST Compliance',
      departmentId: 'dept-tax',
      plannedCompletionDate: '2026-05-12', // 3d overdue
      status: 'IN_PROGRESS',
    },
    {
      id: 'ms-app',
      milestoneReference: 'MS-2',
      name: 'Approaching Review',
      projectId: 'prj-1',
      projectName: 'GST Compliance',
      departmentId: 'dept-tax',
      plannedCompletionDate: '2026-05-19', // +4d approaching
      status: 'NOT_STARTED',
    },
  ];

  const activities: RawOperationActivityInput[] = [
    {
      id: 'act-1',
      source: 'TASK',
      action: 'STATUS_CHANGED',
      summary: 'TSK-6: Completed',
      entityLabel: 'Audit FY26 · Audit Signoff',
      actorName: 'Diya',
      departmentId: 'dept-aud',
      projectId: 'prj-2',
      timestampIso: '2026-05-07T10:00:00.000Z',
      dateIso: '2026-05-07',
    },
    {
      id: 'act-2',
      source: 'MILESTONE',
      action: 'STATUS_CHANGED',
      summary: 'MS-1: NOT_STARTED -> IN_PROGRESS',
      entityLabel: 'GST Compliance · Overdue Filing',
      actorName: 'Aarav',
      departmentId: 'dept-tax',
      projectId: 'prj-1',
      timestampIso: '2026-05-14T12:00:00.000Z',
      dateIso: '2026-05-14',
    },
    {
      id: 'act-out-range',
      source: 'CLIENT_DRIVE',
      action: 'FILE_UPLOADED',
      summary: 'Uploaded GST Receipt',
      entityLabel: 'Receipt.pdf',
      actorName: 'Aarav',
      departmentId: null,
      projectId: null,
      timestampIso: '2026-04-15T12:00:00.000Z',
      dateIso: '2026-04-15',
    },
  ];

  return { departments, employees, projects, tasks, milestones, activities };
}

test('Service delivery computes project status, delayed projects, milestone completion rates, overdue duration, and honest Unavailable SLA disclosures', () => {
  const input = buildServiceTestInput();
  const dateRange = resolveAnalyticsDateRange({
    preset: 'THIS_FY',
    timezone: 'UTC',
    fiscalYearStartMonth: 4,
    comparePreviousPeriod: true,
    referenceDate: new Date('2026-05-15T10:00:00.000Z'),
  });

  const svc = computeServiceDeliveryAnalytics({
    ...input,
    dateRange,
    todayIso: '2026-05-15',
    currency: 'INR',
    hasFinancePortalAccess: true,
    hasDriveClientsAccess: true,
    canViewProjectsRoute: true,
    canExportReports: true,
  });

  const kpi = (id: string) => svc.kpis.find((k) => k.id === id);

  assert.equal(kpi('active_projects')?.value, 1);
  assert.equal(kpi('completed_projects')?.value, 1);
  assert.equal(kpi('on_hold_projects')?.value, 1);
  assert.equal(kpi('delayed_projects')?.value, 1); // prj-1 only
  assert.equal(kpi('total_milestones')?.value, 4); // CANCELLED ms-cancel excluded
  assert.equal(kpi('completed_milestones')?.value, 2); // ms-1, ms-3
  assert.equal(kpi('pending_milestones')?.value, 2); // ms-2, ms-4
  assert.equal(kpi('overdue_milestones')?.value, 1); // ms-2
  assert.equal(kpi('milestone_completion_rate')?.value, 50); // 2/4 = 50%

  // Average project completion time must honestly report Unavailable without Project.completedAt
  assert.equal(kpi('avg_project_completion_time')?.value, null);
  assert.equal(kpi('avg_project_completion_time')?.status, 'UNAVAILABLE');

  const ms2 = svc.milestones.find((m) => m.milestoneId === 'ms-2');
  assert.ok(ms2);
  assert.equal(ms2.isOverdue, true);
  assert.equal(ms2.delayDays, 7); // 2026-05-15 - 2026-05-08
  assert.equal(ms2.associatedInstallmentRef, 'INST-102');

  const cli1 = svc.clients.find((c) => c.clientId === 'cli-1');
  assert.ok(cli1);
  assert.equal(cli1.outstandingPaise, 5_000_000);
  assert.equal(cli1.latestProjectActivityIso, '2026-05-14');

  // Must explicitly disclose missing ServiceCase / SLA / CSAT modules
  assert.equal(svc.unavailableCapabilities.length, 4);
  assert.ok(
    svc.unavailableCapabilities.some((u) => u.capability.includes('ServiceCase'))
  );
});

test('Operations analytics computes task trends, department & employee workload, explainable bottlenecks, and scoped activity timeline', () => {
  const input = buildOperationsTestInput();
  const dateRange = resolveAnalyticsDateRange({
    preset: 'THIS_MONTH',
    timezone: 'UTC',
    fiscalYearStartMonth: 4,
    comparePreviousPeriod: true,
    referenceDate: new Date('2026-05-15T10:00:00.000Z'),
  });

  const ops = computeOperationsAnalytics({
    ...input,
    dateRange,
    granularity: 'WEEKLY',
    todayIso: '2026-05-15',
    hasFinancePortalAccess: false,
    hasHrPortalAccess: false,
    hasEmployeeAnalyticsAccess: true,
    canViewProjectsRoute: true,
    canExportReports: true,
  });

  const kpi = (id: string) => ops.kpis.find((k) => k.id === id);

  assert.equal(kpi('active_projects')?.value, 1);
  assert.equal(kpi('total_tasks')?.value, 6);
  assert.equal(kpi('completed_tasks')?.value, 1);
  assert.equal(kpi('pending_tasks')?.value, 5);
  assert.equal(kpi('overdue_tasks')?.value, 2);
  assert.equal(kpi('task_completion_rate')?.value, 16.7);
  assert.equal(kpi('ontime_completion_rate')?.value, 100); // t-done on time
  assert.equal(kpi('avg_task_completion_days')?.value, 4); // 4.0d
  assert.equal(kpi('active_employees')?.value, 2);
  assert.equal(kpi('department_workload')?.value, 3); // 6 / 2 = 3.0

  // Explainable bottleneck rules detect project overdue, project pending, dept backlog, emp workload, overdue & approaching milestones
  const categories = new Set(ops.bottlenecks.map((b) => b.category));
  assert.ok(categories.has('PROJECT_OVERDUE'));
  assert.ok(categories.has('PROJECT_PENDING'));
  assert.ok(categories.has('DEPARTMENT_BACKLOG'));
  assert.ok(categories.has('EMPLOYEE_WORKLOAD'));
  assert.ok(categories.has('MILESTONE_OVERDUE'));
  assert.ok(categories.has('MILESTONE_APPROACHING'));

  // Finance link inside milestone bottlenecks must be null when hasFinancePortalAccess === false
  assert.ok(
    ops.bottlenecks
      .filter((b) => b.category.startsWith('MILESTONE_'))
      .every((b) => b.href === null)
  );

  // Out-of-range April activity must be filtered out of May timeline
  assert.equal(ops.recentActivities.length, 2);
  assert.equal(ops.recentActivities[0].id, 'act-2'); // newest first

  // Daily/weekly/monthly trend buckets exist
  assert.ok(ops.taskTrend.length >= 2);
});

test('Finance & HR confidentiality, RBAC CSV export authorization, workspace isolation, and formula escaping hold strictly', async () => {
  const svcInput = buildServiceTestInput();
  const opsInput = buildOperationsTestInput();
  const dateRange = resolveAnalyticsDateRange({
    preset: 'THIS_MONTH',
    timezone: 'UTC',
    fiscalYearStartMonth: 4,
    comparePreviousPeriod: false,
    referenceDate: new Date('2026-05-15T10:00:00.000Z'),
  });

  // 1. Without Finance access: outstandingPaise & associatedInstallmentRef are strictly null & omitted from CSV
  const restrictedSvc = computeServiceDeliveryAnalytics({
    ...svcInput,
    dateRange,
    todayIso: '2026-05-15',
    currency: 'INR',
    hasFinancePortalAccess: false,
    hasDriveClientsAccess: false,
    canViewProjectsRoute: false,
    canExportReports: true,
  });

  assert.ok(restrictedSvc.clients.every((c) => c.outstandingPaise === null));
  assert.ok(
    restrictedSvc.milestones.every((m) => m.associatedInstallmentRef === null)
  );

  const clientCsvRestricted = buildPhase5CsvFromComputed({
    dataset: 'CLIENT_SERVICE',
    service: restrictedSvc,
    operations: null,
  });
  assert.ok(!clientCsvRestricted.csvContent.includes('Outstanding (INR)'));
  assert.ok(clientCsvRestricted.csvContent.includes(`"'+BetaGlobal"`));

  const msCsvRestricted = buildPhase5CsvFromComputed({
    dataset: 'MILESTONE_REPORT',
    service: restrictedSvc,
    operations: null,
  });
  assert.ok(!msCsvRestricted.csvContent.includes('INST-101'));
  assert.ok(msCsvRestricted.csvContent.includes(`"'=DelayedGSTProject"`));

  // 2. Operations payload leaks no sensitive HR/security fields
  const ops = computeOperationsAnalytics({
    ...opsInput,
    dateRange,
    granularity: 'DAILY',
    todayIso: '2026-05-15',
    hasFinancePortalAccess: false,
    hasHrPortalAccess: false,
    hasEmployeeAnalyticsAccess: false,
    canViewProjectsRoute: false,
    canExportReports: true,
  });
  const opsJson = JSON.stringify(ops);
  for (const forbidden of [
    'passwordHash',
    'email',
    'phone',
    'salary',
    'exitReason',
    'ipAddress',
    'userAgent',
  ]) {
    assert.ok(!opsJson.includes(`"${forbidden}"`));
  }

  const overdueCsv = buildPhase5CsvFromComputed({
    dataset: 'OVERDUE_WORK',
    service: restrictedSvc,
    operations: ops,
  });
  assert.ok(overdueCsv.rowCount >= 2);

  // 3. Cross-workspace denial & RBAC export blocks
  const user = makeAuthUser({
    workspaceId: 'ws-a',
    permissions: ['analytics.portal.view', 'analytics.service.view'],
  });
  const wsDenied = resolveAnalyticsPortalAuthorizationForUser(user, 'ws-b');
  assert.equal(wsDenied.authorized, false);

  const noExportCtx = buildAnalyticsPortalAccessContext(
    user,
    ['analytics.portal.view', 'analytics.service.view'] as AnalyticsPortalPermissionKey[],
    'ws-a',
    'WS A'
  );
  await assert.rejects(
    () =>
      generatePhase5CsvExport({
        user,
        context: noExportCtx,
        dataset: 'PROJECT_DELIVERY',
        dateRange,
        granularity: 'WEEKLY',
      }),
    /Missing analytics\.reports\.export/
  );

  // User with service.view + reports.export cannot export TASK_PERFORMANCE without operations.view
  const serviceOnlyExportCtx = buildAnalyticsPortalAccessContext(
    user,
    [
      'analytics.portal.view',
      'analytics.service.view',
      'analytics.reports.export',
    ] as AnalyticsPortalPermissionKey[],
    'ws-a',
    'WS A'
  );
  await assert.rejects(
    () =>
      generatePhase5CsvExport({
        user,
        context: serviceOnlyExportCtx,
        dataset: 'TASK_PERFORMANCE',
        dateRange,
        granularity: 'WEEKLY',
      }),
    /analytics\.operations\.view/
  );
});

test('Phase 5 server actions module exports only async functions or types', () => {
  const filePath = path.resolve(
    process.cwd(),
    'features/business-analytics/actions/service-operations.actions.ts'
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
