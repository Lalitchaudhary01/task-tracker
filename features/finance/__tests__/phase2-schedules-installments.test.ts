import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import type { AuthUser } from '@/lib/rbac';
import { PAYMENT_SCHEDULE_TEMPLATES_META } from '../constants/navigation';
import { resolveFinanceAuthorizationForUser } from '../lib/authorization';
import {
  cancelPaymentScheduleSchema,
  createPaymentScheduleSchema,
  listSchedulesQuerySchema,
  updatePaymentScheduleSchema,
} from '../schemas/payment-schedule.schema';
import {
  listInstallmentsQuerySchema,
  updateInstallmentDetailsSchema,
} from '../schemas/installment.schema';
import {
  recordManualPaymentSchema,
  rejectManualPaymentSchema,
  verifyManualPaymentSchema,
} from '../schemas/manual-payment.schema';
import { buildOverviewSummaryCards } from '../services/finance-dashboard.service';
import { assertManualPaymentModerationAllowed } from '../services/manual-payment.service';
import {
  allocateAmountsFromPercentages,
  deriveInstallmentCalculation,
  deriveScheduleStatus,
  formatCurrencyPaise,
  paiseToDecimalString,
  parseDecimalToPaise,
  parsePercentToBps,
  validateAndComputeInstallmentPlan,
} from '../services/payment-calculation.service';

const ROOT = process.cwd();

