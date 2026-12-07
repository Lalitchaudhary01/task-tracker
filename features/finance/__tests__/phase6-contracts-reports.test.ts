import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { AuthError, type AuthUser } from '@/lib/rbac';
import { buildSafeCsv } from '@/lib/utils';
import { FINANCE_ROUTES } from '../constants/navigation';
import {
  resolveFinanceAuthorizationForUser,
  type FinanceAuthorizationDecision,
} from '../lib/authorization';
import {
  contractWorkflowActionSchema,
  createContractSchema,
  resolveContractMismatchSchema,
  updateContractSchema,
} from '../schemas/contract.schema';
import { saveContractTemplateSchema } from '../schemas/contract-template.schema';
import {
  financeExportRequestSchema,
  financeReportsQuerySchema,
} from '../schemas/finance-report.schema';
import { assertContractWorkflowTransition } from '../services/contract-approval.service';
import {
  buildContractPdfBytes,
  substituteContractPlaceholders,
} from '../services/contract-document.service';
import { evaluateContractScheduleConsistency } from '../services/contract.service';
import { buildSafeExcelXmlSpreadsheet } from '../services/finance-export.service';
import {
  aggregateFinancialReportData,
  getPeriodBucket,
  resolveReportDateRange,
} from '../services/finance-report.service';
import { getDriveStorageStatus } from '@/features/drive-management/lib/storage';
import type { FinanceCapability } from '../types';

const ROOT = process.cwd();

function makeUser(overrides: Partial<AuthUser> = {}): AuthUser {
  return {
    id: 'user-fin-admin',
    workspaceId: 'default',
    name: 'Finance Operator',
    email: 'fin@arthovista.com',
    loginRole: 'Finance',
    roleTitle: 'Finance Manager',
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
    initials: 'FO',
    location: 'India',
    joinedDate: '2026-01-01',
    bio: '',
    permissions: ['projects.view', 'tasks.view'],
    memberProjectIds: new Set<string>(),
    ownedProjectIds: new Set<string>(),
    assignedTaskProjectIds: new Set<string>(),
    directLeadReportIds: new Set<string>(),
    directManagerReportIds: new Set<string>(),
    ...overrides,
  };
}

function finAuthHas(
  auth: FinanceAuthorizationDecision,
  cap: FinanceCapability
): boolean {
  return auth.authorized && auth.capabilities.includes(cap);
}

