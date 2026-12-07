import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import type { AuthUser } from '@/lib/rbac';
import {
  buildAnalyticsPortalAccessContext,
  resolveAnalyticsPortalAuthorizationForUser,
} from '@/features/business-analytics/lib/authorization';
import type { AnalyticsPortalPermissionKey } from '@/features/business-analytics/types';
import {
  buildPhase4CsvFromComputed,
  computeEmployeeAnalytics,
  computeEmployeeDetailAnalytics,
  computeSalesAnalytics,
  computeTaskProductivityIndicator,
  generatePhase4CsvExport,
  resolveAnalyticsDateRange,
  type Phase3DatasetInput,
  type RawAnalyticsDepartmentRow,
  type RawAnalyticsEmployeeRow,
  type RawAnalyticsProjectRow,
  type RawAnalyticsTaskHistoryRow,
  type RawAnalyticsTaskRow,
  type RawAnalyticsTeamRow,
  type SalesClientMetaRecord,
} from '@/features/business-analytics/services';

function makeAuthUser(overrides: Partial<AuthUser> = {}): AuthUser {
  return {
    id: 'user-p4',
    workspaceId: 'ws-p4',
    name: 'Analytics Manager',
    email: 'analytics@arthovista.in',
    loginRole: 'Finance',
    roleTitle: 'Operations Lead',
    roleId: 'role-ops',
    roleName: 'MANAGER',
    isAdmin: false,
    isSystemRole: false,
    departmentId: 'dept-ops',
    departmentName: 'Operations',
    teamId: null,
    managerId: null,
    teamLeadId: null,
    employeeCode: 'AV-401',
    employmentType: 'FULL_TIME',
    phone: '',
    onboardingStatus: 'COMPLETED',
    offboardedAt: null,
    deletedAt: null,
    tokenVersion: 1,
    status: 'ACTIVE',
    availability: 'AVAILABLE',
    avatarColor: '#635BDB',
    initials: 'AM',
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

function buildSalesClients(): SalesClientMetaRecord[] {
  return [
    {
      id: 'cli-1',
      name: 'Acme Industries',
      code: 'CL-001',
      status: 'ACTIVE',
      industry: 'Manufacturing',
      createdIsoDate: '2026-04-12',
    },
    {
      id: 'cli-2',
      name: '=FormulaClient', // CSV injection probe
      code: 'CL-002',
      status: 'ACTIVE',
      industry: 'SaaS',
      createdIsoDate: '2026-05-03',
    },
    {
      id: 'cli-3',
      name: 'Zero Deal Client',
      code: 'CL-003',
      status: 'ACTIVE',
      industry: 'Retail',
      createdIsoDate: '2026-05-10',
    },
    {
      id: 'cli-arch',
      name: 'Archived Client',
      code: 'CL-999',
      status: 'ARCHIVED',
      industry: 'Legacy',
      createdIsoDate: '2026-02-01',
    },
  ];
}

function buildSalesFinanceDataset(): Phase3DatasetInput {
  return {
    schedules: [
      {
        id: 'sch-1',
        scheduleReference: 'SCH-101',
        clientId: 'cli-1',
        clientName: 'Acme Industries',
        clientCode: 'CL-001',
        projectId: 'prj-1',
        projectCode: 'PRJ-01',
        projectName: 'Tax Retainer FY27',
        projectStatus: 'Active',
        serviceName: 'Tax Advisory',
        status: 'PARTIALLY_PAID',
        totalAmountPaise: 12_000_000, // Rs 1,20,000
        bookedIsoDate: '2026-04-15',
      },
      {
        id: 'sch-2',
        scheduleReference: 'SCH-102',
        clientId: 'cli-2',
        clientName: '=FormulaClient',
        clientCode: 'CL-002',
        projectId: 'prj-2',
        projectCode: 'PRJ-02',
        projectName: 'Audit Setup',
        projectStatus: 'Active',
        serviceName: 'Audit',
        status: 'COMPLETED',
        totalAmountPaise: 8_000_000, // Rs 80,000
        bookedIsoDate: '2026-05-06',
      },
      // Draft schedule -> MUST be excluded
      {
        id: 'sch-draft',
        scheduleReference: 'SCH-DRAFT',
        clientId: 'cli-3',
        clientName: 'Zero Deal Client',
        clientCode: 'CL-003',
        projectId: null,
        projectCode: null,
        projectName: null,
        projectStatus: null,
        serviceName: 'Audit',
        status: 'DRAFT',
        totalAmountPaise: 5_000_000,
        bookedIsoDate: '2026-05-11',
      },
      // Cancelled schedule -> MUST be excluded
      {
        id: 'sch-can',
        scheduleReference: 'SCH-CAN',
        clientId: 'cli-arch',
        clientName: 'Archived Client',
        clientCode: 'CL-999',
        projectId: null,
        projectCode: null,
        projectName: null,
        projectStatus: null,
        serviceName: 'Legacy',
        status: 'CANCELLED',
        totalAmountPaise: 3_000_000,
        bookedIsoDate: '2026-05-01',
      },
    ],
    installments: [
      {
        id: 'inst-1',
        installmentReference: 'INST-1',
        paymentScheduleId: 'sch-1',
        scheduleReference: 'SCH-101',
        scheduleStatus: 'PARTIALLY_PAID',
        clientId: 'cli-1',
        clientName: 'Acme Industries',
        clientCode: 'CL-001',
        projectId: 'prj-1',
        projectName: 'Tax Retainer FY27',
        amountPaise: 6_000_000,
        dueDate: '2026-04-25',
        status: 'PAID',
        activeDispute: false,
      },
      {
        id: 'inst-2',
        installmentReference: 'INST-2',
        paymentScheduleId: 'sch-1',
        scheduleReference: 'SCH-101',
        scheduleStatus: 'PARTIALLY_PAID',
        clientId: 'cli-1',
        clientName: 'Acme Industries',
        clientCode: 'CL-001',
        projectId: 'prj-1',
        projectName: 'Tax Retainer FY27',
        amountPaise: 6_000_000,
        dueDate: '2026-05-25',
        status: 'DUE',
        activeDispute: false,
      },
      {
        id: 'inst-3',
        installmentReference: 'INST-3',
        paymentScheduleId: 'sch-2',
        scheduleReference: 'SCH-102',
        scheduleStatus: 'COMPLETED',
        clientId: 'cli-2',
        clientName: '=FormulaClient',
        clientCode: 'CL-002',
        projectId: 'prj-2',
        projectName: 'Audit Setup',
        amountPaise: 8_000_000,
        dueDate: '2026-05-10',
        status: 'PAID',
        activeDispute: false,
      },
    ],
    manualPayments: [
      {
        id: 'mp-1',
        paymentInstallmentId: 'inst-1',
        paymentScheduleId: 'sch-1',
        scheduleStatus: 'PARTIALLY_PAID',
        clientId: 'cli-1',
        projectId: 'prj-1',
        paymentMethod: 'BANK_TRANSFER',
        amountPaise: 6_000_000,
        paymentDate: '2026-04-24',
        verificationStatus: 'VERIFIED',
      },
      {
        id: 'mp-pending',
        paymentInstallmentId: 'inst-2',
        paymentScheduleId: 'sch-1',
        scheduleStatus: 'PARTIALLY_PAID',
        clientId: 'cli-1',
        projectId: 'prj-1',
        paymentMethod: 'UPI',
        amountPaise: 6_000_000,
        paymentDate: '2026-05-14',
        verificationStatus: 'PENDING_VERIFICATION',
      },
    ],
    gatewayTransactions: [
      {
        id: 'tx-1',
        paymentInstallmentId: 'inst-3',
        paymentScheduleId: 'sch-2',
        scheduleStatus: 'COMPLETED',
        clientId: 'cli-2',
        projectId: 'prj-2',
        paymentMethod: 'upi',
        amountPaise: 8_000_000,
        gatewayStatus: 'CAPTURED',
        occurredIsoDate: '2026-05-09',
      },
    ],
    refunds: [
      {
        id: 'ref-1',
        refundReference: 'REF-1',
        paymentInstallmentId: 'inst-3',
        paymentScheduleId: 'sch-2',
        scheduleReference: 'SCH-102',
        scheduleStatus: 'COMPLETED',
        clientId: 'cli-2',
        clientName: '=FormulaClient',
        projectId: 'prj-2',
        amountPaise: 1_000_000, // Rs 10,000 processed refund
        status: 'PROCESSED',
        reason: 'Fee discount',
        requestedIsoDate: '2026-05-10',
        processedIsoDate: '2026-05-11',
      },
    ],
  };
}

function buildEmployeeTestDataset(): {
  employees: RawAnalyticsEmployeeRow[];
  departments: RawAnalyticsDepartmentRow[];
  teams: RawAnalyticsTeamRow[];
  projects: RawAnalyticsProjectRow[];
  tasks: RawAnalyticsTaskRow[];
  taskHistories: RawAnalyticsTaskHistoryRow[];
} {
  return {
    departments: [
      { id: 'dept-tax', name: 'Tax & Advisory', isActive: true },
      { id: 'dept-audit', name: 'Audit & Assurance', isActive: true },
    ],
    teams: [
      {
        id: 'team-gst',
        name: 'GST Filing Pod',
        departmentId: 'dept-tax',
        departmentName: 'Tax & Advisory',
        isActive: true,
      },
      {
        id: 'team-stat',
        name: 'Statutory Audit Pod',
        departmentId: 'dept-audit',
        departmentName: 'Audit & Assurance',
        isActive: true,
      },
    ],
    employees: [
      {
        id: 'emp-1',
        name: 'Aarav Sharma',
        employeeCode: 'AV-101',
        roleTitle: 'Senior Associate',
        departmentId: 'dept-tax',
        departmentName: 'Tax & Advisory',
        teamId: 'team-gst',
        teamName: 'GST Filing Pod',
        employmentType: 'FULL_TIME',
        status: 'ACTIVE',
        deletedAt: null,
        offboardedAt: null,
        joinedDate: '2026-01-10',
        createdIsoDate: '2026-01-10',
      },
      {
        id: 'emp-2',
        name: '+Neha=Verma', // Formula injection probe
        employeeCode: 'AV-102',
        roleTitle: 'Audit Analyst',
        departmentId: 'dept-audit',
        departmentName: 'Audit & Assurance',
        teamId: 'team-stat',
        teamName: 'Statutory Audit Pod',
        employmentType: 'FULL_TIME',
        status: 'ACTIVE',
        deletedAt: null,
        offboardedAt: null,
        joinedDate: '2026-05-02', // Hired inside May 2026
        createdIsoDate: '2026-05-02',
      },
      {
        id: 'emp-3',
        name: 'Former Staff',
        employeeCode: 'AV-099',
        roleTitle: 'Associate',
        departmentId: 'dept-tax',
        departmentName: 'Tax & Advisory',
        teamId: null,
        teamName: null,
        employmentType: 'FULL_TIME',
        status: 'INACTIVE',
        deletedAt: null,
        offboardedAt: new Date('2026-03-20T00:00:00.000Z'),
        joinedDate: '2025-11-01',
        createdIsoDate: '2025-11-01',
      },
    ],
    projects: [
      {
        id: 'prj-tax',
        code: 'PRJ-TAX',
        name: 'GST FY26',
        status: 'Active',
        departmentId: 'dept-tax',
        members: [{ userId: 'emp-1', projectRole: 'LEAD' }],
      },
      {
        id: 'prj-aud',
        code: 'PRJ-AUD',
        name: 'Stat Audit',
        status: 'Active',
        departmentId: 'dept-audit',
        members: [{ userId: 'emp-2', projectRole: 'MEMBER' }],
      },
    ],
    tasks: [
      // emp-1 Task 1: Created May 01, due May 10, completed May 05 (on time, 4d)
      {
        id: 't-1',
        code: 'TSK-1',
        title: 'Prepare GSTR-3B',
        projectId: 'prj-tax',
        projectName: 'GST FY26',
        departmentId: 'dept-tax',
        assigneeId: 'emp-1',
        priority: 'High',
        status: 'Completed',
        dueDate: '2026-05-10',
        createdIsoDate: '2026-05-01',
        createdAtMs: Date.parse('2026-05-01T00:00:00.000Z'),
        completedIsoDate: '2026-05-05',
        completedAtMs: Date.parse('2026-05-05T00:00:00.000Z'),
        updatedIsoDate: '2026-05-05',
      },
      // emp-1 Task 2: Created May 02, due May 04, completed May 08 (late, 6d)
      {
        id: 't-2',
        code: 'TSK-2',
        title: 'Reconcile ITC Ledger',
        projectId: 'prj-tax',
        projectName: 'GST FY26',
        departmentId: 'dept-tax',
        assigneeId: 'emp-1',
        priority: 'Medium',
        status: 'Completed',
        dueDate: '2026-05-04',
        createdIsoDate: '2026-05-02',
        createdAtMs: Date.parse('2026-05-02T00:00:00.000Z'),
        completedIsoDate: '2026-05-08',
        completedAtMs: Date.parse('2026-05-08T00:00:00.000Z'),
        updatedIsoDate: '2026-05-08',
      },
      // emp-1 Task 3: Created May 03, due May 10 (< todayIso May 15) -> Pending + Overdue!
      {
        id: 't-3',
        code: 'TSK-3',
        title: 'Vendor Notice Reply',
        projectId: 'prj-tax',
        projectName: 'GST FY26',
        departmentId: 'dept-tax',
        assigneeId: 'emp-1',
        priority: 'High',
        status: 'In Progress',
        dueDate: '2026-05-10',
        createdIsoDate: '2026-05-03',
        createdAtMs: Date.parse('2026-05-03T00:00:00.000Z'),
        completedIsoDate: null,
        completedAtMs: null,
        updatedIsoDate: '2026-05-14',
      },
      // emp-1 Task 4: Created Apr 20, still open (carryover into May cohort), due May 25 -> Pending, NOT overdue
      {
        id: 't-4',
        code: 'TSK-4',
        title: 'Annual Turnover Check',
        projectId: 'prj-tax',
        projectName: 'GST FY26',
        departmentId: 'dept-tax',
        assigneeId: 'emp-1',
        priority: 'Low',
        status: 'Todo',
        dueDate: '2026-05-25',
        createdIsoDate: '2026-04-20',
        createdAtMs: Date.parse('2026-04-20T00:00:00.000Z'),
        completedIsoDate: null,
        completedAtMs: null,
        updatedIsoDate: '2026-04-22',
      },
      // Out-of-period completed task (completed Apr 15 before May 01 start) -> excluded from May cohort
      {
        id: 't-old',
        code: 'TSK-0',
        title: 'March Close',
        projectId: 'prj-tax',
        projectName: 'GST FY26',
        departmentId: 'dept-tax',
        assigneeId: 'emp-1',
        priority: 'Low',
        status: 'Completed',
        dueDate: '2026-04-16',
        createdIsoDate: '2026-04-10',
        createdAtMs: Date.parse('2026-04-10T00:00:00.000Z'),
        completedIsoDate: '2026-04-15',
        completedAtMs: Date.parse('2026-04-15T00:00:00.000Z'),
        updatedIsoDate: '2026-04-15',
      },
      // emp-2 Task 5: Completed without dueDate -> undated completion, excluded from on-time denominator
      {
        id: 't-5',
        code: 'TSK-5',
        title: 'Trial Balance Sample',
        projectId: 'prj-aud',
        projectName: 'Stat Audit',
        departmentId: 'dept-audit',
        assigneeId: 'emp-2',
        priority: 'Medium',
        status: 'Completed',
        dueDate: '',
        createdIsoDate: '2026-05-05',
        createdAtMs: Date.parse('2026-05-05T00:00:00.000Z'),
        completedIsoDate: '2026-05-07',
        completedAtMs: Date.parse('2026-05-07T00:00:00.000Z'),
        updatedIsoDate: '2026-05-07',
      },
    ],
    taskHistories: [
      {
        id: 'hist-1',
        taskId: 't-3',
        taskCode: 'TSK-3',
        taskTitle: 'Vendor Notice Reply',
        actorId: 'emp-1',
        action: 'Moved to In Progress',
        timestamp: '2026-05-14T11:30:00.000Z',
        isoDate: '2026-05-14',
      },
    ],
  };
}

test('Sales analytics computes client acquisition, booked vs net revenue, concentration, and unavailable CRM/Telecaller disclosures', () => {
  const dateRange = resolveAnalyticsDateRange({
    preset: 'THIS_FY',
    timezone: 'UTC',
    fiscalYearStartMonth: 4,
    comparePreviousPeriod: true,
    referenceDate: new Date('2026-05-15T10:00:00.000Z'),
  });

  const sales = computeSalesAnalytics({
    clients: buildSalesClients(),
    financeDataset: buildSalesFinanceDataset(),
    dateRange,
    todayIso: '2026-05-15',
    currency: 'INR',
    hasFinancePortalAccess: true,
    hasDriveClientsAccess: false,
    canExportReports: true,
  });

  const kpi = (id: string) => sales.kpis.find((k) => k.id === id);

  assert.equal(kpi('total_clients_acquired')?.value, 3); // 3 ACTIVE, 1 ARCHIVED excluded
  assert.equal(kpi('new_clients_period')?.value, 3); // cli-1 (Apr), cli-2 (May), cli-3 (May)
  assert.equal(kpi('active_client_ratio')?.value, 75); // 3 / 4 = 75.0%
  assert.equal(kpi('sales_revenue_booked')?.value, 20_000_000); // 120k + 80k (DRAFT/CANCELLED excluded)
  assert.equal(kpi('sales_revenue_collected')?.value, 13_000_000); // 60k + 80k - 10k refund (mp-pending excluded)
  assert.equal(kpi('sales_average_deal_value')?.value, 10_000_000); // 200k / 2 schedules
  assert.equal(kpi('top_client_share')?.value, 60); // 120k / 200k = 60.0%

  // Zero-deal active client is included while archived zero-deal client is omitted
  assert.equal(sales.clientContributions.length, 3);
  assert.equal(sales.clientContributions[0].clientId, 'cli-1');
  assert.equal(sales.clientContributions[0].drilldownHref, '/finance/schedules?clientId=cli-1');
  assert.equal(sales.projectPerformance.length, 2);

  // Explicit CRM & Telecaller unavailability disclosure (no fabricated funnel/calls)
  assert.equal(sales.unavailableModules.length, 2);
  assert.ok(
    sales.unavailableModules.every((u) =>
      u.reason.includes('Not Available — CRM/Telecaller module not implemented')
    )
  );
});

test('Employee productivity calculations preserve cohort invariants, on-time & avg days math, and transparent Task Productivity Indicator', () => {
  const ds = buildEmployeeTestDataset();
  const dateRange = resolveAnalyticsDateRange({
    preset: 'THIS_MONTH',
    timezone: 'UTC',
    fiscalYearStartMonth: 4,
    comparePreviousPeriod: false,
    referenceDate: new Date('2026-05-15T10:00:00.000Z'),
  });

  const result = computeEmployeeAnalytics({
    ...ds,
    dateRange,
    todayIso: '2026-05-15',
    hasHrPortalAccess: false,
    canExportReports: true,
  });

  const kpi = (id: string) => result.kpis.find((k) => k.id === id);

  assert.equal(result.overview.totalActiveEmployees, 2);
  assert.equal(result.overview.totalInactiveEmployees, 1);
  assert.equal(result.overview.newEmployeesInPeriod, 1); // emp-2 joined May 02

  // Cohort has 5 tasks total (t-1..t-5); t-old completed Apr 15 is excluded
  assert.equal(kpi('tasks_assigned')?.value, 5);
  assert.equal(kpi('tasks_completed')?.value, 3); // t-1, t-2, t-5
  assert.equal(kpi('tasks_pending')?.value, 2); // t-3, t-4
  assert.equal(kpi('tasks_overdue')?.value, 1); // t-3 only
  assert.equal(kpi('task_completion_rate')?.value, 60); // 3 / 5
  assert.equal(kpi('ontime_completion_rate')?.value, 50); // t-1 on-time vs t-2 late (t-5 undated omitted)
  assert.equal(kpi('avg_completion_days')?.value, 4); // (4 + 6 + 2) / 3 = 4.0d

  const emp1 = result.employees.find((e) => e.employeeId === 'emp-1');
  assert.ok(emp1);
  assert.equal(emp1.assignedTasks, 4);
  assert.equal(emp1.completedTasks, 2);
  assert.equal(emp1.pendingTasks, 2);
  assert.equal(emp1.assignedTasks, emp1.completedTasks + emp1.pendingTasks);
  assert.equal(emp1.overdueTasks, 1);
  assert.equal(emp1.avgCompletionDays, 5); // (4 + 6) / 2 = 5.0d
  assert.equal(emp1.lastTaskActivityIso, '2026-05-14');
  // Score: ((2/4)*75 + (1/2)*25) - (1/4)*20 = 37.5 + 12.5 - 5 = 45
  assert.equal(emp1.taskProductivityIndicator, 45);
  // Confidentiality & access check: HR portal disabled => hrProfileHref === null
  assert.equal(emp1.hrProfileHref, null);

  const emp2 = result.employees.find((e) => e.employeeId === 'emp-2');
  assert.ok(emp2);
  assert.equal(emp2.assignedTasks, 1);
  assert.equal(emp2.completedTasks, 1);
  assert.equal(emp2.onTimeCompletionRatePercent, null); // undated completion
  // No dated completions -> (1/1)*100 - 0 = 100
  assert.equal(emp2.taskProductivityIndicator, 100);

  const emp3 = result.employees.find((e) => e.employeeId === 'emp-3');
  assert.ok(emp3);
  assert.equal(emp3.assignedTasks, 0);
  assert.equal(emp3.taskProductivityIndicator, null); // Null on zero workload

  // Direct pure helper bounds & edge cases
  assert.equal(
    computeTaskProductivityIndicator({
      assignedTasks: 0,
      completedTasks: 0,
      overdueTasks: 0,
      datedCompletedTasks: 0,
      onTimeCompletedTasks: 0,
    }),
    null
  );
  assert.equal(
    computeTaskProductivityIndicator({
      assignedTasks: 4,
      completedTasks: 0,
      overdueTasks: 4,
      datedCompletedTasks: 0,
      onTimeCompletedTasks: 0,
    }),
    0
  );
});

test('Department/team filtering, empty datasets, and employee detail drawer work accurately', () => {
  const ds = buildEmployeeTestDataset();
  const dateRange = resolveAnalyticsDateRange({
    preset: 'THIS_MONTH',
    timezone: 'UTC',
    fiscalYearStartMonth: 4,
    comparePreviousPeriod: false,
    referenceDate: new Date('2026-05-15T10:00:00.000Z'),
  });

  const filtered = computeEmployeeAnalytics({
    ...ds,
    dateRange,
    todayIso: '2026-05-15',
    hasHrPortalAccess: true,
    canExportReports: true,
    filters: { departmentId: 'dept-tax', teamId: 'team-gst' },
  });

  assert.equal(filtered.employees.length, 1);
  assert.equal(filtered.employees[0].employeeId, 'emp-1');
  assert.equal(filtered.employees[0].hrProfileHref, '/hr/employees');
  assert.equal(filtered.departments.length, 1);
  assert.equal(filtered.departments[0].departmentId, 'dept-tax');

  const detail = computeEmployeeDetailAnalytics({
    employeeRow: filtered.employees[0],
    projects: ds.projects,
    tasks: ds.tasks,
    taskHistories: ds.taskHistories,
    dateRange,
    todayIso: '2026-05-15',
  });
  assert.equal(detail.assignedProjects.length, 1);
  assert.equal(detail.assignedProjects[0].projectCode, 'PRJ-TAX');
  assert.equal(detail.recentTasks.filter((t) => t.isOverdue).length, 1);
  assert.equal(detail.recentTaskHistory.length, 1);

  // Empty dataset safety check
  const empty = computeEmployeeAnalytics({
    employees: [],
    departments: [],
    teams: [],
    projects: [],
    tasks: [],
    taskHistories: [],
    dateRange,
    todayIso: '2026-05-15',
    hasHrPortalAccess: false,
    canExportReports: false,
  });
  assert.equal(empty.overview.totalActiveEmployees, 0);
  assert.equal(
    empty.kpis.find((k) => k.id === 'task_completion_rate')?.value,
    null
  );
});

test('HR confidentiality boundaries forbid sensitive fields, enforce cross-workspace & RBAC CSV export blocks, and escape formulas', async () => {
  const ds = buildEmployeeTestDataset();
  const dateRange = resolveAnalyticsDateRange({
    preset: 'THIS_MONTH',
    timezone: 'UTC',
    fiscalYearStartMonth: 4,
    comparePreviousPeriod: false,
    referenceDate: new Date('2026-05-15T10:00:00.000Z'),
  });

  const empAnalytics = computeEmployeeAnalytics({
    ...ds,
    dateRange,
    todayIso: '2026-05-15',
    hasHrPortalAccess: false,
    canExportReports: true,
  });

  // Never expose confidential HR/Vault/PII fields in Employee DTOs
  const forbiddenKeys = [
    'passwordHash',
    'email',
    'phone',
    'salary',
    'exitReason',
    'documents',
    'totpSecret',
  ];
  const serialized = JSON.stringify(empAnalytics);
  for (const key of forbiddenKeys) {
    assert.ok(
      !serialized.includes(`"${key}"`),
      `Forbidden confidential key found in Employee DTO: ${key}`
    );
  }

  const sales = computeSalesAnalytics({
    clients: buildSalesClients(),
    financeDataset: buildSalesFinanceDataset(),
    dateRange,
    todayIso: '2026-05-15',
    currency: 'INR',
    hasFinancePortalAccess: false,
    hasDriveClientsAccess: false,
    canExportReports: true,
  });

  // CSV formula injection escaping
  const salesCsv = buildPhase4CsvFromComputed({
    dataset: 'CLIENT_REVENUE_CONTRIBUTION',
    sales,
    employees: null,
  });
  assert.ok(salesCsv.csvContent.includes(`"'=FormulaClient"`));

  const empCsv = buildPhase4CsvFromComputed({
    dataset: 'EMPLOYEE_PRODUCTIVITY',
    sales: null,
    employees: empAnalytics,
  });
  assert.ok(empCsv.csvContent.includes(`"'+Neha=Verma"`));
  assert.equal(empCsv.rowCount, 3);

  // Cross-workspace authorization block
  const wrongWsUser = makeAuthUser({
    workspaceId: 'ws-a',
    permissions: ['analytics.portal.view', 'analytics.employee.view'],
  });
  const wsDenied = resolveAnalyticsPortalAuthorizationForUser(wrongWsUser, 'ws-b');
  assert.equal(wsDenied.authorized, false);
  if (!wsDenied.authorized) assert.equal(wsDenied.reason, 'WORKSPACE_MISMATCH');

  // Export without analytics.reports.export -> 403
  const noExportUser = makeAuthUser({
    permissions: ['analytics.portal.view', 'analytics.sales.view'],
  });
  const basePermissions: AnalyticsPortalPermissionKey[] = [
    'analytics.portal.view',
    'analytics.sales.view',
  ];
  const baseContext = buildAnalyticsPortalAccessContext(
    noExportUser,
    basePermissions,
    noExportUser.workspaceId,
    'Test WS'
  );

  await assert.rejects(
    () =>
      generatePhase4CsvExport({
        user: noExportUser,
        context: baseContext,
        dataset: 'SALES_SUMMARY',
        dateRange,
      }),
    /Missing analytics\.reports\.export/
  );

  // Export with reports.export + sales.view trying EMPLOYEE dataset -> 403
  const exportSalesOnlyPerms: AnalyticsPortalPermissionKey[] = [
    'analytics.portal.view',
    'analytics.sales.view',
    'analytics.reports.export',
  ];
  await assert.rejects(
    () =>
      generatePhase4CsvExport({
        user: noExportUser,
        context: buildAnalyticsPortalAccessContext(
          noExportUser,
          exportSalesOnlyPerms,
          noExportUser.workspaceId,
          'Test WS'
        ),
        dataset: 'EMPLOYEE_PRODUCTIVITY',
        dateRange,
      }),
    /analytics\.employee\.view/
  );
});

test('Phase 4 sales-employee server actions export only async functions or types', () => {
  const filePath = path.resolve(
    process.cwd(),
    'features/business-analytics/actions/sales-employee.actions.ts'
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
