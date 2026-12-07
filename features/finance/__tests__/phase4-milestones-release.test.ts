import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { AuthError, type AuthUser } from '@/lib/rbac';
import { FINANCE_ROUTES } from '../constants/navigation';
import {
  resolveFinanceAuthorizationForUser,
  type FinanceAuthorizationDecision,
} from '../lib/authorization';
import {
  createMilestoneSchema,
  mapMilestoneInstallmentsSchema,
  milestoneReleaseActionSchema,
  updateMilestoneSchema,
} from '../schemas/milestone.schema';
import {
  evaluateMilestoneClearance,
  type MilestoneClearanceInstallmentInput,
} from '../services/milestone-payment.service';
import { assertMilestoneReleaseTransition } from '../services/milestone-release.service';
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

function makeMappedInst(
  overrides: Partial<MilestoneClearanceInstallmentInput> = {}
): MilestoneClearanceInstallmentInput {
  return {
    installmentId: 'inst-1',
    installmentReference: 'INS-0001',
    name: 'Deposit 1',
    scheduleId: 'sched-1',
    scheduleReference: 'SCH-0001',
    scheduleStatus: 'ACTIVE',
    dueDate: '2026-12-10',
    scheduledPaise: 5000000, // ₹50,000.00
    manualVerifiedPaise: 0,
    gatewayCapturedPaise: 0,
    refundedPaise: 0,
    currency: 'INR',
    ...overrides,
  };
}

function finAuthHas(
  auth: FinanceAuthorizationDecision,
  cap: FinanceCapability
): boolean {
  return auth.authorized && auth.capabilities.includes(cap);
}

