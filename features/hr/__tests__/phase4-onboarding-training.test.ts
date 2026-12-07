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
  DEFAULT_ONBOARDING_CHECKLIST_ITEMS,
  DEFAULT_ONBOARDING_TEMPLATE_PRESETS,
  HR_ROUTES,
} from '../constants/navigation';
import {
  assertSelfOnboardingItemEditable,
  assertSelfTrainingAccess,
  buildHrAccessContext,
  HR_ONBOARDING_ACCESS_KEYS,
  HR_TRAINING_ACCESS_KEYS,
  resolveHrAuthorizationForUser,
} from '../lib/authorization';
import {
  acknowledgePolicySchema,
  assignEmployeeOnboardingSchema,
  assignTrainingSchema,
  createOnboardingTemplateSchema,
  createTrainingCourseSchema,
  reviewTrainingCompletionSchema,
  selfCompleteOnboardingItemSchema,
  submitTrainingAssessmentSchema,
  updateOnboardingItemSchema,
  updateOnboardingRecordStatusSchema,
  updateOnboardingTemplateSchema,
  updateTrainingCourseSchema,
  updateTrainingProgressSchema,
} from '../schemas/hr.schemas';
import {
  computeOffsetDateYmd,
  computeOnboardingProgressPct,
  evaluateOnboardingCompletionReadiness,
} from '../services/onboarding.service';
import {
  computeCertificateExpiryYmd,
  evaluateAssessmentResult,
  isAssignmentOverdue,
} from '../services/training.service';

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
    onboardingStatus: 'NOT_STARTED',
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

test('Onboarding & Training RBAC permissions exist in catalog and never auto-grant to ADMIN or EMPLOYEE', () => {
  const allPhase4Keys = [...HR_ONBOARDING_ACCESS_KEYS, ...HR_TRAINING_ACCESS_KEYS];
  assert.equal(allPhase4Keys.length, 8);

  for (const key of allPhase4Keys) {
    const entry = PERMISSION_CATALOG.find((item) => item.key === key);
    assert.ok(entry, `Expected ${key} in PERMISSION_CATALOG`);
    assert.equal(entry?.resource, 'hr');
    assert.equal(entry?.isAdminOnly, false);
    assert.equal(DEFAULT_ADMIN_PERMISSION_KEYS.includes(key), false);
    for (const spec of SYSTEM_ROLE_SPECS) {
      assert.equal(
        spec.permissions.includes(key),
        false,
        `${spec.name} should not receive ${key} automatically`
      );
    }
  }

  const adminOversight = makeUser({
    id: 'admin-1',
    roleName: 'ADMIN',
    isAdmin: true,
    permissions: DEFAULT_ADMIN_PERMISSION_KEYS,
  });
  assert.equal(hasPermission(adminOversight, 'hr.onboarding.manage'), false);
  assert.equal(hasPermission(adminOversight, 'hr.training.assign'), false);
  assert.equal(resolveHrAuthorizationForUser(adminOversight, 'default').authorized, true);
  const regularEmployee = makeUser({ id: 'emp-2', roleName: 'EMPLOYEE', isAdmin: false });
  assert.equal(resolveHrAuthorizationForUser(regularEmployee, 'default').authorized, false);

  const hrOnboardingUser = makeUser({
    id: 'hr-onb',
    permissions: ['hr.view', 'hr.onboarding.view', 'hr.onboarding.assign'],
  });
  const decision = resolveHrAuthorizationForUser(hrOnboardingUser, 'default');
  assert.equal(decision.authorized, true);
  if (decision.authorized) {
    const ctx = buildHrAccessContext(
      hrOnboardingUser,
      decision.grantedPermissions,
      'default',
      'Main'
    );
    assert.equal(ctx.canViewOnboarding, true);
    assert.equal(ctx.canAssignOnboarding, true);
    assert.equal(ctx.canManageOnboarding, false);
    assert.equal(ctx.canCompleteOnboarding, false);
    assert.equal(ctx.canViewTraining, false);
  }

  // Workspace isolation
  assert.equal(
    resolveHrAuthorizationForUser(hrOnboardingUser, 'other-ws').authorized,
    false
  );

  // Route gating
  assert.equal(
    isRouteAllowedForUser('/hr/onboarding/templates', {
      permissions: ['hr.view', 'hr.onboarding.view'],
      systemRole: 'EMPLOYEE',
    }),
    true
  );
  assert.equal(
    isRouteAllowedForUser('/hr/training/courses', {
      permissions: ['hr.view'],
      systemRole: 'EMPLOYEE',
    }),
    false
  );
  assert.equal(
    isRouteAllowedForUser('/dashboard/my-onboarding', {
      permissions: ['projects.view'],
      systemRole: 'EMPLOYEE',
    }),
    true
  );
  assert.equal(
    isRouteAllowedForUser('/dashboard/my-training', {
      permissions: ['projects.view'],
      systemRole: 'EMPLOYEE',
    }),
    true
  );
  assert.ok(HR_ROUTES.some((r) => r.href === '/hr/onboarding'));
  assert.ok(HR_ROUTES.some((r) => r.href === '/hr/training'));
});

