import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { isRouteAllowedForUser } from '../../../lib/auth-client';
import {
  DEFAULT_ADMIN_PERMISSION_KEYS,
  PERMISSION_CATALOG,
  SYSTEM_ROLE_SPECS,
} from '../../../lib/permissions-catalog';
import { hasPermission, type AuthUser } from '../../../lib/rbac';
import {
  DEFAULT_OFFBOARDING_CHECKLIST_ITEMS,
  EXIT_DOCUMENT_CATEGORIES,
  HR_ROUTES,
} from '../constants/navigation';
import {
  assertNotSelfOffboardingAction,
  buildHrAccessContext,
  HR_OFFBOARDING_ACCESS_KEYS,
  resolveHrAuthorizationForUser,
} from '../lib/authorization';
import {
  cancelOffboardingSchema,
  completeOffboardingSchema,
  createOffboardingTemplateSchema,
  decideOffboardingApprovalSchema,
  executeHandoverSchema,
  initiateOffboardingSchema,
  offboardingListQuerySchema,
  updateOffboardingTaskSchema,
} from '../schemas/hr.schemas';
import {
  computeChecklistItemDueDate,
  evaluateOffboardingCompletionReadiness,
} from '../services/offboarding.service';

const ROOT = process.cwd();

function makeUser(overrides: Partial<AuthUser> = {}): AuthUser {
  return {
    id: 'emp-1',
    workspaceId: 'default',
    name: 'Employee One',
    email: 'emp1@arthovista.com',
    loginRole: 'IT',
    roleTitle: 'Software Engineer',
    roleId: 'role-emp',
    roleName: 'EMPLOYEE',
    isAdmin: false,
    isSystemRole: true,
    departmentId: 'dept-it',
    departmentName: 'IT',
    teamId: null,
    managerId: null,
    teamLeadId: null,
    employeeCode: 'AV-EMP-010',
    employmentType: 'FULL_TIME',
    phone: '',
    onboardingStatus: 'COMPLETED',
    offboardedAt: null,
    deletedAt: null,
    tokenVersion: 1,
    status: 'ACTIVE',
    availability: 'Available',
    avatarColor: '#635BDB',
    initials: 'EO',
    location: 'Remote',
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

test('Offboarding permissions exist in catalog and are never auto-granted to ADMIN or EMPLOYEE', () => {
  for (const key of HR_OFFBOARDING_ACCESS_KEYS) {
    const entry = PERMISSION_CATALOG.find((item) => item.key === key);
    assert.ok(entry, `Expected ${key} in PERMISSION_CATALOG`);
    assert.equal(entry?.resource, 'hr');
    assert.equal(entry?.isAdminOnly, false);
    assert.equal(
      DEFAULT_ADMIN_PERMISSION_KEYS.includes(key),
      false,
      `${key} must not be auto-granted to DEFAULT_ADMIN_PERMISSION_KEYS`
    );
  }

  for (const spec of SYSTEM_ROLE_SPECS) {
    for (const key of HR_OFFBOARDING_ACCESS_KEYS) {
      assert.equal(
        spec.permissions.includes(key),
        false,
        `System role ${spec.name} must not include ${key} by default`
      );
    }
  }

  const adminOversight = makeUser({
    id: 'admin-1',
    roleName: 'ADMIN',
    isAdmin: true,
    permissions: DEFAULT_ADMIN_PERMISSION_KEYS,
  });
  const decision = resolveHrAuthorizationForUser(adminOversight, 'default');
  assert.equal(decision.authorized, true);
  if (decision.authorized) {
    assert.equal(decision.grantedPermissions.includes('hr.offboarding.complete'), true);
  }
  assert.equal(hasPermission(adminOversight, 'hr.offboarding.complete'), false);
  const regularEmployee = makeUser({ id: 'emp-2', roleName: 'EMPLOYEE', isAdmin: false });
  assert.equal(resolveHrAuthorizationForUser(regularEmployee, 'default').authorized, false);
});

test('HR offboarding authorization, workspace isolation, and access context flags behave accurately', () => {
  const hrUser = makeUser({
    id: 'hr-1',
    permissions: ['hr.view', 'hr.offboarding.view', 'hr.offboarding.create'],
  });

  const decision = resolveHrAuthorizationForUser(hrUser, 'default');
  assert.equal(decision.authorized, true);
  if (decision.authorized) {
    const ctx = buildHrAccessContext(hrUser, decision.grantedPermissions, 'default', 'Main');
    assert.equal(ctx.canViewOffboarding, true);
    assert.equal(ctx.canCreateOffboarding, true);
    assert.equal(ctx.canManageOffboarding, false);
    assert.equal(ctx.canApproveOffboarding, false);
    assert.equal(ctx.canCompleteOffboarding, false);
  }

  const wrongWs = resolveHrAuthorizationForUser(hrUser, 'other-workspace');
  assert.equal(wrongWs.authorized, false);
  if (!wrongWs.authorized) {
    assert.equal(wrongWs.reason, 'WORKSPACE_MISMATCH');
  }

  const inactiveHr = makeUser({
    id: 'hr-inactive',
    status: 'INACTIVE',
    permissions: ['hr.view', 'hr.offboarding.view'],
  });
  assert.equal(resolveHrAuthorizationForUser(inactiveHr).authorized, false);

  assert.equal(
    isRouteAllowedForUser('/hr/offboarding/case-123', {
      permissions: ['hr.view', 'hr.offboarding.view'],
      systemRole: 'EMPLOYEE',
    }),
    true
  );
  assert.equal(
    isRouteAllowedForUser('/hr/offboarding', {
      permissions: ['hr.view'],
      systemRole: 'EMPLOYEE',
    }),
    false
  );
  assert.equal(
    isRouteAllowedForUser('/hr/offboarding', {
      permissions: ['hr.offboarding.view'],
      systemRole: 'EMPLOYEE',
    }),
    false
  );
});

test('Separation of duties prevents an employee from approving or finalizing their own offboarding', () => {
  assert.throws(
    () => assertNotSelfOffboardingAction('emp-1', 'emp-1', 'approve'),
    (err: unknown) =>
      err instanceof Error &&
      err.name === 'AuthError' &&
      (err as { status?: number }).status === 403
  );
  assert.doesNotThrow(() =>
    assertNotSelfOffboardingAction('hr-admin', 'emp-1', 'approve')
  );
});

test('Default checklist catalog defines 12 exit items and UTC due date helper calculates offsets cleanly', () => {
  assert.equal(DEFAULT_OFFBOARDING_CHECKLIST_ITEMS.length, 12);
  const titles = DEFAULT_OFFBOARDING_CHECKLIST_ITEMS.map((i) => i.title);
  assert.ok(titles.includes('Resignation / termination acknowledgement'));
  assert.ok(titles.includes('Project handover'));
  assert.ok(titles.includes('Open task reassignment'));
  assert.ok(titles.includes('Password Manager access review'));
  assert.ok(titles.includes('Relieving letter issuance'));

  assert.equal(computeChecklistItemDueDate('2026-05-01', -7), '2026-04-24');
  assert.equal(computeChecklistItemDueDate('2026-05-01', 0), '2026-05-01');
  assert.equal(computeChecklistItemDueDate('2026-12-31', 2), '2027-01-02');

  assert.ok(EXIT_DOCUMENT_CATEGORIES.includes('RESIGNATION_LETTER'));
  assert.ok(EXIT_DOCUMENT_CATEGORIES.includes('RELIEVING_LETTER'));
  assert.ok(EXIT_DOCUMENT_CATEGORIES.includes('EXPERIENCE_LETTER'));
  assert.ok(HR_ROUTES.some((r) => r.href === '/hr/offboarding'));
});

test('Completion readiness gate enforces required tasks, HR/Manager/Finance approvals, and >=10-char override reason', () => {
  const blockedByTasksAndApprovals = evaluateOffboardingCompletionReadiness({
    tasks: [
      { isRequired: true, status: 'PENDING', title: 'Project handover' },
      { isRequired: false, status: 'PENDING', title: 'Exit interview' },
    ],
    approvals: [
      { approvalType: 'HR', status: 'APPROVED' },
      { approvalType: 'MANAGER', status: 'PENDING' },
      { approvalType: 'FINANCE', status: 'REJECTED' },
    ],
  });
  assert.equal(blockedByTasksAndApprovals.ready, false);
  assert.equal(blockedByTasksAndApprovals.canCompleteNormally, false);
  assert.equal(blockedByTasksAndApprovals.incompleteRequiredTasks, 1);
  assert.equal(blockedByTasksAndApprovals.pendingOrRejectedApprovals, 2);
  assert.equal(blockedByTasksAndApprovals.blockers.length, 2);

  // Short override reason (< 10 chars) is rejected
  const shortOverride = evaluateOffboardingCompletionReadiness({
    tasks: [{ isRequired: true, status: 'PENDING' }],
    approvals: [{ approvalType: 'HR', status: 'PENDING' }],
    overrideUsed: true,
    overrideReason: 'urgent',
  });
  assert.equal(shortOverride.ready, false);

  // Explicit >= 10 char override succeeds even when blockers exist
  const validOverride = evaluateOffboardingCompletionReadiness({
    tasks: [{ isRequired: true, status: 'PENDING' }],
    approvals: [{ approvalType: 'HR', status: 'PENDING' }],
    overrideUsed: true,
    overrideReason: 'Immediate emergency security termination approved by CEO.',
  });
  assert.equal(validOverride.ready, true);
  assert.equal(validOverride.canCompleteNormally, false);

  // Normal completion passes when required tasks are COMPLETED/SKIPPED & all approvals APPROVED, even if optional task is PENDING
  const normalReady = evaluateOffboardingCompletionReadiness({
    tasks: [
      { isRequired: true, status: 'COMPLETED' },
      { isRequired: true, status: 'SKIPPED' },
      { isRequired: false, status: 'PENDING' },
    ],
    approvals: [
      { approvalType: 'HR', status: 'APPROVED' },
      { approvalType: 'MANAGER', status: 'APPROVED' },
      { approvalType: 'FINANCE', status: 'APPROVED' },
    ],
  });
  assert.equal(normalReady.ready, true);
  assert.equal(normalReady.canCompleteNormally, true);
  assert.equal(normalReady.blockers.length, 0);
});

test('Zod validation schemas validate initiation, checklist updates, handovers, approvals, completion, and templates', () => {
  assert.equal(
    initiateOffboardingSchema.safeParse({
      employeeId: 'emp-1',
      initiationDate: '2026-12-01',
      lastWorkingDay: '2026-12-31',
      noticePeriodDays: 30,
      exitType: 'RESIGNATION',
      exitReason: 'Moving to another role.',
    }).success,
    true
  );

  assert.equal(
    initiateOffboardingSchema.safeParse({
      employeeId: 'emp-1',
      initiationDate: '12/01/2026',
      lastWorkingDay: '2026-12-31',
      exitType: 'RESIGNATION',
      exitReason: 'No',
    }).success,
    false
  );

  assert.equal(
    offboardingListQuerySchema.safeParse({ status: 'IN_PROGRESS', exitType: 'TERMINATION' }).success,
    true
  );

  assert.equal(
    updateOffboardingTaskSchema.safeParse({ taskId: 'task-1', status: 'COMPLETED' }).success,
    true
  );

  assert.equal(
    executeHandoverSchema.safeParse({
      caseId: 'case-1',
      projectOwnerTransfers: [{ projectId: 'proj-1', newOwnerId: 'emp-2' }],
      removeMembershipProjectIds: ['proj-2'],
      openTasksReassignToUserId: 'emp-3',
      reportingReassignToUserId: 'emp-4',
    }).success,
    true
  );

  assert.equal(
    decideOffboardingApprovalSchema.safeParse({
      caseId: 'case-1',
      approvalType: 'FINANCE',
      decision: 'APPROVED',
      comments: 'No pending dues.',
    }).success,
    true
  );

  assert.equal(
    completeOffboardingSchema.safeParse({
      caseId: 'case-1',
      overrideUsed: false,
    }).success,
    true
  );

  assert.equal(
    cancelOffboardingSchema.safeParse({
      caseId: 'case-1',
      reason: 'Employee withdrew resignation.',
    }).success,
    true
  );

  assert.equal(
    createOffboardingTemplateSchema.safeParse({
      name: 'Executive Exit Checklist',
      items: [
        {
          title: 'Board notification',
          defaultRoleHint: 'HR',
          dueDaysOffset: -5,
          isRequired: true,
        },
      ],
    }).success,
    true
  );
  assert.equal(
    createOffboardingTemplateSchema.safeParse({ name: 'Empty', items: [] }).success,
    false
  );
});

test('Offboarding service and routes enforce transactional handover, session/module revocation, document reuse, and audit events', () => {
  const serviceSrc = fs.readFileSync(
    path.join(ROOT, 'features/hr/services/offboarding.service.ts'),
    'utf8'
  );
  const actionsSrc = fs.readFileSync(
    path.join(ROOT, 'features/hr/actions/offboarding.actions.ts'),
    'utf8'
  );
  const listPageSrc = fs.readFileSync(
    path.join(ROOT, 'app/hr/offboarding/page.tsx'),
    'utf8'
  );
  const detailPageSrc = fs.readFileSync(
    path.join(ROOT, 'app/hr/offboarding/[id]/page.tsx'),
    'utf8'
  );

  // Initiation preserves active account & prevents duplicate active cases
  assert.ok(serviceSrc.includes("in: ['INITIATED', 'IN_PROGRESS', 'PENDING_APPROVAL']"));
  assert.ok(serviceSrc.includes('do NOT deactivate the employee on case initiation'));

  // Transactional handover & preservation of completed tasks
  assert.ok(serviceSrc.includes('prisma.$transaction'));
  assert.ok(serviceSrc.includes("status: { not: 'Completed' }"));
  assert.ok(serviceSrc.includes('projectMember.upsert'));
  assert.ok(serviceSrc.includes('projectMember.deleteMany'));

  // Final offboarding idempotently revokes sessions, Finance, Drive, shared Vaults, Vault devices, and org leads
  assert.ok(serviceSrc.includes("status: 'INACTIVE'"));
  assert.ok(serviceSrc.includes('tokenVersion: { increment: 1 }'));
  assert.ok(serviceSrc.includes('financeModuleAccess.updateMany'));
  assert.ok(serviceSrc.includes('driveFolderPermission.updateMany'));
  assert.ok(serviceSrc.includes('isPersonal: false'));
  assert.ok(serviceSrc.includes('vaultMember.deleteMany'));
  assert.ok(serviceSrc.includes('vaultKeyEnvelope.deleteMany'));
  assert.ok(serviceSrc.includes('vaultDevice.updateMany'));
  assert.ok(serviceSrc.includes("existing.status === 'COMPLETED'"));
  assert.ok(serviceSrc.includes('existing.employee.role.isAdmin'));

  // Audit events recorded across lifecycle transitions
  for (const eventName of [
    'OFFBOARDING_INITIATED',
    'OFFBOARDING_TASK_UPDATED',
    'OFFBOARDING_HANDOVER_EXECUTED',
    'OFFBOARDING_APPROVAL_DECIDED',
    'OFFBOARDING_COMPLETED',
    'OFFBOARDING_OVERRIDE_COMPLETED',
    'OFFBOARDING_CANCELLED',
    'PERMISSION_REVOKED',
    'finance.access.revoked',
  ]) {
    assert.ok(serviceSrc.includes(eventName), `Missing audit event ${eventName}`);
  }

  // Exit document integration reuses EmployeeDocument rather than duplicating storage
  assert.ok(serviceSrc.includes("from './employee-document.service'"));
  assert.equal(serviceSrc.includes('fakeDriveClient'), false);

  // Server actions enforce Zod + RBAC requireHrContext
  assert.ok(actionsSrc.includes("'use server';"));
  assert.ok(actionsSrc.includes('requireHrContext('));

  // Pages enforce Suspense + canViewOffboarding 403 guard
  assert.ok(listPageSrc.includes('context.canViewOffboarding'));
  assert.ok(listPageSrc.includes('<Suspense'));
  assert.ok(detailPageSrc.includes('context.canViewOffboarding'));
  assert.ok(detailPageSrc.includes('await props.params'));
});