describe('Finance Panel Phase 4: Milestone Payment Tracking & Work-Release Conditions', () => {
  it('verifies Phase 4 files, active route registration, and scope boundaries', () => {
    for (const relPath of [
      'app/finance/milestones/page.tsx',
      'features/finance/schemas/milestone.schema.ts',
      'features/finance/services/milestone.service.ts',
      'features/finance/services/milestone-payment.service.ts',
      'features/finance/services/milestone-release.service.ts',
      'features/finance/actions/milestone.actions.ts',
      'features/finance/actions/milestone-payment-mapping.actions.ts',
      'features/finance/actions/milestone-release.actions.ts',
      'features/finance/components/milestones/MilestonesClient.tsx',
      'features/finance/components/milestones/ProjectMilestonesReadOnlyPanel.tsx',
    ]) {
      assert.equal(
        fs.existsSync(path.join(ROOT, relPath)),
        true,
        `Missing Phase 4 file: ${relPath}`
      );
    }

    const milestonesNav = FINANCE_ROUTES.find(
      (route) => route.href === '/finance/milestones'
    );
    assert.ok(milestonesNav);
    assert.equal(milestonesNav.status, 'ACTIVE');
    assert.equal(milestonesNav.phase, 4);

    // Standalone Finance client directory remains intentionally excluded (uses DriveClient)
    for (const futurePath of ['app/finance/clients/page.tsx']) {
      assert.equal(
        fs.existsSync(path.join(ROOT, futurePath)),
        false,
        `Future phase route must not exist yet: ${futurePath}`
      );
    }
  });

  it('enforces Phase 4 milestone RBAC across Main Admin, Finance roles, and normal employees', () => {
    const mainAdmin = makeUser({ id: 'admin-1', isAdmin: true, roleName: 'ADMIN' });
    const adminAuth = resolveFinanceAuthorizationForUser(mainAdmin, null);
    assert.equal(adminAuth.authorized, true);
    assert.equal(finAuthHas(adminAuth, 'finance.milestones.view'), true);
    assert.equal(finAuthHas(adminAuth, 'finance.milestones.release'), true);
    assert.equal(finAuthHas(adminAuth, 'finance.milestones.override'), true);

    const finAdmin = resolveFinanceAuthorizationForUser(
      makeUser({ id: 'fa-1' }),
      { financeRole: 'FINANCE_ADMIN', isActive: true }
    );
    assert.equal(finAuthHas(finAdmin, 'finance.milestones.release'), true);
    assert.equal(finAuthHas(finAdmin, 'finance.milestones.override'), true);
    assert.equal(finAuthHas(finAdmin, 'finance.milestones.cancel'), true);

    const finExec = resolveFinanceAuthorizationForUser(
      makeUser({ id: 'fe-1' }),
      { financeRole: 'FINANCE_EXECUTIVE', isActive: true }
    );
    assert.equal(finAuthHas(finExec, 'finance.milestones.view'), true);
    assert.equal(finAuthHas(finExec, 'finance.milestones.create'), true);
    assert.equal(finAuthHas(finExec, 'finance.milestones.mapPayments'), true);
    assert.equal(finAuthHas(finExec, 'finance.milestones.release'), false);
    assert.equal(finAuthHas(finExec, 'finance.milestones.override'), false);

    const finViewer = resolveFinanceAuthorizationForUser(
      makeUser({ id: 'fv-1' }),
      { financeRole: 'FINANCE_VIEWER', isActive: true }
    );
    assert.equal(finAuthHas(finViewer, 'finance.milestones.view'), true);
    assert.equal(finAuthHas(finViewer, 'finance.milestones.viewHistory'), true);
    assert.equal(finAuthHas(finViewer, 'finance.milestones.create'), false);
    assert.equal(finAuthHas(finViewer, 'finance.milestones.mapPayments'), false);
    assert.equal(finAuthHas(finViewer, 'finance.milestones.release'), false);

    const regularEmployee = resolveFinanceAuthorizationForUser(
      makeUser({ id: 'emp-1', departmentName: 'Engineering' }),
      null
    );
    assert.equal(regularEmployee.authorized, false);
    assert.equal(finAuthHas(regularEmployee, 'finance.milestones.view'), false);
  });

  it('validates milestone creation, threshold rules, mapping, and release action schemas', () => {
    const validCreate = createMilestoneSchema.safeParse({
      projectId: 'proj-1',
      sequenceNumber: 1,
      name: 'Discovery & Wireframes Signoff',
      plannedStartDate: '2026-12-01',
      plannedCompletionDate: '2026-12-15',
      clearanceRule: 'MIN_PERCENTAGE',
      requiredMinPercent: '40.00',
      expectedAmount: '100000.00',
      currency: 'INR',
      mappedInstallmentIds: ['inst-1'],
    });
    assert.equal(validCreate.success, true);

    const invalidDateOrder = createMilestoneSchema.safeParse({
      projectId: 'proj-1',
      sequenceNumber: 1,
      name: 'Phase Gate',
      plannedStartDate: '2026-12-20',
      plannedCompletionDate: '2026-12-10',
      clearanceRule: 'FULL_MAPPED_INSTALLMENTS',
    });
    assert.equal(invalidDateOrder.success, false);

    const missingMinPercent = updateMilestoneSchema.safeParse({
      milestoneId: 'ms-1',
      name: 'Development Gate',
      clearanceRule: 'MIN_PERCENTAGE',
      requiredMinPercent: '0',
    });
    assert.equal(missingMinPercent.success, false);

    const missingMinAmount = createMilestoneSchema.safeParse({
      projectId: 'proj-1',
      sequenceNumber: 2,
      name: 'Minimum Deposit Gate',
      clearanceRule: 'MIN_AMOUNT',
      requiredMinAmount: '0.00',
    });
    assert.equal(missingMinAmount.success, false);

    const shortOverrideReason = milestoneReleaseActionSchema.safeParse({
      milestoneId: 'ms-1',
      action: 'OVERRIDE',
      reason: 'ok',
    });
    assert.equal(shortOverrideReason.success, false);

    const validMap = mapMilestoneInstallmentsSchema.safeParse({
      milestoneId: 'ms-1',
      installmentIds: ['inst-1', 'inst-2'],
    });
    assert.equal(validMap.success, true);
  });

  it('evaluates FULL_MAPPED_INSTALLMENTS clearance with manual + captured Razorpay - processed refunds and prevents double counting', () => {
    // 1. Unpaid installment => BLOCKED
    const unpaid = evaluateMilestoneClearance({
      projectStatus: 'Active',
      milestoneStatus: 'PAYMENT_PENDING',
      releaseState: 'BLOCKED',
      clearanceRule: 'FULL_MAPPED_INSTALLMENTS',
      requiredMinPercentBps: null,
      requiredMinAmountPaise: null,
      currency: 'INR',
      locale: 'en-IN',
      mappedInstallments: [makeMappedInst()],
    });
    assert.equal(unpaid.cleared, false);
    assert.equal(unpaid.eligibleForRelease, false);
    assert.equal(unpaid.clearancePercent, 0);

    // 2. Partial manual + partial gateway captured still < 100% => BLOCKED
    const partial = evaluateMilestoneClearance({
      projectStatus: 'Active',
      milestoneStatus: 'PAYMENT_PENDING',
      releaseState: 'BLOCKED',
      clearanceRule: 'FULL_MAPPED_INSTALLMENTS',
      requiredMinPercentBps: null,
      requiredMinAmountPaise: null,
      currency: 'INR',
      locale: 'en-IN',
      mappedInstallments: [
        makeMappedInst({
          manualVerifiedPaise: 2000000,
          gatewayCapturedPaise: 1500000,
        }),
      ],
    });
    assert.equal(partial.cleared, false);
    assert.equal(partial.mappedNetPaidPaise, 3500000);
    assert.equal(partial.clearancePercent, 70);

    // 3. Duplicate installment entry passed in should deduplicate by installmentId
    const paidWithDup = evaluateMilestoneClearance({
      projectStatus: 'Active',
      milestoneStatus: 'PAYMENT_PENDING',
      releaseState: 'BLOCKED',
      clearanceRule: 'FULL_MAPPED_INSTALLMENTS',
      requiredMinPercentBps: null,
      requiredMinAmountPaise: null,
      currency: 'INR',
      locale: 'en-IN',
      mappedInstallments: [
        makeMappedInst({
          installmentId: 'inst-1',
          manualVerifiedPaise: 2500000,
          gatewayCapturedPaise: 2500000,
        }),
        makeMappedInst({
          installmentId: 'inst-1',
          manualVerifiedPaise: 2500000,
          gatewayCapturedPaise: 2500000,
        }),
      ],
    });
    assert.equal(paidWithDup.mappedScheduledPaise, 5000000);
    assert.equal(paidWithDup.mappedNetPaidPaise, 5000000);
    assert.equal(paidWithDup.cleared, true);
    assert.equal(paidWithDup.eligibleForRelease, true);

    // 4. Refund reduces net paid below scheduled => cleared becomes false
    const afterRefund = evaluateMilestoneClearance({
      projectStatus: 'Active',
      milestoneStatus: 'PAYMENT_CLEARED',
      releaseState: 'RELEASED',
      clearanceRule: 'FULL_MAPPED_INSTALLMENTS',
      requiredMinPercentBps: null,
      requiredMinAmountPaise: null,
      currency: 'INR',
      locale: 'en-IN',
      mappedInstallments: [
        makeMappedInst({
          gatewayCapturedPaise: 5000000,
          refundedPaise: 1000000,
        }),
      ],
    });
    assert.equal(afterRefund.mappedNetPaidPaise, 4000000);
    assert.equal(afterRefund.cleared, false);
  });

  it('supports MIN_PERCENTAGE, MIN_AMOUNT, NO_PAYMENT_REQUIRED, cancelled schedules, and non-active project blocking', () => {
    // MIN_PERCENTAGE: 50% of 1,00,000 (two 50,000 installments)
    const minPctMet = evaluateMilestoneClearance({
      projectStatus: 'Active',
      milestoneStatus: 'IN_PROGRESS',
      releaseState: 'BLOCKED',
      clearanceRule: 'MIN_PERCENTAGE',
      requiredMinPercentBps: 5000, // 50.00%
      requiredMinAmountPaise: null,
      currency: 'INR',
      locale: 'en-IN',
      mappedInstallments: [
        makeMappedInst({ installmentId: 'inst-a', gatewayCapturedPaise: 5000000 }),
        makeMappedInst({ installmentId: 'inst-b', gatewayCapturedPaise: 0 }),
      ],
    });
    assert.equal(minPctMet.cleared, true);
    assert.equal(minPctMet.eligibleForRelease, true);
    assert.equal(minPctMet.clearancePercent, 50);

    // MIN_AMOUNT: ₹30,000 threshold on ₹50,000 mapped installment
    const minAmtMet = evaluateMilestoneClearance({
      projectStatus: 'Active',
      milestoneStatus: 'PAYMENT_PENDING',
      releaseState: 'BLOCKED',
      clearanceRule: 'MIN_AMOUNT',
      requiredMinPercentBps: null,
      requiredMinAmountPaise: 3000000,
      currency: 'INR',
      locale: 'en-IN',
      mappedInstallments: [
        makeMappedInst({ manualVerifiedPaise: 3000000 }),
      ],
    });
    assert.equal(minAmtMet.cleared, true);
    assert.equal(minAmtMet.eligibleForRelease, true);

    // NO_PAYMENT_REQUIRED on Active project => ready without installments
    const zeroPay = evaluateMilestoneClearance({
      projectStatus: 'Active',
      milestoneStatus: 'NOT_STARTED',
      releaseState: 'BLOCKED',
      clearanceRule: 'NO_PAYMENT_REQUIRED',
      requiredMinPercentBps: null,
      requiredMinAmountPaise: null,
      currency: 'INR',
      locale: 'en-IN',
      mappedInstallments: [],
    });
    assert.equal(zeroPay.cleared, true);
    assert.equal(zeroPay.eligibleForRelease, true);

    // Non-Active project (On Hold) blocks release even if payment cleared
    const onHoldProj = evaluateMilestoneClearance({
      projectStatus: 'On Hold',
      milestoneStatus: 'PAYMENT_PENDING',
      releaseState: 'BLOCKED',
      clearanceRule: 'FULL_MAPPED_INSTALLMENTS',
      requiredMinPercentBps: null,
      requiredMinAmountPaise: null,
      currency: 'INR',
      locale: 'en-IN',
      mappedInstallments: [makeMappedInst({ gatewayCapturedPaise: 5000000 })],
    });
    assert.equal(onHoldProj.cleared, true);
    assert.equal(onHoldProj.eligibleForRelease, false);

    // Cancelled schedule in mapped installments blocks clearance
    const cancelledSched = evaluateMilestoneClearance({
      projectStatus: 'Active',
      milestoneStatus: 'PAYMENT_PENDING',
      releaseState: 'BLOCKED',
      clearanceRule: 'MIN_AMOUNT',
      requiredMinPercentBps: null,
      requiredMinAmountPaise: 1000000,
      currency: 'INR',
      locale: 'en-IN',
      mappedInstallments: [
        makeMappedInst({
          scheduleStatus: 'CANCELLED',
          gatewayCapturedPaise: 5000000,
        }),
      ],
    });
    assert.equal(cancelledSched.cleared, false);
    assert.equal(cancelledSched.eligibleForRelease, false);
  });

  it('enforces explicit release gating, mandatory override authorization, revoke, hold, and completion guards', () => {
    const blockedClearance = evaluateMilestoneClearance({
      projectStatus: 'Active',
      milestoneStatus: 'PAYMENT_PENDING',
      releaseState: 'BLOCKED',
      clearanceRule: 'FULL_MAPPED_INSTALLMENTS',
      requiredMinPercentBps: null,
      requiredMinAmountPaise: null,
      currency: 'INR',
      locale: 'en-IN',
      mappedInstallments: [makeMappedInst()],
    });

    const readyClearance = evaluateMilestoneClearance({
      projectStatus: 'Active',
      milestoneStatus: 'READY_FOR_RELEASE',
      releaseState: 'READY',
      clearanceRule: 'FULL_MAPPED_INSTALLMENTS',
      requiredMinPercentBps: null,
      requiredMinAmountPaise: null,
      currency: 'INR',
      locale: 'en-IN',
      mappedInstallments: [makeMappedInst({ manualVerifiedPaise: 5000000 })],
    });

    const adminCaps = {
      canRelease: true,
      canOverride: true,
      canUpdate: true,
      canCancel: true,
    };
    const execCaps = {
      canRelease: false,
      canOverride: false,
      canUpdate: true,
      canCancel: false,
    };

    // Unpaid release must fail
    assert.throws(
      () =>
        assertMilestoneReleaseTransition({
          action: 'RELEASE',
          currentStatus: 'PAYMENT_PENDING',
          currentReleaseState: 'BLOCKED',
          projectStatus: 'Active',
          clearance: blockedClearance,
          reason: '',
          capabilities: adminCaps,
        }),
      (err) => err instanceof AuthError && err.status === 400
    );

    // Executive cannot release even when cleared
    assert.throws(
      () =>
        assertMilestoneReleaseTransition({
          action: 'RELEASE',
          currentStatus: 'READY_FOR_RELEASE',
          currentReleaseState: 'READY',
          projectStatus: 'Active',
          clearance: readyClearance,
          reason: '',
          capabilities: execCaps,
        }),
      (err) => err instanceof AuthError && err.status === 403
    );

    // Finance Admin can explicitly release when ready
    const released = assertMilestoneReleaseTransition({
      action: 'RELEASE',
      currentStatus: 'READY_FOR_RELEASE',
      currentReleaseState: 'READY',
      projectStatus: 'Active',
      clearance: readyClearance,
      reason: 'Advance settled cleanly',
      capabilities: adminCaps,
    });
    assert.equal(released.nextReleaseState, 'RELEASED');
    assert.equal(released.nextStatus, 'PAYMENT_CLEARED');

    // Override requires permission AND >=5-char reason
    assert.throws(
      () =>
        assertMilestoneReleaseTransition({
          action: 'OVERRIDE',
          currentStatus: 'PAYMENT_PENDING',
          currentReleaseState: 'BLOCKED',
          projectStatus: 'Active',
          clearance: blockedClearance,
          reason: 'Executive signoff from client CFO received',
          capabilities: execCaps,
        }),
      (err) => err instanceof AuthError && err.status === 403
    );

    const overridden = assertMilestoneReleaseTransition({
      action: 'OVERRIDE',
      currentStatus: 'PAYMENT_PENDING',
      currentReleaseState: 'BLOCKED',
      projectStatus: 'Active',
      clearance: blockedClearance,
      reason: 'Signed purchase order received; Wire clearing Monday',
      capabilities: adminCaps,
    });
    assert.equal(overridden.nextReleaseState, 'OVERRIDDEN');
    assert.equal(overridden.historyActionType, 'OVERRIDE');

    // Marking COMPLETED fails unless RELEASED or OVERRIDDEN
    assert.throws(
      () =>
        assertMilestoneReleaseTransition({
          action: 'COMPLETE',
          currentStatus: 'PAYMENT_PENDING',
          currentReleaseState: 'BLOCKED',
          projectStatus: 'Active',
          clearance: blockedClearance,
          reason: '',
          capabilities: adminCaps,
        }),
      (err) => err instanceof AuthError && err.status === 400
    );

    const completed = assertMilestoneReleaseTransition({
      action: 'COMPLETE',
      currentStatus: 'PAYMENT_CLEARED',
      currentReleaseState: 'RELEASED',
      projectStatus: 'Active',
      clearance: readyClearance,
      reason: '',
      capabilities: execCaps,
    });
    assert.equal(completed.nextStatus, 'COMPLETED');
    assert.equal(completed.nextReleaseState, 'RELEASED');
  });

  it('guarantees post-release refund hold policy and project-side financial strip safety in source code', () => {
    const syncSource = fs.readFileSync(
      path.join(ROOT, 'features/finance/services/milestone-payment.service.ts'),
      'utf8'
    );
    assert.ok(syncSource.includes("'REFUND_REVERSAL_HOLD'"));
    assert.ok(syncSource.includes("nextStatus = 'ON_HOLD'"));
    assert.ok(syncSource.includes("nextReleaseState = 'BLOCKED'"));

    const milestoneServiceSource = fs.readFileSync(
      path.join(ROOT, 'features/finance/services/milestone.service.ts'),
      'utf8'
    );
    assert.ok(
      milestoneServiceSource.includes(
        "financeDecision.capabilities.includes('finance.milestones.view')"
      )
    );

    const projectPanelSource = fs.readFileSync(
      path.join(
        ROOT,
        'features/finance/components/milestones/ProjectMilestonesReadOnlyPanel.tsx'
      ),
      'utf8'
    );
    assert.ok(projectPanelSource.includes('data?.hasFinanceAccess && item.financeSummary'));
  });
});