test('Self-service onboarding & training guards restrict employees from HR/Manager tasks and cross-user edits', () => {
  // Own EMPLOYEE item succeeds
  assert.doesNotThrow(() =>
    assertSelfOnboardingItemEditable('emp-1', 'emp-1', 'EMPLOYEE')
  );

  // Cannot complete HR, MANAGER, or IT items
  for (const restrictedOwner of ['HR', 'MANAGER', 'IT']) {
    assert.throws(
      () => assertSelfOnboardingItemEditable('emp-1', 'emp-1', restrictedOwner),
      (err: unknown) =>
        err instanceof Error &&
        err.name === 'AuthError' &&
        (err as { status?: number }).status === 403
    );
  }

  // Cannot complete another employee's item even if ownerType is EMPLOYEE
  assert.throws(
    () => assertSelfOnboardingItemEditable('emp-2', 'emp-1', 'EMPLOYEE'),
    (err: unknown) =>
      err instanceof Error &&
      err.name === 'AuthError' &&
      (err as { status?: number }).status === 403
  );

  // Training ownership guard
  assert.doesNotThrow(() => assertSelfTrainingAccess('emp-1', 'emp-1'));
  assert.throws(
    () => assertSelfTrainingAccess('emp-2', 'emp-1'),
    (err: unknown) =>
      err instanceof Error &&
      err.name === 'AuthError' &&
      (err as { status?: number }).status === 403
  );
});

test('Default onboarding checklist covers all 4 phases (22 items), 5 templates, due dates, progress & readiness', () => {
  assert.equal(DEFAULT_ONBOARDING_TEMPLATE_PRESETS.length, 5);
  assert.equal(DEFAULT_ONBOARDING_CHECKLIST_ITEMS.length, 22);
  for (const phase of ['BEFORE_JOINING', 'FIRST_DAY', 'FIRST_WEEK', 'FIRST_MONTH']) {
    assert.ok(
      DEFAULT_ONBOARDING_CHECKLIST_ITEMS.some((i) => i.phase === phase),
      `Missing phase ${phase}`
    );
  }

  // Due dates calculated cleanly around joining date
  assert.equal(computeOffsetDateYmd('2026-06-01', -7), '2026-05-25');
  assert.equal(computeOffsetDateYmd('2026-06-01', 0), '2026-06-01');
  assert.equal(computeOffsetDateYmd('2026-06-01', 30), '2026-07-01');

  // Progress calculation counts COMPLETED and SKIPPED cleanly
  assert.equal(computeOnboardingProgressPct([]), 0);
  assert.equal(
    computeOnboardingProgressPct([
      { status: 'COMPLETED' },
      { status: 'SKIPPED' },
      { status: 'IN_PROGRESS' },
      { status: 'PENDING' },
    ]),
    50
  );
  assert.equal(
    computeOnboardingProgressPct([
      { status: 'COMPLETED' },
      { status: 'COMPLETED' },
    ]),
    100
  );

  // Completion readiness requires mandatory items & policy acknowledgement
  const blocked = evaluateOnboardingCompletionReadiness({
    items: [
      { isMandatory: true, status: 'PENDING' },
      { isMandatory: false, status: 'PENDING' },
    ],
    policyAcknowledged: false,
  });
  assert.equal(blocked.ready, false);
  assert.equal(blocked.remainingMandatory, 1);
  assert.equal(blocked.missingPolicyAck, true);
  assert.equal(blocked.blockers.length, 2);

  const ready = evaluateOnboardingCompletionReadiness({
    items: [
      { isMandatory: true, status: 'COMPLETED' },
      { isMandatory: false, status: 'PENDING' },
    ],
    policyAcknowledged: true,
  });
  assert.equal(ready.ready, true);
  assert.equal(ready.blockers.length, 0);
});