function makeUser(overrides: Partial<AuthUser> = {}): AuthUser {
  return {
    id: 'user-fin-1',
    workspaceId: 'default',
    name: 'Finance Operator',
    email: 'fin@arthovista.com',
    loginRole: 'Finance',
    roleTitle: 'Finance Specialist',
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

describe('Finance Panel Phase 2: Schedules, Installments & Manual Payments', () => {
  it('verifies Phase 2 App Router pages and scope-boundary non-existence of deferred Phase 4+ routes', () => {
    const activePhase2Files = [
      'app/finance/schedules/page.tsx',
      'app/finance/installments/page.tsx',
      'features/finance/actions/schedules.actions.ts',
      'features/finance/actions/installments.actions.ts',
      'features/finance/actions/manual-payments.actions.ts',
    ];
    for (const relPath of activePhase2Files) {
      assert.equal(
        fs.existsSync(path.join(ROOT, relPath)),
        true,
        `Missing Phase 2 file: ${relPath}`
      );
    }

    // Strict deferred scope boundary: standalone Finance client directory remains consolidated in Drive Clients
    for (const futurePath of ['app/finance/clients/page.tsx']) {
      assert.equal(
        fs.existsSync(path.join(ROOT, futurePath)),
        false,
        `Out-of-scope future route should not exist yet: ${futurePath}`
      );
    }
  });

  it('allocates Full Payment (100%), Two Installments (50/50), Three Installments (40/30/30), and odd rounding remainder safely without float drift', () => {
    // Template A: Full payment (₹100,000.00)
    const fullPlan = validateAndComputeInstallmentPlan({
      totalDealPaise: parseDecimalToPaise('100000.00'),
      entryMode: 'PERCENTAGE',
      installments: [
        {
          sequenceNumber: 1,
          name: 'Full Upfront Payment',
          percentage: '100.00',
          dueDate: '2026-12-10',
        },
      ],
    });
    assert.equal(fullPlan.length, 1);
    assert.equal(fullPlan[0].amountPaise, 10000000);

    // Template B: 50 / 50
    const twoPlan = validateAndComputeInstallmentPlan({
      totalDealPaise: parseDecimalToPaise('50000.01'),
      entryMode: 'PERCENTAGE',
      installments: [
        {
          sequenceNumber: 1,
          name: 'First 50%',
          percentage: '50.00',
          dueDate: '2026-12-10',
        },
        {
          sequenceNumber: 2,
          name: 'Second 50%',
          percentage: '50.00',
          dueDate: '2026-12-25',
        },
      ],
    });
    // Exact remainder goes to final installment: 25000.00 + 25000.01 === 50000.01
    assert.equal(twoPlan[0].amountPaise, 2500000);
    assert.equal(twoPlan[1].amountPaise, 2500001);
    assert.equal(
      twoPlan.reduce((s, x) => s + x.amountPaise, 0),
      5000001
    );

    // Template C: 40 / 30 / 30
    const threePlan = validateAndComputeInstallmentPlan({
      totalDealPaise: parseDecimalToPaise('100000.00'),
      entryMode: 'PERCENTAGE',
      installments: [
        {
          sequenceNumber: 1,
          name: 'Kickoff 40%',
          percentage: '40.00',
          dueDate: '2026-12-10',
        },
        {
          sequenceNumber: 2,
          name: 'Midpoint 30%',
          percentage: '30.00',
          dueDate: '2026-12-20',
        },
        {
          sequenceNumber: 3,
          name: 'Final 30%',
          percentage: '30.00',
          dueDate: '2026-12-30',
        },
      ],
    });
    assert.deepEqual(
      threePlan.map((i) => i.amountPaise),
      [4000000, 3000000, 3000000]
    );
    assert.equal(PAYMENT_SCHEDULE_TEMPLATES_META.length, 4);
  });

  it('supports custom amount schedules and rejects mismatched totals, negative amounts, invalid dates, and duplicate sequences', () => {
    const validCustom = validateAndComputeInstallmentPlan({
      totalDealPaise: parseDecimalToPaise('75000.50'),
      entryMode: 'AMOUNT',
      installments: [
        {
          sequenceNumber: 1,
          name: 'Design Deposit',
          amount: '25000.25',
          dueDate: '2026-12-12',
        },
        {
          sequenceNumber: 2,
          name: 'Backend Milestone',
          amount: '30000.25',
          dueDate: '2026-12-22',
        },
        {
          sequenceNumber: 3,
          name: 'Go-Live Balance',
          amount: '20000.00',
          dueDate: '2027-01-05',
        },
      ],
    });
    assert.equal(
      validCustom.reduce((s, x) => s + x.amountPaise, 0),
      7500050
    );

    // Mismatched total rejected
    assert.throws(
      () =>
        validateAndComputeInstallmentPlan({
          totalDealPaise: parseDecimalToPaise('50000.00'),
          entryMode: 'AMOUNT',
          installments: [
            {
              sequenceNumber: 1,
              name: 'One',
              amount: '25000.00',
              dueDate: '2026-12-10',
            },
            {
              sequenceNumber: 2,
              name: 'Two',
              amount: '24999.99',
              dueDate: '2026-12-20',
            },
          ],
        }),
      /must equal agreed deal value/
    );

    // Duplicate sequence rejected
    assert.throws(
      () =>
        validateAndComputeInstallmentPlan({
          totalDealPaise: parseDecimalToPaise('10000.00'),
          entryMode: 'PERCENTAGE',
          installments: [
            {
              sequenceNumber: 1,
              name: 'First',
              percentage: '50.00',
              dueDate: '2026-12-10',
            },
            {
              sequenceNumber: 1,
              name: 'Duplicate',
              percentage: '50.00',
              dueDate: '2026-12-20',
            },
          ],
        }),
      /Duplicate installment sequence number/
    );

    // Invalid calendar date rejected (Feb 30)
    assert.throws(
      () =>
        validateAndComputeInstallmentPlan({
          totalDealPaise: parseDecimalToPaise('10000.00'),
          entryMode: 'PERCENTAGE',
          installments: [
            {
              sequenceNumber: 1,
              name: 'Invalid Date Row',
              percentage: '100.00',
              dueDate: '2026-02-30',
            },
          ],
        }),
      /invalid due date/
    );

    // Negative / >2 decimal precision rejected
    assert.throws(() => parseDecimalToPaise('-100.00'));
    assert.throws(() => parseDecimalToPaise('100.123'));
    assert.throws(() => parsePercentToBps('0'));
    assert.throws(() =>
      allocateAmountsFromPercentages(10000, [5000, 4000])
    );
  });

  it('computes partial, multiple, overdue, paid, and cancelled installment metrics accurately', () => {
    // Section 7 exact example: Installment ₹20,000; Payment 1: ₹8,000; Payment 2: ₹5,000 => Paid ₹13,000, Remaining ₹7,000, PARTIALLY_PAID
    const partial = deriveInstallmentCalculation({
      scheduledPaise: parseDecimalToPaise('20000.00'),
      verifiedPaidPaise:
        parseDecimalToPaise('8000.00') + parseDecimalToPaise('5000.00'),
      pendingPaise: 0,
      scheduleStatus: 'ACTIVE',
      dueDate: '2026-12-15',
      todayDate: '2026-12-04',
    });
    assert.equal(partial.remainingPaise, parseDecimalToPaise('7000.00'));
    assert.equal(partial.effectiveStatus, 'PARTIALLY_PAID');
    assert.equal(partial.completionPercent, 65);
    assert.equal(paiseToDecimalString(partial.remainingPaise), '7000.00');

    // Overdue when unpaid & past due date
    const overdue = deriveInstallmentCalculation({
      scheduledPaise: parseDecimalToPaise('15000.00'),
      verifiedPaidPaise: 0,
      pendingPaise: 0,
      scheduleStatus: 'ACTIVE',
      dueDate: '2026-12-01',
      todayDate: '2026-12-04',
    });
    assert.equal(overdue.effectiveStatus, 'OVERDUE');
    assert.equal(overdue.overduePaise, parseDecimalToPaise('15000.00'));

    // Due today
    const dueToday = deriveInstallmentCalculation({
      scheduledPaise: parseDecimalToPaise('15000.00'),
      verifiedPaidPaise: 0,
      pendingPaise: 0,
      scheduleStatus: 'ACTIVE',
      dueDate: '2026-12-04',
      todayDate: '2026-12-04',
    });
    assert.equal(dueToday.effectiveStatus, 'DUE');

    // Fully paid
    const paid = deriveInstallmentCalculation({
      scheduledPaise: parseDecimalToPaise('20000.00'),
      verifiedPaidPaise: parseDecimalToPaise('20000.00'),
      pendingPaise: 0,
      scheduleStatus: 'PARTIALLY_PAID',
      dueDate: '2026-12-01',
      todayDate: '2026-12-04',
    });
    assert.equal(paid.effectiveStatus, 'PAID');
    assert.equal(paid.remainingPaise, 0);
    assert.equal(paid.overduePaise, 0);

    // Cancelled preserves zero remaining/overdue obligations
    const cancelled = deriveInstallmentCalculation({
      scheduledPaise: parseDecimalToPaise('20000.00'),
      verifiedPaidPaise: 0,
      pendingPaise: 0,
      scheduleStatus: 'CANCELLED',
      dueDate: '2026-12-01',
      todayDate: '2026-12-04',
    });
    assert.equal(cancelled.effectiveStatus, 'CANCELLED');

    assert.equal(
      deriveScheduleStatus({
        currentStatus: 'ACTIVE',
        installmentStatuses: ['PAID', 'PAID'],
        totalVerifiedPaidPaise: 2000000,
      }),
      'COMPLETED'
    );
  });

  it('enforces Finance RBAC capabilities across FINANCE_ADMIN, FINANCE_EXECUTIVE, and read-only FINANCE_VIEWER', () => {
    const user = makeUser();

    const admin = resolveFinanceAuthorizationForUser(user, {
      financeRole: 'FINANCE_ADMIN',
      isActive: true,
    });
    assert.equal(admin.authorized, true);
    if (admin.authorized) {
      assert.ok(admin.capabilities.includes('finance.schedules.create'));
      assert.ok(admin.capabilities.includes('finance.schedules.cancel'));
      assert.ok(admin.capabilities.includes('finance.installments.manage'));
      assert.ok(admin.capabilities.includes('finance.payments.record'));
      assert.ok(admin.capabilities.includes('finance.payments.verify'));
    }

    const executive = resolveFinanceAuthorizationForUser(user, {
      financeRole: 'FINANCE_EXECUTIVE',
      isActive: true,
    });
    assert.equal(executive.authorized, true);
    if (executive.authorized) {
      assert.ok(executive.capabilities.includes('finance.schedules.create'));
      assert.ok(executive.capabilities.includes('finance.payments.record'));
      assert.equal(
        executive.capabilities.includes('finance.payments.verify'),
        false
      );
      assert.equal(
        executive.capabilities.includes('finance.schedules.cancel'),
        false
      );
    }

    const viewer = resolveFinanceAuthorizationForUser(user, {
      financeRole: 'FINANCE_VIEWER',
      isActive: true,
    });
    assert.equal(viewer.authorized, true);
    if (viewer.authorized) {
      assert.ok(viewer.capabilities.includes('finance.schedules.view'));
      assert.ok(viewer.capabilities.includes('finance.installments.view'));
      assert.equal(
        viewer.capabilities.includes('finance.schedules.create'),
        false
      );
      assert.equal(
        viewer.capabilities.includes('finance.schedules.update'),
        false
      );
      assert.equal(
        viewer.capabilities.includes('finance.payments.record'),
        false
      );
      assert.equal(
        viewer.capabilities.includes('finance.payments.verify'),
        false
      );
    }
  });

  it('validates Zod schemas for schedule creation, update, cancellation, installment edits, and manual payment verification rules', () => {
    assert.equal(
      listSchedulesQuerySchema.safeParse({ status: 'ACTIVE', page: 1 }).success,
      true
    );
    assert.equal(
      listInstallmentsQuerySchema.safeParse({ status: 'OVERDUE' }).success,
      true
    );

    // Create schedule rejects negative amounts
    assert.equal(
      updatePaymentScheduleSchema.safeParse({
        scheduleId: 'sch-1',
        serviceName: 'Updated Advisory Retainer',
        notes: 'Revised scope notes',
      }).success,
      true
    );

    assert.equal(
      createPaymentScheduleSchema.safeParse({
        clientId: 'client-1',
        serviceName: 'Advisory Retainer',
        totalAmount: '-5000.00',
        templateType: 'FULL_PAYMENT',
        entryMode: 'PERCENTAGE',
        saveMode: 'ACTIVE',
        installments: [
          {
            sequenceNumber: 1,
            name: 'Full',
            percentage: '100.00',
            dueDate: '2026-12-20',
          },
        ],
      }).success,
      false
    );

    // Cancellation requires mandatory reason >= 5 chars
    assert.equal(
      cancelPaymentScheduleSchema.safeParse({
        scheduleId: 'sch-1',
        reason: 'no',
      }).success,
      false
    );
    assert.equal(
      cancelPaymentScheduleSchema.safeParse({
        scheduleId: 'sch-1',
        reason: 'Client switched engagement scope to annual retainer.',
      }).success,
      true
    );

    // Update installment metadata strictly rejects forbidden status override (.strict())
    assert.equal(
      updateInstallmentDetailsSchema.safeParse({
        installmentId: 'inst-1',
        name: 'Milestone 1',
        dueDate: '2026-12-20',
        status: 'PAID',
      }).success,
      false
    );

    // Manual payment enforces reference number on BANK_TRANSFER / UPI / CHEQUE
    assert.equal(
      recordManualPaymentSchema.safeParse({
        paymentInstallmentId: 'inst-1',
        amount: '10000.00',
        paymentMethod: 'UPI',
        referenceNumber: '',
        paymentDate: '2026-12-04',
      }).success,
      false
    );
    assert.equal(
      recordManualPaymentSchema.safeParse({
        paymentInstallmentId: 'inst-1',
        amount: '10000.00',
        paymentMethod: 'UPI',
        referenceNumber: '433819283741',
        paymentDate: '2026-12-04',
        notes: 'Received in HDFC Corporate account',
      }).success,
      true
    );

    // Verify & Reject schemas
    assert.equal(
      verifyManualPaymentSchema.safeParse({
        manualPaymentId: 'mp-1',
        verificationNote: 'Matched in ICICI statement.',
      }).success,
      true
    );
    assert.equal(
      rejectManualPaymentSchema.safeParse({
        manualPaymentId: 'mp-1',
        reason: 'bad',
      }).success,
      false
    );
  });

  it('aggregates database-backed Dashboard Overview metrics accurately and preserves clean INR formatting', () => {
    const cards = buildOverviewSummaryCards({
      profile: {
        defaultCurrency: 'INR',
        currencyFormat: 'en-IN',
        timezone: 'Asia/Kolkata (IST, UTC+05:30)',
      },
      schedulesCount: 2,
      totalDealPaise: parseDecimalToPaise('100000.00'),
      totalReceivedPaise: parseDecimalToPaise('40000.00'),
      onlineReceivedPaise: parseDecimalToPaise('25000.00'),
      onlineThisMonthPaise: parseDecimalToPaise('25000.00'),
      manualReceivedPaise: parseDecimalToPaise('15000.00'),
      outstandingPaise: parseDecimalToPaise('60000.00'),
      overduePaise: parseDecimalToPaise('20000.00'),
      overdueCount: 1,
      upcomingCount: 2,
      upcomingPaise: parseDecimalToPaise('30000.00'),
      partiallyPaidCount: 1,
      partiallyPaidRemainingPaise: parseDecimalToPaise('10000.00'),
      pendingLinksCount: 1,
      expiredLinksCount: 0,
      failedGatewayCount: 0,
      refundsPendingCount: 0,
      refundsProcessedPaise: 0,
      reconciliationOpenCount: 0,
    });

    assert.equal(cards.length, 6);
    assert.equal(
      formatCurrencyPaise(parseDecimalToPaise('100000.00'), 'INR', 'en-IN'),
      '₹1,00,000.00'
    );
    assert.equal(cards[0].valueDisplay, '₹1,00,000.00');
    assert.equal(cards[1].valueDisplay, '₹40,000.00');
    assert.equal(cards[2].valueDisplay, '₹25,000.00');
    assert.equal(cards[3].valueDisplay, '₹15,000.00');
    assert.equal(cards[4].valueDisplay, '₹60,000.00');
    assert.equal(cards[5].valueDisplay, '1 Active Links');
  });

  it('enforces segregation of duties and immutability on manual payment verification/rejection', () => {
    // Recorder cannot verify or reject their own entry
    assert.throws(
      () =>
        assertManualPaymentModerationAllowed({
          verificationStatus: 'PENDING_VERIFICATION',
          recordedById: 'user-fin-1',
          actorId: 'user-fin-1',
        }),
      /Segregation of duties/
    );

    // Already verified/rejected records cannot be overwritten
    assert.throws(
      () =>
        assertManualPaymentModerationAllowed({
          verificationStatus: 'VERIFIED',
          recordedById: 'user-fin-1',
          actorId: 'user-fin-2',
        }),
      /cannot be overwritten/
    );

    // Separate verifier passes check cleanly
    assert.doesNotThrow(() =>
      assertManualPaymentModerationAllowed({
        verificationStatus: 'PENDING_VERIFICATION',
        recordedById: 'user-fin-1',
        actorId: 'user-fin-2',
      })
    );
  });
});
