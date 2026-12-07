import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import type { AuthUser } from '@/lib/rbac';
import { resolveAnalyticsPortalAuthorizationForUser } from '@/features/business-analytics/lib/authorization';
import {
  buildRevenueCollectionsCsvFromComputed,
  computeCollectionsAnalytics,
  computeRevenueAnalytics,
  diffCalendarDays,
  generateRevenueCollectionsCsvExport,
  getFiscalYearInfo,
  resolveAnalyticsDateRange,
  type Phase3DatasetInput,
} from '@/features/business-analytics/services';

function makeAuthUser(overrides: Partial<AuthUser> = {}): AuthUser {
  return {
    id: 'user-fin',
    workspaceId: 'ws-fin-1',
    name: 'Finance Lead',
    email: 'fin@arthovista.in',
    loginRole: 'Finance',
    roleTitle: 'Finance Manager',
    roleId: 'role-fin',
    roleName: 'MANAGER',
    isAdmin: false,
    isSystemRole: false,
    departmentId: 'dept-fin',
    departmentName: 'Finance',
    teamId: null,
    managerId: null,
    teamLeadId: null,
    employeeCode: 'AV-201',
    employmentType: 'FULL_TIME',
    phone: '',
    onboardingStatus: 'COMPLETED',
    offboardedAt: null,
    deletedAt: null,
    tokenVersion: 1,
    status: 'ACTIVE',
    availability: 'AVAILABLE',
    avatarColor: '#635BDB',
    initials: 'FL',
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

function buildRichTestDataset(): Phase3DatasetInput {
  return {
    schedules: [
      // Active in FY26-27 May: Rs 1,00,000 GST Advisory
      {
        id: 'sch-1',
        scheduleReference: 'SCH-001',
        clientId: 'cli-1',
        clientName: 'Acme Corp',
        clientCode: 'CL-001',
        projectId: 'prj-1',
        projectCode: 'PRJ-001',
        projectName: 'FY26 Compliance',
        projectStatus: 'Active',
        serviceName: 'Tax Advisory',
        status: 'PARTIALLY_PAID',
        totalAmountPaise: 10_000_000,
        bookedIsoDate: '2026-05-02',
      },
      // Active in May (Booked): Rs 60,000 Startup Setup -> has overdue & upcoming installments across ageing buckets
      {
        id: 'sch-2',
        scheduleReference: 'SCH-002',
        clientId: 'cli-2',
        clientName: '=Beta+Traders', // Formula injection probe for CSV test
        clientCode: 'CL-002',
        projectId: 'prj-2',
        projectCode: 'PRJ-002',
        projectName: 'Incorporation',
        projectStatus: 'Active',
        serviceName: 'Entity Setup',
        status: 'ACTIVE',
        totalAmountPaise: 6_000_000,
        bookedIsoDate: '2026-01-15',
      },
      // Draft schedule -> MUST be excluded from booked & outstanding
      {
        id: 'sch-draft',
        scheduleReference: 'SCH-DRAFT',
        clientId: 'cli-1',
        clientName: 'Acme Corp',
        clientCode: 'CL-001',
        projectId: null,
        projectCode: null,
        projectName: null,
        projectStatus: null,
        serviceName: 'Audit',
        status: 'DRAFT',
        totalAmountPaise: 5_000_000,
        bookedIsoDate: '2026-05-05',
      },
      // Cancelled schedule -> MUST be excluded from booked & outstanding
      {
        id: 'sch-cancel',
        scheduleReference: 'SCH-CAN',
        clientId: 'cli-1',
        clientName: 'Acme Corp',
        clientCode: 'CL-001',
        projectId: null,
        projectCode: null,
        projectName: null,
        projectStatus: null,
        serviceName: 'Audit',
        status: 'CANCELLED',
        totalAmountPaise: 4_000_000,
        bookedIsoDate: '2026-05-08',
      },
      // Previous FY (Jan 2026, FY 2025-26) for FY comparison test: Rs 40,000
      {
        id: 'sch-prev-fy',
        scheduleReference: 'SCH-000',
        clientId: 'cli-1',
        clientName: 'Acme Corp',
        clientCode: 'CL-001',
        projectId: 'prj-1',
        projectCode: 'PRJ-001',
        projectName: 'FY26 Compliance',
        projectStatus: 'Active',
        serviceName: 'Tax Advisory',
        status: 'COMPLETED',
        totalAmountPaise: 4_000_000,
        bookedIsoDate: '2026-02-10',
      },
    ],
    installments: [
      // Inst 1 on sch-1 (due May 10): Rs 50,000 -> Rs 50,000 Manual VERIFIED -> PAID (0 rem)
      {
        id: 'i-1',
        installmentReference: 'INST-1',
        paymentScheduleId: 'sch-1',
        scheduleReference: 'SCH-001',
        scheduleStatus: 'PARTIALLY_PAID',
        clientId: 'cli-1',
        clientName: 'Acme Corp',
        clientCode: 'CL-001',
        projectId: 'prj-1',
        projectName: 'FY26 Compliance',
        amountPaise: 5_000_000,
        dueDate: '2026-05-10',
        status: 'PAID',
        activeDispute: false,
      },
      // Inst 2 on sch-1 (due May 20 = +5 days ahead from May 15): Rs 50,000 -> Rs 30,000 Gateway CAPTURED - Rs 10,000 PROCESSED refund = Rs 20,000 paid -> Rs 30,000 Not yet due (due in 7d)
      {
        id: 'i-2',
        installmentReference: 'INST-2',
        paymentScheduleId: 'sch-1',
        scheduleReference: 'SCH-001',
        scheduleStatus: 'PARTIALLY_PAID',
        clientId: 'cli-1',
        clientName: 'Acme Corp',
        clientCode: 'CL-001',
        projectId: 'prj-1',
        projectName: 'FY26 Compliance',
        amountPaise: 5_000_000,
        dueDate: '2026-05-20',
        status: 'PARTIALLY_PAID',
        activeDispute: false,
      },
      // sch-2 Ageing buckets relative to todayIso = '2026-05-15':
      // i-3: due 2026-05-01 (14d overdue -> 1-30 bucket): Rs 15,000 unpaid
      {
        id: 'i-3',
        installmentReference: 'INST-3',
        paymentScheduleId: 'sch-2',
        scheduleReference: 'SCH-002',
        scheduleStatus: 'ACTIVE',
        clientId: 'cli-2',
        clientName: '=Beta+Traders',
        clientCode: 'CL-002',
        projectId: 'prj-2',
        projectName: 'Incorporation',
        amountPaise: 1_500_000,
        dueDate: '2026-05-01',
        status: 'DUE',
        activeDispute: false,
      },
      // i-4: due 2026-04-01 (44d overdue -> 31-60 bucket): Rs 15,000 unpaid
      {
        id: 'i-4',
        installmentReference: 'INST-4',
        paymentScheduleId: 'sch-2',
        scheduleReference: 'SCH-002',
        scheduleStatus: 'ACTIVE',
        clientId: 'cli-2',
        clientName: '=Beta+Traders',
        clientCode: 'CL-002',
        projectId: 'prj-2',
        projectName: 'Incorporation',
        amountPaise: 1_500_000,
        dueDate: '2026-04-01',
        status: 'OVERDUE',
        activeDispute: true,
      },
      // i-5: due 2026-03-01 (75d overdue -> 61-90 bucket): Rs 15,000 unpaid
      {
        id: 'i-5',
        installmentReference: 'INST-5',
        paymentScheduleId: 'sch-2',
        scheduleReference: 'SCH-002',
        scheduleStatus: 'ACTIVE',
        clientId: 'cli-2',
        clientName: '=Beta+Traders',
        clientCode: 'CL-002',
        projectId: 'prj-2',
        projectName: 'Incorporation',
        amountPaise: 1_500_000,
        dueDate: '2026-03-01',
        status: 'OVERDUE',
        activeDispute: false,
      },
      // i-6: due 2026-01-20 (115d overdue -> 90+ bucket): Rs 15,000 unpaid
      {
        id: 'i-6',
        installmentReference: 'INST-6',
        paymentScheduleId: 'sch-2',
        scheduleReference: 'SCH-002',
        scheduleStatus: 'ACTIVE',
        clientId: 'cli-2',
        clientName: '=Beta+Traders',
        clientCode: 'CL-002',
        projectId: 'prj-2',
        projectName: 'Incorporation',
        amountPaise: 1_500_000,
        dueDate: '2026-01-20',
        status: 'OVERDUE',
        activeDispute: false,
      },
      // Cancelled installment -> excluded
      {
        id: 'i-cancel',
        installmentReference: 'INST-CAN',
        paymentScheduleId: 'sch-cancel',
        scheduleReference: 'SCH-CAN',
        scheduleStatus: 'CANCELLED',
        clientId: 'cli-1',
        clientName: 'Acme Corp',
        clientCode: 'CL-001',
        projectId: null,
        projectName: null,
        amountPaise: 4_000_000,
        dueDate: '2026-05-01',
        status: 'CANCELLED',
        activeDispute: false,
      },
      // Prev FY paid installment
      {
        id: 'i-prev',
        installmentReference: 'INST-0',
        paymentScheduleId: 'sch-prev-fy',
        scheduleReference: 'SCH-000',
        scheduleStatus: 'COMPLETED',
        clientId: 'cli-1',
        clientName: 'Acme Corp',
        clientCode: 'CL-001',
        projectId: 'prj-1',
        projectName: 'FY26 Compliance',
        amountPaise: 4_000_000,
        dueDate: '2026-02-15',
        status: 'PAID',
        activeDispute: false,
      },
    ],
    manualPayments: [
      {
        id: 'mp-1',
        paymentInstallmentId: 'i-1',
        paymentScheduleId: 'sch-1',
        scheduleStatus: 'PARTIALLY_PAID',
        clientId: 'cli-1',
        projectId: 'prj-1',
        paymentMethod: 'BANK_TRANSFER',
        amountPaise: 5_000_000,
        paymentDate: '2026-05-10',
        verificationStatus: 'VERIFIED',
      },
      // Pending verification manual receipt -> must NOT enter Net Collected or reduce balance!
      {
        id: 'mp-pending',
        paymentInstallmentId: 'i-3',
        paymentScheduleId: 'sch-2',
        scheduleStatus: 'ACTIVE',
        clientId: 'cli-2',
        projectId: 'prj-2',
        paymentMethod: 'UPI',
        amountPaise: 1_500_000,
        paymentDate: '2026-05-14',
        verificationStatus: 'PENDING_VERIFICATION',
      },
      // Prev FY verified receipt
      {
        id: 'mp-prev',
        paymentInstallmentId: 'i-prev',
        paymentScheduleId: 'sch-prev-fy',
        scheduleStatus: 'COMPLETED',
        clientId: 'cli-1',
        projectId: 'prj-1',
        paymentMethod: 'BANK_TRANSFER',
        amountPaise: 4_000_000,
        paymentDate: '2026-02-15',
        verificationStatus: 'VERIFIED',
      },
    ],
    gatewayTransactions: [
      {
        id: 'tx-1',
        paymentInstallmentId: 'i-2',
        paymentScheduleId: 'sch-1',
        scheduleStatus: 'PARTIALLY_PAID',
        clientId: 'cli-1',
        projectId: 'prj-1',
        paymentMethod: 'upi',
        amountPaise: 3_000_000,
        gatewayStatus: 'CAPTURED',
        occurredIsoDate: '2026-05-12',
      },
      // Failed tx -> excluded
      {
        id: 'tx-fail',
        paymentInstallmentId: 'i-2',
        paymentScheduleId: 'sch-1',
        scheduleStatus: 'PARTIALLY_PAID',
        clientId: 'cli-1',
        projectId: 'prj-1',
        paymentMethod: 'card',
        amountPaise: 500_000,
        gatewayStatus: 'FAILED',
        occurredIsoDate: '2026-05-11',
      },
    ],
    refunds: [
      {
        id: 'ref-1',
        refundReference: 'REF-001',
        paymentInstallmentId: 'i-2',
        paymentScheduleId: 'sch-1',
        scheduleReference: 'SCH-001',
        scheduleStatus: 'PARTIALLY_PAID',
        clientId: 'cli-1',
        clientName: 'Acme Corp',
        projectId: 'prj-1',
        amountPaise: 1_000_000,
        status: 'PROCESSED',
        reason: 'Partial fee adjustment',
        requestedIsoDate: '2026-05-13',
        processedIsoDate: '2026-05-14',
      },
      // Pending refund (REQUESTED) -> must NOT deduct from net collected
      {
        id: 'ref-pend',
        refundReference: 'REF-002',
        paymentInstallmentId: 'i-2',
        paymentScheduleId: 'sch-1',
        scheduleReference: 'SCH-001',
        scheduleStatus: 'PARTIALLY_PAID',
        clientId: 'cli-1',
        clientName: 'Acme Corp',
        projectId: 'prj-1',
        amountPaise: 500_000,
        status: 'REQUESTED',
        reason: 'Requested extra refund',
        requestedIsoDate: '2026-05-15',
        processedIsoDate: null,
      },
    ],
  };
}

test('Revenue analytics computes booked, gross, net, refunds, deal avg, FY comparison and scheduled forecast accurately', () => {
  const dataset = buildRichTestDataset();
  const dateRange = resolveAnalyticsDateRange({
    preset: 'THIS_FY',
    timezone: 'UTC',
    fiscalYearStartMonth: 4,
    comparePreviousPeriod: true,
    referenceDate: new Date('2026-05-15T10:00:00.000Z'),
  });

  const rev = computeRevenueAnalytics({
    dataset,
    dateRange,
    granularity: 'MONTHLY',
    todayIso: '2026-05-15',
    currency: 'INR',
    hasFinancePortalAccess: true,
    canExportReports: true,
  });

  const findKpi = (id: string) => rev.kpis.find((k) => k.id === id);

  // In THIS_FY (2026-04-01..2026-05-15): only sch-1 is booked -> Rs 1,00,000
  assert.equal(findKpi('revenue_booked')?.value, 10_000_000);
  // Gross in period = mp-1 (50k) + tx-1 (30k) = 80k (mp-pending & tx-fail excluded)
  assert.equal(findKpi('gross_revenue_collected')?.value, 8_000_000);
  // Refund processed = ref-1 (10k); ref-pend (5k) excluded
  assert.equal(findKpi('refunded_amount')?.value, 1_000_000);
  // Net = 80k - 10k = 70k
  assert.equal(findKpi('net_revenue_collected')?.value, 7_000_000);
  // Average Deal Value = 1,00,000 / 1 = 1,00,000
  assert.equal(findKpi('average_deal_value')?.value, 10_000_000);

  // Outstanding = 30k (i-2) + 60k (i-3..6) = Rs 90,000
  assert.equal(findKpi('outstanding_revenue')?.value, 9_000_000);
  // Overdue = i-3..6 = Rs 60,000
  assert.equal(findKpi('overdue_revenue')?.value, 6_000_000);

  // Active total schedules = 1,00,000 + 60,000 + 40,000 = Rs 2,00,000
  // Lifetime net paid = 50k + 20k + 40k = 1,10,000 => 55.0%
  assert.equal(findKpi('collection_rate')?.value, 55);

  // FY comparison separates FY 2026-27 (70k net) vs FY 2025-26 (40k net)
  assert.equal(rev.fyComparison.currentFyLabel, 'FY 2026-27');
  assert.equal(rev.fyComparison.previousFyLabel, 'FY 2025-26');
  assert.equal(rev.fyComparison.currentFyTotals.netCollectedPaise, 7_000_000);
  assert.equal(rev.fyComparison.previousFyTotals.netCollectedPaise, 4_000_000);

  // Forecast sees i-2 Rs 30,000 due May 20 (+5d) in 30d window
  assert.equal(rev.forecast.available, true);
  assert.equal(rev.forecast.next30DaysScheduledPaise, 3_000_000);
});

test('Collections analytics assigns ageing buckets, upcoming dues, pending queues and client statuses without double counting', () => {
  const dataset = buildRichTestDataset();
  const dateRange = resolveAnalyticsDateRange({
    preset: 'THIS_FY',
    timezone: 'UTC',
    fiscalYearStartMonth: 4,
    referenceDate: new Date('2026-05-15T10:00:00.000Z'),
  });

  const col = computeCollectionsAnalytics({
    dataset,
    dateRange,
    todayIso: '2026-05-15',
    currency: 'INR',
    hasFinancePortalAccess: false,
    canExportReports: true,
  });

  const findKpi = (id: string) => col.kpis.find((k) => k.id === id);

  assert.equal(findKpi('total_outstanding')?.value, 9_000_000);
  assert.equal(findKpi('overdue_amount')?.value, 6_000_000);
  assert.equal(findKpi('due_within_7_days')?.value, 3_000_000);
  assert.equal(findKpi('due_within_30_days')?.value, 3_000_000);
  assert.equal(findKpi('collected_this_month')?.value, 7_000_000);
  assert.equal(findKpi('pending_verification')?.value, 1_500_000);
  assert.equal(findKpi('refund_pending')?.value, 500_000);
  // Collection efficiency = 110k / (110k + 60k) = 64.7%
  assert.equal(findKpi('collection_efficiency')?.value, 64.7);

  // Exact ageing bucket verification
  const bucketMap = new Map(col.ageingBuckets.map((b) => [b.bucket, b]));
  assert.equal(bucketMap.get('NOT_YET_DUE')?.amountPaise, 3_000_000);
  assert.equal(bucketMap.get('DAYS_1_30')?.amountPaise, 1_500_000);
  assert.equal(bucketMap.get('DAYS_31_60')?.amountPaise, 1_500_000);
  assert.equal(bucketMap.get('DAYS_61_90')?.amountPaise, 1_500_000);
  assert.equal(bucketMap.get('DAYS_90_PLUS')?.amountPaise, 1_500_000);

  // Drill-down URLs must be null when hasFinancePortalAccess === false!
  assert.ok(col.byClient.every((c) => c.drilldownHref === null));
  assert.ok(col.overdueInstallments.every((i) => i.drilldownHref === null));
});

test('Calendar & FY helpers resolve exact days and Indian FY labels cleanly', () => {
  assert.equal(diffCalendarDays('2026-05-15', '2026-05-01'), 14);
  assert.equal(getFiscalYearInfo('2026-03-31').fyLabel, 'FY 2025-26');
  assert.equal(getFiscalYearInfo('2026-04-01').fyLabel, 'FY 2026-27');
});

test('CSV export prevents formula injection and enforces RBAC permission gates', async () => {
  const dataset = buildRichTestDataset();
  const dateRange = resolveAnalyticsDateRange({
    preset: 'THIS_FY',
    timezone: 'UTC',
    fiscalYearStartMonth: 4,
    referenceDate: new Date('2026-05-15T10:00:00.000Z'),
  });

  const col = computeCollectionsAnalytics({
    dataset,
    dateRange,
    todayIso: '2026-05-15',
    currency: 'INR',
    hasFinancePortalAccess: false,
    canExportReports: true,
  });

  const csvOut = buildRevenueCollectionsCsvFromComputed({
    dataset: 'CLIENT_COLLECTIONS',
    revenue: null,
    collections: col,
  });

  // `=Beta+Traders` must be escaped with leading apostrophe `'=Beta+Traders`
  assert.ok(csvOut.csvContent.includes(`"'=Beta+Traders"`));

  // Attempting export without `analytics.reports.export` MUST throw 403
  const noExportUser = makeAuthUser({
    permissions: ['analytics.portal.view', 'analytics.revenue.view'],
  });
  const authDecision = resolveAnalyticsPortalAuthorizationForUser(
    noExportUser,
    noExportUser.workspaceId
  );
  assert.equal(authDecision.authorized, true);
  if (!authDecision.authorized) return;

  await assert.rejects(
    () =>
      generateRevenueCollectionsCsvExport({
        user: noExportUser,
        context: {
          userId: noExportUser.id,
          userName: noExportUser.name,
          userEmail: noExportUser.email,
          userInitials: noExportUser.initials,
          avatarColor: noExportUser.avatarColor,
          workspaceId: noExportUser.workspaceId,
          workspaceName: 'Test WS',
          systemRole: noExportUser.roleName,
          roleTitle: noExportUser.roleTitle,
          isMainAdmin: false,
          grantedPermissions: authDecision.grantedPermissions,
          confidentialBoundaries: {
            canReadSalaryDocuments: false,
            canReadOffboardingReasons: false,
            canReadVaultSecrets: false,
            canExportReports: false,
          },
        },
        dataset: 'REVENUE_SUMMARY',
        dateRange,
        granularity: 'MONTHLY',
      }),
    /Missing analytics\.reports\.export/
  );
});

test('Phase 3 revenue-collections server actions export only async functions or types', () => {
  const filePath = path.resolve(
    process.cwd(),
    'features/business-analytics/actions/revenue-collections.actions.ts'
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