test('Training scoring, certificate renewal expiry, and overdue calculations behave deterministically', () => {
  assert.deepEqual(evaluateAssessmentResult(75, 70), { passed: true });
  assert.deepEqual(evaluateAssessmentResult(70, 70), { passed: true });
  assert.deepEqual(evaluateAssessmentResult(69, 70), { passed: false });
  assert.deepEqual(evaluateAssessmentResult(70, null), { passed: true });

  const issued = new Date('2026-01-15T10:00:00.000Z');
  assert.equal(computeCertificateExpiryYmd(issued, 365), '2027-01-15');
  assert.equal(computeCertificateExpiryYmd(issued, null), null);

  assert.equal(isAssignmentOverdue('2026-12-01', 'IN_PROGRESS', '2026-12-04'), true);
  assert.equal(isAssignmentOverdue('2026-12-01', 'COMPLETED', '2026-12-04'), false);
  assert.equal(isAssignmentOverdue('2026-12-10', 'NOT_STARTED', '2026-12-04'), false);
  assert.equal(isAssignmentOverdue(null, 'NOT_STARTED', '2026-12-04'), false);
});

test('Phase 4 Zod schemas validate templates, assignments, courses, assessments, and reviews', () => {
  assert.equal(
    createOnboardingTemplateSchema.safeParse({
      name: 'QA Engineer Onboarding',
      items: [
        {
          phase: 'FIRST_WEEK',
          title: 'Playwright automation overview',
          ownerType: 'MANAGER',
          dueDaysOffset: 3,
          isMandatory: true,
          requiresDocument: false,
        },
      ],
    }).success,
    true
  );
  assert.equal(
    updateOnboardingTemplateSchema.safeParse({
      templateId: 'tpl-1',
      name: 'Updated Template',
      items: [
        {
          phase: 'FIRST_DAY',
          title: 'Security setup',
          ownerType: 'IT',
          dueDaysOffset: 0,
        },
      ],
    }).success,
    true
  );
  assert.equal(
    assignEmployeeOnboardingSchema.safeParse({
      employeeId: 'emp-1',
      joiningDate: '2026-12-15',
    }).success,
    true
  );
  assert.equal(
    assignEmployeeOnboardingSchema.safeParse({
      employeeId: 'emp-1',
      joiningDate: '15-12-2026',
    }).success,
    false
  );
  assert.equal(
    updateOnboardingItemSchema.safeParse({ itemId: 'item-1', status: 'COMPLETED' })
      .success,
    true
  );
  assert.equal(
    updateOnboardingRecordStatusSchema.safeParse({
      onboardingId: 'onb-1',
      status: 'ON_HOLD',
      holdReason: 'Joining delayed',
    }).success,
    true
  );
  assert.equal(
    selfCompleteOnboardingItemSchema.safeParse({
      itemId: 'item-1',
      status: 'COMPLETED',
    }).success,
    true
  );
  assert.equal(
    acknowledgePolicySchema.safeParse({ onboardingId: 'onb-1' }).success,
    true
  );

  assert.equal(
    createTrainingCourseSchema.safeParse({
      title: 'OWASP Secure Coding',
      category: 'Security & Privacy',
      materialUrl: 'https://docs.internal.local/owasp',
      estimatedMinutes: 45,
      isMandatory: true,
      hasAssessment: true,
      passingScore: 80,
      renewalDays: 365,
    }).success,
    true
  );
  assert.equal(
    createTrainingCourseSchema.safeParse({
      title: 'Bad URL Course',
      materialUrl: 'javascript:alert(1)',
    }).success,
    false
  );
  assert.equal(
    updateTrainingCourseSchema.safeParse({
      courseId: 'course-1',
      title: 'Updated Course',
    }).success,
    true
  );
  assert.equal(
    assignTrainingSchema.safeParse({
      courseId: 'course-1',
      targetScope: 'DEPARTMENT',
      departmentId: 'dept-1',
      dueDate: '2026-12-20',
    }).success,
    true
  );
  assert.equal(
    updateTrainingProgressSchema.safeParse({
      assignmentId: 'asg-1',
      progressPct: 75,
    }).success,
    true
  );
  assert.equal(
    submitTrainingAssessmentSchema.safeParse({
      assignmentId: 'asg-1',
      score: 90,
    }).success,
    true
  );
  assert.equal(
    reviewTrainingCompletionSchema.safeParse({
      assignmentId: 'asg-1',
      status: 'COMPLETED',
      score: 95,
    }).success,
    true
  );
});