describe('Finance Panel Phase 6: Contract Management, Financial Reports, Exports & Final Security Audit', () => {
  it('verifies all 12 coherent Finance routes, Phase 6 pages, API routes, and actions', () => {
    for (const relPath of [
      'app/finance/contracts/page.tsx',
      'app/finance/reports/page.tsx',
      'app/finance/reconciliation/page.tsx',
      'app/api/finance/contracts/[id]/document/route.ts',
      'features/finance/actions/contracts.actions.ts',
      'features/finance/actions/contract-approval.actions.ts',
      'features/finance/actions/contract-template.actions.ts',
      'features/finance/actions/finance-reports.actions.ts',
      'features/finance/actions/finance-export.actions.ts',
      'features/finance/services/contract.service.ts',
      'features/finance/services/contract-document.service.ts',
      'features/finance/services/contract-approval.service.ts',
      'features/finance/services/finance-report.service.ts',
      'features/finance/services/finance-export.service.ts',
    ]) {
      assert.equal(
        fs.existsSync(path.join(ROOT, relPath)),
        true,
        `Missing Phase 6 file: ${relPath}`
      );
    }

    const active = FINANCE_ROUTES.filter((r) => r.status === 'ACTIVE');
    assert.deepEqual(
      active.map((r) => r.label),
      [
        'Overview',
        'Payment Schedules',
        'Installments',
        'Payment Links',
        'Transactions',
        'Refunds',
        'Reconciliation',
        'Milestones',
        'Collections',
        'Contracts',
        'Reports',
        'Settings',
      ]
    );
    for (const route of active) {
      assert.ok(route.requiredCapability, `Route ${route.key} must specify requiredCapability`);
    }
  });

  it('enforces all 13 granular Phase 6 contract & report RBAC permissions and strict read-only viewer isolation', () => {
    const finAdmin = resolveFinanceAuthorizationForUser(
      makeUser({ id: 'fa-1' }),
      { financeRole: 'FINANCE_ADMIN', isActive: true }
    );
    assert.equal(finAuthHas(finAdmin, 'finance.contracts.approve'), true);
    assert.equal(finAuthHas(finAdmin, 'finance.contracts.terminate'), true);
    assert.equal(finAuthHas(finAdmin, 'finance.reports.export'), true);
    assert.equal(finAuthHas(finAdmin, 'finance.reports.viewSensitive'), true);

    const finExec = resolveFinanceAuthorizationForUser(
      makeUser({ id: 'fe-1' }),
      { financeRole: 'FINANCE_EXECUTIVE', isActive: true }
    );
    assert.equal(finAuthHas(finExec, 'finance.contracts.create'), true);
    assert.equal(finAuthHas(finExec, 'finance.contracts.submit'), true);
    assert.equal(finAuthHas(finExec, 'finance.contracts.approve'), false);
    assert.equal(finAuthHas(finExec, 'finance.contracts.terminate'), false);
    assert.equal(finAuthHas(finExec, 'finance.reports.view'), true);
    assert.equal(finAuthHas(finExec, 'finance.reports.export'), true);
    assert.equal(finAuthHas(finExec, 'finance.reports.viewSensitive'), false);

    const finViewer = resolveFinanceAuthorizationForUser(
      makeUser({ id: 'fv-1' }),
      { financeRole: 'FINANCE_VIEWER', isActive: true }
    );
    assert.equal(finAuthHas(finViewer, 'finance.contracts.view'), true);
    assert.equal(finAuthHas(finViewer, 'finance.contracts.download'), true);
    assert.equal(finAuthHas(finViewer, 'finance.contracts.create'), false);
    assert.equal(finAuthHas(finViewer, 'finance.contracts.approve'), false);
    assert.equal(finAuthHas(finViewer, 'finance.reports.view'), true);
    assert.equal(finAuthHas(finViewer, 'finance.reports.export'), false);
    assert.equal(finAuthHas(finViewer, 'finance.reports.viewSensitive'), false);

    const normalUser = resolveFinanceAuthorizationForUser(
      makeUser({ id: 'emp-1' }),
      null
    );
    assert.equal(normalUser.authorized, false);
  });

  it('validates contract, template, workflow, and reporting Zod schemas strictly', () => {
    const validContract = createContractSchema.safeParse({
      title: 'Retainer Master Agreement',
      contractType: 'RETAINER',
      clientId: 'client-1',
      contractValue: '150000.00',
      currency: 'INR',
      effectiveDate: '2026-12-01',
      expiryDate: '2027-11-30',
    });
    assert.equal(validContract.success, true);

    const invalidDateRange = createContractSchema.safeParse({
      title: 'Bad Dates Contract',
      contractType: 'SOW',
      clientId: 'client-1',
      contractValue: '50000.00',
      effectiveDate: '2026-12-20',
      expiryDate: '2026-12-05',
    });
    assert.equal(invalidDateRange.success, false);

    const validUpdate = updateContractSchema.safeParse({
      contractId: 'con-1',
      title: 'Updated Agreement',
      contractType: 'MSA',
      contractValue: '200000.00',
    });
    assert.equal(validUpdate.success, true);

    const rejectMissingReason = contractWorkflowActionSchema.safeParse({
      contractId: 'con-1',
      action: 'REJECT',
      reason: 'no',
    });
    assert.equal(rejectMissingReason.success, false);

    const terminateMissingReason = contractWorkflowActionSchema.safeParse({
      contractId: 'con-1',
      action: 'TERMINATE',
      reason: '',
    });
    assert.equal(terminateMissingReason.success, false);

    const validResolve = resolveContractMismatchSchema.safeParse({
      contractId: 'con-1',
      resolutionNotes: 'Discount tranche scheduled separately in Q1 addendum',
    });
    assert.equal(validResolve.success, true);

    const validTpl = saveContractTemplateSchema.safeParse({
      name: 'Standard SOW',
      contractType: 'SOW',
      bodyTemplate: 'Agreement between {{companyName}} and {{clientName}} for {{contractValue}}.',
    });
    assert.equal(validTpl.success, true);

    const invalidCustomReport = financeReportsQuerySchema.safeParse({
      preset: 'CUSTOM',
      fromDate: '2026-12-15',
      toDate: '2026-12-01',
    });
    assert.equal(invalidCustomReport.success, false);

    const validExport = financeExportRequestSchema.safeParse({
      format: 'CSV',
      dataset: 'CLIENT_STATEMENT',
      preset: 'THIS_MONTH',
    });
    assert.equal(validExport.success, true);
  });

  it('enforces approval separation of duties and valid contract lifecycle transitions', () => {
    const adminCaps = {
      canSubmit: true,
      canApprove: true,
      canReject: true,
      canActivate: true,
      canTerminate: true,
      canArchive: true,
    };

    const submitted = assertContractWorkflowTransition({
      action: 'SUBMIT',
      currentStatus: 'DRAFT',
      createdById: 'creator-1',
      actorUserId: 'creator-1',
      reason: '',
      capabilities: adminCaps,
    });
    assert.equal(submitted.nextStatus, 'PENDING_REVIEW');

    // Creator CANNOT approve or reject their own submitted contract
    assert.throws(
      () =>
        assertContractWorkflowTransition({
          action: 'APPROVE',
          currentStatus: 'PENDING_REVIEW',
          createdById: 'creator-1',
          actorUserId: 'creator-1',
          reason: '',
          capabilities: adminCaps,
        }),
      (err) => err instanceof AuthError && err.status === 403
    );

    assert.throws(
      () =>
        assertContractWorkflowTransition({
          action: 'REJECT',
          currentStatus: 'PENDING_REVIEW',
          createdById: 'creator-1',
          actorUserId: 'creator-1',
          reason: 'Commercial terms missing milestones',
          capabilities: adminCaps,
        }),
      (err) => err instanceof AuthError && err.status === 403
    );

    // Different authorized Finance Admin can approve, then activate, then terminate
    const approved = assertContractWorkflowTransition({
      action: 'APPROVE',
      currentStatus: 'PENDING_REVIEW',
      createdById: 'creator-1',
      actorUserId: 'reviewer-2',
      reason: 'Verified against signed PO',
      capabilities: adminCaps,
    });
    assert.equal(approved.nextStatus, 'APPROVED');

    const activated = assertContractWorkflowTransition({
      action: 'ACTIVATE',
      currentStatus: 'APPROVED',
      createdById: 'creator-1',
      actorUserId: 'reviewer-2',
      reason: '',
      capabilities: adminCaps,
    });
    assert.equal(activated.nextStatus, 'ACTIVE');

    const terminated = assertContractWorkflowTransition({
      action: 'TERMINATE',
      currentStatus: 'ACTIVE',
      createdById: 'creator-1',
      actorUserId: 'reviewer-2',
      reason: 'Mutual project wind-down effective end of month',
      capabilities: adminCaps,
    });
    assert.equal(terminated.nextStatus, 'TERMINATED');
  });

  it('detects contract vs payment schedule discrepancies and generates valid draft/approved PDF buffers respecting Drive storage isolation', () => {
    const valueMismatch = evaluateContractScheduleConsistency({
      contractValuePaise: 15000000,
      contractCurrency: 'INR',
      scheduleTotalPaise: 10000000,
      scheduleCurrency: 'INR',
      contractCurrencyFormat: 'en-IN',
    });
    assert.equal(valueMismatch.hasScheduleMismatch, true);
    assert.ok(valueMismatch.mismatchDetail?.includes('exceeds scheduled'));

    const currencyMismatch = evaluateContractScheduleConsistency({
      contractValuePaise: 10000000,
      contractCurrency: 'USD',
      scheduleTotalPaise: 10000000,
      scheduleCurrency: 'INR',
      contractCurrencyFormat: 'en-IN',
    });
    assert.equal(currencyMismatch.hasScheduleMismatch, true);
    assert.ok(currencyMismatch.mismatchDetail?.includes('Currency mismatch'));

    const cleanMatch = evaluateContractScheduleConsistency({
      contractValuePaise: 10000000,
      contractCurrency: 'INR',
      scheduleTotalPaise: 10000000,
      scheduleCurrency: 'INR',
      contractCurrencyFormat: 'en-IN',
    });
    assert.equal(cleanMatch.hasScheduleMismatch, false);

    // Placeholder rendering + PDF generation
    const terms = substituteContractPlaceholders(
      'Provider: {{companyName}}, Client: {{clientName}}, Value: {{contractValue}}, Schedule: {{scheduleReference}}',
      {
        clientName: 'Zenith Labs',
        companyName: 'ArthoVista',
        projectName: 'Core CRM',
        contractReference: 'CON-2026-0001',
        contractValue: '₹1,00,000.00',
        effectiveDate: '2026-12-01',
        expiryDate: '2027-11-30',
        scheduleReference: 'SCH-2026-0001',
        paymentTerms: 'Net 15 Days',
      }
    );
    assert.ok(terms.includes('Zenith Labs'));

    const draftPdf = buildContractPdfBytes({
      contractReference: 'CON-2026-0001',
      title: 'Master Services Agreement',
      status: 'DRAFT',
      clientName: 'Zenith Labs',
      companyName: 'ArthoVista',
      projectName: 'Core CRM',
      contractValuePaise: 10000000,
      currency: 'INR',
      effectiveDate: '2026-12-01',
      expiryDate: '2027-11-30',
      versionNumber: 1,
      termsText: terms,
    });
    const pdfAscii = draftPdf.toString('ascii');
    assert.equal(pdfAscii.startsWith('%PDF-1.4'), true);
    assert.equal(pdfAscii.trimEnd().endsWith('%%EOF'), true);
    assert.equal(pdfAscii.includes('DRAFT / NON-EXECUTED DOCUMENT'), true);

    // Storage config safety reuse from Drive Management
    assert.equal(getDriveStorageStatus({}).configured, false);
    const tmpVault = fs.mkdtempSync(path.join(os.tmpdir(), 'av-finance-vault-'));
    try {
      const vaultStatus = getDriveStorageStatus({ DRIVE_PRIVATE_STORAGE_DIR: tmpVault });
      assert.equal(vaultStatus.configured, true);
      assert.equal(vaultStatus.provider, 'LOCAL_PRIVATE');
    } finally {
      fs.rmSync(tmpVault, { recursive: true, force: true });
    }
  });

  it('aggregates authoritative revenue, unverified exclusions, refund-adjusted net receipts, date windows, and periodic buckets accurately', () => {
    const thisMonth = resolveReportDateRange('THIS_MONTH', '2026-12-15');
    assert.deepEqual(thisMonth, { fromDate: '2026-12-01', toDate: '2026-12-15' });

    const prevMonth = resolveReportDateRange('PREVIOUS_MONTH', '2026-03-10');
    assert.deepEqual(prevMonth, { fromDate: '2026-02-01', toDate: '2026-02-28' });

    assert.equal(getPeriodBucket('2026-12-04', 'MONTHLY').bucketKey, '2026-12');
    assert.equal(getPeriodBucket('2026-12-04', 'QUARTERLY').bucketKey, '2026-Q4');
    assert.equal(getPeriodBucket('2026-12-04', 'YEARLY').bucketKey, '2026');

    const report = aggregateFinancialReportData({
      currency: 'INR',
      locale: 'en-IN',
      timezone: 'Asia/Kolkata',
      todayIso: '2026-12-15',
      fromDate: '2026-12-01',
      toDate: '2026-12-31',
      granularity: 'MONTHLY',
      contracts: [
        {
          id: 'con-1',
          clientId: 'cli-1',
          projectId: 'proj-1',
          contractValuePaise: 12000000, // ₹1,20,000
          status: 'ACTIVE',
        },
        {
          id: 'con-term',
          clientId: 'cli-1',
          projectId: 'proj-1',
          contractValuePaise: 5000000, // terminated -> excluded
          status: 'TERMINATED',
        },
      ],
      schedules: [
        {
          id: 'sch-1',
          scheduleReference: 'SCH-0001',
          clientId: 'cli-1',
          clientName: 'Acme Pvt Ltd',
          clientCode: 'ACME',
          projectId: 'proj-1',
          projectCode: 'PRJ-1',
          projectName: 'ERP Launch',
          projectStatus: 'Active',
          status: 'PARTIALLY_PAID',
          totalAmountPaise: 10000000, // ₹1,00,000
          installments: [
            {
              id: 'inst-1',
              installmentReference: 'INS-0001',
              dueDate: '2026-12-05', // overdue if unpaid, here partially paid after refund
              scheduledPaise: 6000000,
              manualPayments: [
                {
                  id: 'mp-1',
                  reference: 'PAY-1',
                  method: 'UPI',
                  paymentDate: '2026-12-02',
                  amountPaise: 2000000, // ₹20,000 VERIFIED
                  verificationStatus: 'VERIFIED',
                },
                {
                  id: 'mp-pending',
                  reference: 'PAY-2',
                  method: 'BANK_TRANSFER',
                  paymentDate: '2026-12-06',
                  amountPaise: 1500000, // PENDING_VERIFICATION -> must NOT count in received!
                  verificationStatus: 'PENDING_VERIFICATION',
                },
              ],
              gatewayTransactions: [
                {
                  id: 'gtx-1',
                  reference: 'GTX-1',
                  method: 'card',
                  occurredIsoDate: '2026-12-03',
                  amountPaise: 4000000, // ₹40,000 CAPTURED
                  gatewayStatus: 'CAPTURED',
                },
                {
                  id: 'gtx-fail',
                  reference: 'GTX-FAIL',
                  method: 'card',
                  occurredIsoDate: '2026-12-03',
                  amountPaise: 4000000, // FAILED -> must NOT count!
                  gatewayStatus: 'FAILED',
                },
              ],
              refunds: [
                {
                  id: 'ref-1',
                  reference: 'REF-1',
                  processedIsoDate: '2026-12-04',
                  amountPaise: 1000000, // ₹10,000 PROCESSED refund
                  status: 'PROCESSED',
                },
              ],
            },
            {
              id: 'inst-2',
              installmentReference: 'INS-0002',
              dueDate: '2026-12-28',
              scheduledPaise: 4000000,
              manualPayments: [],
              gatewayTransactions: [],
              refunds: [],
            },
          ],
        },
      ],
      milestones: [
        {
          id: 'ms-1',
          projectId: 'proj-1',
          projectCode: 'PRJ-1',
          projectName: 'ERP Launch',
          projectStatus: 'Active',
          status: 'PAYMENT_CLEARED',
          releaseState: 'RELEASED',
        },
      ],
      reconciliationOpenCount: 1,
      reconciliationResolvedCount: 2,
      remindersSentCount: 4,
      remindersDeliveredCount: 3,
      remindersFailedCount: 1,
    });

    assert.equal(report.kpis.totalContractValuePaise, 12000000);
    assert.equal(report.kpis.totalScheduledValuePaise, 10000000);
    assert.equal(report.kpis.manualVerifiedPaise, 2000000);
    assert.equal(report.kpis.gatewayCapturedPaise, 4000000);
    assert.equal(report.kpis.grossCollectedPaise, 6000000);
    assert.equal(report.kpis.refundsProcessedPaise, 1000000);
    assert.equal(report.kpis.netReceivedPaise, 5000000); // 20k + 40k - 10k
    assert.equal(report.kpis.pendingVerificationPaise, 1500000);
    // Remaining across inst-1 (60k - 50k = 10k overdue) + inst-2 (40k upcoming) = 50k
    assert.equal(report.kpis.outstandingPaise, 5000000);
    assert.equal(report.kpis.overduePaise, 1000000);

    assert.equal(report.clientReports.length, 1);
    assert.equal(report.clientReports[0]?.netReceivedPaise, 5000000);
    assert.equal(report.projectReports.length, 1);
    assert.equal(report.projectReports[0]?.milestonesReleased, 1);
  });

  it('prevents CSV and Excel XML formula injection and verifies zero UI Prisma leaks', () => {
    const csv = buildSafeCsv(
      ['Client', 'Notes'],
      [['=cmd|"/C calc"!A0', '+SUM(1,2)']]
    );
    assert.ok(csv.includes('"\'=cmd|""/C calc""!A0"'));
    assert.ok(csv.includes('"\'+SUM(1,2)"'));

    const xls = buildSafeExcelXmlSpreadsheet(
      'FinanceSummary',
      ['Client', 'Notes'],
      [['@HYPERLINK("http://evil")', '  -1+1']]
    );
    assert.ok(xls.includes('>\'@HYPERLINK'));
    assert.ok(xls.includes('>\'  -1+1<'));

    // Final module security audit: ensure no client component touches Prisma directly
    const compDir = path.join(ROOT, 'features/finance/components');
    const stack = [compDir];
    while (stack.length > 0) {
      const dir = stack.pop()!;
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          stack.push(full);
        } else if (entry.name.endsWith('.tsx') || entry.name.endsWith('.ts')) {
          const content = fs.readFileSync(full, 'utf8');
          assert.equal(
            content.includes('@/lib/prisma'),
            false,
            `Client component must never import prisma: ${full}`
          );
        }
      }
    }
  });
});
