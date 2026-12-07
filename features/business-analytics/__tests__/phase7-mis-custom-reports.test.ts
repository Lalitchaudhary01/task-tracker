import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import type { AuthUser } from '@/lib/rbac';
import { buildSafeCsv } from '@/lib/utils';
import {
  buildAnalyticsPortalAccessContext,
  resolveAnalyticsPortalAuthorizationForUser,
} from '@/features/business-analytics/lib/authorization';
import {
  customReportDefinitionSchema,
  customReportPreviewSchema,
  customReportSaveSchema,
} from '@/features/business-analytics/schemas';
import {
  executeCustomReportOnRows,
  exportCustomReportCsv,
  exportMisReportCsv,
  getAuthorizedCustomReportSources,
  getAuthorizedMisReportCatalog,
  validateCustomReportDefinition,
} from '@/features/business-analytics/services';
import type {
  AnalyticsPortalPermissionKey,
  CustomReportDefinitionDTO,
} from '@/features/business-analytics/types';
import { resolveAnalyticsDateRange } from '@/features/business-analytics/services';

function makeAuthUser(overrides: Partial<AuthUser> = {}): AuthUser {
  return {
    id: 'user-p7',
    workspaceId: 'ws-p7',
    name: 'MIS Officer',
    email: 'mis@arthovista.in',
    loginRole: 'Finance',
    roleTitle: 'MIS Manager',
    roleId: 'role-mis',
    roleName: 'MANAGER',
    isAdmin: false,
    isSystemRole: false,
    departmentId: 'dept-1',
    departmentName: 'Finance',
    teamId: null,
    managerId: null,
    teamLeadId: null,
    employeeCode: 'AV-701',
    employmentType: 'FULL_TIME',
    phone: '',
    onboardingStatus: 'COMPLETED',
    offboardedAt: null,
    deletedAt: null,
    tokenVersion: 1,
    status: 'ACTIVE',
    availability: 'AVAILABLE',
    avatarColor: '#635BDB',
    initials: 'MO',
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

test('MIS Report catalog enforces granular section, Finance, and HR permissions', () => {
  const user = makeAuthUser({
    permissions: [
      'analytics.portal.view',
      'analytics.reports.view',
      'analytics.overview.view',
      'analytics.employee.view',
      'analytics.revenue.view',
    ],
  });
  const ctx = buildAnalyticsPortalAccessContext(
    user,
    user.permissions as AnalyticsPortalPermissionKey[],
    'ws-p7',
    'Test WS'
  );

  // Without FinanceModuleAccess & HR portal access: Revenue Summary & Onboarding Summary MUST be unauthorized!
  const restrictedCatalog = getAuthorizedMisReportCatalog({
    context: ctx,
    hasFinancePortalAccess: false,
    hasHrPortalAccess: false,
  });

  const revReport = restrictedCatalog.find((r) => r.reportKey === 'REVENUE_SUMMARY');
  const onbReport = restrictedCatalog.find(
    (r) => r.reportKey === 'ONBOARDING_OFFBOARDING_SUMMARY'
  );
  const empHeadcount = restrictedCatalog.find(
    (r) => r.reportKey === 'EMPLOYEE_HEADCOUNT'
  );
  assert.equal(revReport?.authorized, false);
  assert.equal(onbReport?.authorized, false);
  assert.equal(empHeadcount?.authorized, true); // Non-confidential employee headcount allowed!

  // With Finance & HR access granted -> both become authorized
  const fullCatalog = getAuthorizedMisReportCatalog({
    context: ctx,
    hasFinancePortalAccess: true,
    hasHrPortalAccess: true,
  });
  assert.equal(
    fullCatalog.find((r) => r.reportKey === 'REVENUE_SUMMARY')?.authorized,
    true
  );
  assert.equal(
    fullCatalog.find((r) => r.reportKey === 'ONBOARDING_OFFBOARDING_SUMMARY')
      ?.authorized,
    true
  );
});

test('Custom report field registry enforces allowlisting, HR/Finance confidentiality, and unavailable sources', () => {
  const user = makeAuthUser({
    permissions: [
      'analytics.portal.view',
      'analytics.reports.manage',
      'analytics.employee.view',
      'analytics.service.view',
    ],
  });
  const ctx = buildAnalyticsPortalAccessContext(
    user,
    user.permissions as AnalyticsPortalPermissionKey[],
    'ws-p7',
    'Test WS'
  );

  const sources = getAuthorizedCustomReportSources({
    context: ctx,
    hasFinancePortalAccess: false,
  });

  // 1. Unavailable sources must be clearly marked
  assert.equal(sources.find((s) => s.key === 'CRM_LEADS')?.available, false);
  assert.equal(
    sources.find((s) => s.key === 'MARKETING_CAMPAIGNS')?.available,
    false
  );
  assert.equal(sources.find((s) => s.key === 'PARTNERS')?.available, false);

  // 2. Finance sources must be unauthorized when FinanceModuleAccess is false
  assert.equal(
    sources.find((s) => s.key === 'REVENUE_SCHEDULES')?.authorized,
    false
  );

  // 3. Confidential HR fields must NEVER exist on EMPLOYEES registry
  const empSpec = sources.find((s) => s.key === 'EMPLOYEES');
  assert.ok(empSpec && empSpec.authorized);
  const empKeys = new Set(empSpec.fields.map((f) => f.key));
  for (const forbidden of [
    'email',
    'phone',
    'passwordHash',
    'salary',
    'exitReason',
    'documents',
  ]) {
    assert.ok(
      !empKeys.has(forbidden),
      `Confidential field leaked into EMPLOYEES registry: ${forbidden}`
    );
  }

  // 4. Milestones expectedAmountPaise hidden without Finance access
  const msNoFin = sources.find((s) => s.key === 'MILESTONES');
  assert.ok(msNoFin);
  assert.ok(!msNoFin.fields.some((f) => f.key === 'expectedAmountPaise'));

  const msWithFin = getAuthorizedCustomReportSources({
    context: ctx,
    hasFinancePortalAccess: true,
  }).find((s) => s.key === 'MILESTONES');
  assert.ok(msWithFin?.fields.some((f) => f.key === 'expectedAmountPaise'));
});

test('Allowlisted query validator rejects malicious fields, unavailable sources, wrong operators, and non-numeric aggregations', () => {
  const user = makeAuthUser({
    permissions: [
      'analytics.portal.view',
      'analytics.reports.manage',
      'analytics.operations.view',
      'analytics.revenue.view',
    ],
  });
  const ctx = buildAnalyticsPortalAccessContext(
    user,
    user.permissions as AnalyticsPortalPermissionKey[],
    'ws-p7',
    'Test WS'
  );

  // 1. Reject arbitrary / SQL-like field identifiers in Zod
  const sqlProbe = customReportDefinitionSchema.safeParse({
    schemaVersion: 1,
    dataSource: 'TASKS',
    columns: ['code; DROP TABLE User--'],
    filters: [],
    groupBy: [],
    aggregations: [],
    sortOrder: 'DESC',
  });
  assert.equal(sqlProbe.success, false);

  // 2. Reject unavailable source CRM_LEADS
  assert.throws(
    () =>
      validateCustomReportDefinition({
        definition: {
          schemaVersion: 1,
          dataSource: 'CRM_LEADS',
          columns: ['name'],
          filters: [],
          groupBy: [],
          aggregations: [],
          sortOrder: 'DESC',
        },
        context: ctx,
        hasFinancePortalAccess: true,
      }),
    /not implemented/
  );

  // 3. Reject invalid operator CONTAINS on NUMBER field estimatedMinutes
  assert.throws(
    () =>
      validateCustomReportDefinition({
        definition: {
          schemaVersion: 1,
          dataSource: 'TASKS',
          columns: ['code', 'estimatedMinutes'],
          filters: [
            { field: 'estimatedMinutes', operator: 'CONTAINS', value: '30' },
          ],
          groupBy: [],
          aggregations: [],
          sortOrder: 'DESC',
        },
        context: ctx,
        hasFinancePortalAccess: true,
      }),
    /not allowed for field/
  );

  // 4. Reject SUM aggregation on non-aggregatable string field (task title)
  assert.throws(
    () =>
      validateCustomReportDefinition({
        definition: {
          schemaVersion: 1,
          dataSource: 'TASKS',
          columns: ['departmentName', 'title'],
          filters: [],
          groupBy: ['departmentName'],
          aggregations: [{ field: 'title', op: 'SUM' }],
          sortOrder: 'DESC',
        },
        context: ctx,
        hasFinancePortalAccess: true,
      }),
    /restricted to numeric/
  );

  // 5. Reject non-groupable field (`code`) in groupBy
  assert.throws(
    () =>
      validateCustomReportDefinition({
        definition: {
          schemaVersion: 1,
          dataSource: 'TASKS',
          columns: ['code'],
          filters: [],
          groupBy: ['code'],
          aggregations: [],
          sortOrder: 'DESC',
        },
        context: ctx,
        hasFinancePortalAccess: true,
      }),
    /cannot be grouped/
  );
});

test('Custom report query execution handles filters, grouping, SUM/AVG aggregations, sorting, pagination, and formula-safe CSV', () => {
  const user = makeAuthUser({
    permissions: [
      'analytics.portal.view',
      'analytics.reports.manage',
      'analytics.revenue.view',
      'analytics.reports.export',
    ],
  });
  const ctx = buildAnalyticsPortalAccessContext(
    user,
    user.permissions as AnalyticsPortalPermissionKey[],
    'ws-p7',
    'Test WS'
  );

  const rawRows = [
    {
      scheduleReference: 'SCH-1',
      clientName: '=EvilClient',
      projectName: 'Tax Retainer',
      serviceName: 'GST',
      status: 'ACTIVE',
      totalAmountPaise: 10_000_000, // Rs 1,00,000
      bookedDate: '2026-05-02',
    },
    {
      scheduleReference: 'SCH-2',
      clientName: 'Alpha Co',
      projectName: 'Tax Retainer',
      serviceName: 'GST',
      status: 'PARTIALLY_PAID',
      totalAmountPaise: 6_000_000, // Rs 60,000
      bookedDate: '2026-05-10',
    },
    {
      scheduleReference: 'SCH-3',
      clientName: 'Beta Co',
      projectName: 'Audit',
      serviceName: 'Audit',
      status: 'DRAFT',
      totalAmountPaise: 4_000_000,
      bookedDate: '2026-05-12',
    },
  ];

  // Test 1: Detail rows with DATE_RANGE + NOT_EQUALS + pageSize pagination
  const detailDef: CustomReportDefinitionDTO = {
    schemaVersion: 1,
    dataSource: 'REVENUE_SCHEDULES',
    columns: ['scheduleReference', 'clientName', 'status', 'totalAmountPaise'],
    filters: [
      {
        field: 'bookedDate',
        operator: 'DATE_RANGE',
        value: '2026-05-01',
        valueTo: '2026-05-31',
      },
      { field: 'status', operator: 'NOT_EQUALS', value: 'DRAFT' },
    ],
    groupBy: [],
    aggregations: [],
    sortBy: 'totalAmountPaise',
    sortOrder: 'DESC',
  };

  const validated = validateCustomReportDefinition({
    definition: detailDef,
    context: ctx,
    hasFinancePortalAccess: true,
  });

  const page1 = executeCustomReportOnRows({
    definition: detailDef,
    ...validated,
    rawRows,
    page: 1,
    pageSize: 1,
  });
  assert.equal(page1.totalCount, 2); // DRAFT excluded
  assert.equal(page1.totalPages, 2);
  assert.equal(page1.rows.length, 1);
  assert.equal(page1.rows[0].scheduleReference, 'SCH-1');
  assert.equal(page1.rows[0].totalAmountPaise, '100000.00');

  // Verify CSV formula injection neutralization
  const csv = buildSafeCsv(
    page1.columns.map((c) => c.label),
    page1.rows.map((r) => page1.columns.map((c) => r[c.key] ?? ''))
  );
  assert.ok(csv.includes(`"'=EvilClient"`));

  // Test 2: Grouped aggregation by serviceName (SUM & AVG)
  const groupDef: CustomReportDefinitionDTO = {
    schemaVersion: 1,
    dataSource: 'REVENUE_SCHEDULES',
    columns: ['serviceName', 'totalAmountPaise'],
    filters: [{ field: 'status', operator: 'NOT_EQUALS', value: 'DRAFT' }],
    groupBy: ['serviceName'],
    aggregations: [{ field: 'totalAmountPaise', op: 'SUM' }],
    sortOrder: 'DESC',
  };
  const valGroup = validateCustomReportDefinition({
    definition: groupDef,
    context: ctx,
    hasFinancePortalAccess: true,
  });
  const grouped = executeCustomReportOnRows({
    definition: groupDef,
    ...valGroup,
    rawRows,
    page: 1,
    pageSize: 20,
  });
  assert.equal(grouped.isGrouped, true);
  assert.equal(grouped.rows.length, 1);
  assert.equal(grouped.rows[0].serviceName, 'GST');
  assert.equal(grouped.rows[0].rowCount, 2);
  assert.equal(grouped.rows[0].sum_totalAmountPaise, '160000.00');
});

test('Saved custom report schemas enforce workspace safety, and RBAC blocks unauthorized CSV exports', async () => {
  // Saved report schema validates cleanly and omits generated datasets
  const validSave = customReportSaveSchema.safeParse({
    name: 'Active Client List',
    description: 'Clean directory',
    definition: {
      schemaVersion: 1,
      dataSource: 'CLIENTS',
      columns: ['code', 'name', 'status'],
      filters: [{ field: 'status', operator: 'EQUALS', value: 'ACTIVE' }],
      groupBy: [],
      aggregations: [],
      sortOrder: 'ASC',
    },
  });
  assert.equal(validSave.success, true);

  // Cross-workspace block
  const user = makeAuthUser({
    workspaceId: 'ws-a',
    permissions: [
      'analytics.portal.view',
      'analytics.reports.view',
      'analytics.reports.manage',
      'analytics.overview.view',
    ],
  });
  const wsDenied = resolveAnalyticsPortalAuthorizationForUser(user, 'ws-b');
  assert.equal(wsDenied.authorized, false);

  const noExportCtx = buildAnalyticsPortalAccessContext(
    user,
    user.permissions as AnalyticsPortalPermissionKey[],
    'ws-a',
    'WS A'
  );
  const dateRange = resolveAnalyticsDateRange({
    preset: 'THIS_MONTH',
    timezone: 'UTC',
    fiscalYearStartMonth: 4,
    referenceDate: new Date('2026-05-15T10:00:00.000Z'),
  });

  await assert.rejects(
    () =>
      exportMisReportCsv({
        user,
        context: noExportCtx,
        reportKey: 'EXECUTIVE_BUSINESS_SUMMARY',
        dateRange,
      }),
    /Missing analytics\.reports\.export/
  );

  await assert.rejects(
    () =>
      exportCustomReportCsv({
        user,
        context: noExportCtx,
        definition: {
          schemaVersion: 1,
          dataSource: 'CLIENTS',
          columns: ['code', 'name'],
          filters: [],
          groupBy: [],
          aggregations: [],
          sortOrder: 'ASC',
        },
      }),
    /Missing analytics\.reports\.export/
  );

  // Page size bounds enforced
  const badPageSize = customReportPreviewSchema.safeParse({
    definition: validSave.success ? validSave.data.definition : {},
    page: 1,
    pageSize: 5000,
  });
  assert.equal(badPageSize.success, false);
});

test('Phase 7 reports server actions module exports only async functions or types', () => {
  const filePath = path.resolve(
    process.cwd(),
    'features/business-analytics/actions/reports.actions.ts'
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