test('Architectural invariants: transactional employee creation integration, notification deduplication, vault reuse & audit logs hold', () => {
  const onboardingSvc = fs.readFileSync(
    path.join(ROOT, 'features/hr/services/onboarding.service.ts'),
    'utf8'
  );
  const trainingSvc = fs.readFileSync(
    path.join(ROOT, 'features/hr/services/training.service.ts'),
    'utf8'
  );
  const teamServiceSrc = fs.readFileSync(
    path.join(ROOT, 'features/team/services/team.service.ts'),
    'utf8'
  );
  const teamRepoSrc = fs.readFileSync(
    path.join(ROOT, 'features/team/repositories/team.repository.ts'),
    'utf8'
  );

  // Deduplicated notification helper checks existing unread or same-day notifications
  assert.ok(onboardingSvc.includes('createDeduplicatedNotification'));
  assert.ok(onboardingSvc.includes('OR: [{ read: false }, { createdAt: { gte: startOfDay } }]'));
  assert.ok(trainingSvc.includes('cutoff24h'));

  // Employee creation does not auto-mark COMPLETED and wraps template assignment in $transaction
  assert.ok(teamServiceSrc.includes('initiateOnboardingInsideTransaction'));
  assert.ok(teamServiceSrc.includes("onboardingStatus") && !teamServiceSrc.includes("onboardingStatus: 'COMPLETED'"));
  assert.ok(teamRepoSrc.includes('prisma.$transaction'));

  // Training & onboarding preserve historical data (never cascade delete completed user training on offboard)
  assert.ok(trainingSvc.includes('employee.status === \'ACTIVE\'') || trainingSvc.includes("status: 'ACTIVE'"));
  assert.ok(onboardingSvc.includes("from './employee-document.service'"));
  assert.ok(trainingSvc.includes("from './employee-document.service'"));

  // Audit logs present across onboarding & training lifecycle
  for (const actionName of [
    'ONBOARDING_TEMPLATE_CREATED',
    'ONBOARDING_TEMPLATE_UPDATED',
    'ONBOARDING_TEMPLATE_DUPLICATED',
    'ONBOARDING_ASSIGNED',
    'ONBOARDING_ITEM_UPDATED',
    'ONBOARDING_SELF_ITEM_UPDATED',
    'ONBOARDING_POLICY_ACKNOWLEDGED',
    'ONBOARDING_COMPLETED',
  ]) {
    assert.ok(onboardingSvc.includes(actionName), `Missing audit action ${actionName}`);
  }

  for (const actionName of [
    'TRAINING_COURSE_CREATED',
    'TRAINING_COURSE_UPDATED',
    'TRAINING_ASSIGNED',
    'TRAINING_COMPLETED',
    'TRAINING_ASSESSMENT_PASSED',
    'TRAINING_ASSESSMENT_FAILED',
    'TRAINING_CERTIFICATE_ISSUED',
    'HR_REMINDERS_DISPATCHED',
  ]) {
    assert.ok(trainingSvc.includes(actionName), `Missing audit action ${actionName}`);
  }

  // Verify all required App Router pages exist
  for (const relPath of [
    'app/hr/onboarding/page.tsx',
    'app/hr/onboarding/templates/page.tsx',
    'app/hr/onboarding/[id]/page.tsx',
    'app/dashboard/my-onboarding/page.tsx',
    'app/hr/training/page.tsx',
    'app/hr/training/courses/page.tsx',
    'app/hr/training/assignments/page.tsx',
    'app/hr/training/[id]/page.tsx',
    'app/dashboard/my-training/page.tsx',
  ]) {
    assert.equal(
      fs.existsSync(path.join(ROOT, relPath)),
      true,
      `Missing route file ${relPath}`
    );
  }
});
