import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  createSessionToken,
  verifySessionToken,
} from '../../../lib/session';
import {
  hasPermission,
  isSessionStateValid,
  isUserAssignable,
  type AuthUser,
} from '../../../lib/rbac';
import {
  ALL_PERMISSION_KEYS,
  DEFAULT_ADMIN_PERMISSION_KEYS,
  HR_PERMISSION_KEYS,
  SYSTEM_ROLE_SPECS,
} from '../../../lib/permissions-catalog';
import { createTeamMemberSchema, updateTeamMemberSchema } from '../../team/schemas/team.schemas';
import { resolveHrAuthorizationForUser } from '../lib/authorization';
import {
  createDepartmentSchema,
  deleteDepartmentSchema,
  createTeamSchema,
  updateTeamSchema,
  deleteTeamSchema,
  employeeDirectoryQuerySchema,
  updateEmployeeLifecycleSchema,
  deactivateEmployeeSchema,
  softDeleteEmployeeSchema,
  restoreEmployeeSchema,
  updateHrSettingsSchema,
} from '../schemas/hr.schemas';
import { checkDepartmentDeletionSafety } from '../services/department.service';
import { validateTeamLeadCandidate } from '../services/team.service';
import { buildEmployeeDirectoryWhere } from '../services/employee-directory.service';

const ROOT = process.cwd();

function makeAuthUser(overrides: Partial<AuthUser> = {}): AuthUser {
  return {
    id: 'user-1',
    workspaceId: 'default',
    name: 'Test User',
    email: 'user@arthovista.com',
    loginRole: 'IT',
    roleTitle: 'Engineer',
    roleId: 'role-emp',
    roleName: 'EMPLOYEE',
    isAdmin: false,
    isSystemRole: true,
    departmentId: 'dept-it',
    departmentName: 'IT',
    teamId: null,
    managerId: null,
    teamLeadId: null,
    employeeCode: 'AV-EMP-001',
    employmentType: 'FULL_TIME',
    phone: '',
    onboardingStatus: 'COMPLETED',
    offboardedAt: null,
    deletedAt: null,
    tokenVersion: 1,
    status: 'ACTIVE',
    availability: 'Available',
    avatarColor: '#635BDB',
    initials: 'TU',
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

test('Department CRUD schemas, deletion safety, and dynamic non-hardcoded department names work', () => {
  assert.equal(
    createDepartmentSchema.safeParse({
      name: 'People & Culture',
      description: 'HR operations',
      isActive: true,
    }).success,
    true
  );
  assert.equal(createDepartmentSchema.safeParse({ name: 'A' }).success, false);
  assert.equal(deleteDepartmentSchema.safeParse({ id: 'dept-1' }).success, true);

  // Hardcoded department enum was removed from team.schemas.ts
  assert.equal(
    createTeamMemberSchema.safeParse({
      name: 'Meera Nair',
      email: 'meera@arthovista.com',
      roleTitle: 'HR Generalist',
      department: 'People & Culture',
    }).success,
    true
  );
  assert.equal(
    updateTeamMemberSchema.safeParse({
      department: 'Legal & Compliance',
      employmentType: 'CONTRACT',
      employeeCode: 'AV-EMP-099',
    }).success,
    true
  );

  // Unsafe department deletion blocked when users/teams/projects exist without reassignment
  const blocked = checkDepartmentDeletionSafety({
    employeeCount: 3,
    teamCount: 1,
    projectCount: 0,
    reassignDepartmentId: null,
  });
  assert.equal(blocked.safe, false);

  const safeWithReassign = checkDepartmentDeletionSafety({
    employeeCount: 3,
    teamCount: 1,
    projectCount: 2,
    reassignDepartmentId: 'dept-target',
  });
  assert.equal(safeWithReassign.safe, true);

  const safeEmpty = checkDepartmentDeletionSafety({
    employeeCount: 0,
    teamCount: 0,
    projectCount: 0,
  });
  assert.equal(safeEmpty.safe, true);
});

test('Team CRUD schemas and lead validation reject inactive, soft-deleted, wrong-department, or cross-team leads', () => {
  assert.equal(
    createTeamSchema.safeParse({
      name: 'Core APIs',
      departmentId: 'dept-eng',
      leadId: 'lead-1',
    }).success,
    true
  );
  assert.equal(updateTeamSchema.safeParse({ id: 'team-1', isActive: false }).success, true);
  assert.equal(deleteTeamSchema.safeParse({ id: 'team-1', reassignToTeamId: 'team-2' }).success, true);

  // Valid active lead in same department & unassigned
  assert.equal(
    validateTeamLeadCandidate(
      {
        id: 'u1',
        workspaceId: 'default',
        departmentId: 'dept-1',
        teamId: null,
        status: 'ACTIVE',
        deletedAt: null,
      },
      'default',
      'dept-1',
      null
    ).valid,
    true
  );

  // Reject inactive lead
  assert.equal(
    validateTeamLeadCandidate(
      {
        id: 'u2',
        workspaceId: 'default',
        departmentId: 'dept-1',
        teamId: null,
        status: 'INACTIVE',
        deletedAt: null,
      },
      'default',
      'dept-1',
      null
    ).valid,
    false
  );

  // Reject soft-deleted lead
  assert.equal(
    validateTeamLeadCandidate(
      {
        id: 'u3',
        workspaceId: 'default',
        departmentId: 'dept-1',
        teamId: null,
        status: 'ACTIVE',
        deletedAt: new Date(),
      },
      'default',
      'dept-1',
      null
    ).valid,
    false
  );

  // Reject mismatched department
  assert.equal(
    validateTeamLeadCandidate(
      {
        id: 'u4',
        workspaceId: 'default',
        departmentId: 'dept-other',
        teamId: null,
        status: 'ACTIVE',
        deletedAt: null,
      },
      'default',
      'dept-1',
      null
    ).valid,
    false
  );

  // Reject cross-team conflict while updating
  assert.equal(
    validateTeamLeadCandidate(
      {
        id: 'u5',
        workspaceId: 'default',
        departmentId: 'dept-1',
        teamId: 'team-other',
        status: 'ACTIVE',
        deletedAt: null,
      },
      'default',
      'dept-1',
      'team-current'
    ).valid,
    false
  );

  // Workspace isolation on team lead
  assert.equal(
    validateTeamLeadCandidate(
      {
        id: 'u6',
        workspaceId: 'other-ws',
        departmentId: 'dept-1',
        teamId: null,
        status: 'ACTIVE',
        deletedAt: null,
      },
      'default',
      'dept-1',
      null
    ).valid,
    false
  );
});

test('Employee directory query validation, pagination, filtering, and lifecycle schemas enforce constraints', () => {
  const parsed = employeeDirectoryQuerySchema.parse({
    search: 'Riya',
    departmentId: 'dept-1',
    teamId: 'team-1',
    roleId: 'role-1',
    status: 'ACTIVE',
    employmentType: 'FULL_TIME',
    page: '2',
    pageSize: '20',
  });
  assert.equal(parsed.page, 2);
  assert.equal(parsed.pageSize, 20);

  const whereActive = buildEmployeeDirectoryWhere('default', parsed);
  assert.equal(whereActive.workspaceId, 'default');
  assert.equal(whereActive.status, 'ACTIVE');
  assert.equal(whereActive.deletedAt, null);
  assert.equal(whereActive.departmentId, 'dept-1');
  assert.equal(whereActive.teamId, 'team-1');
  assert.equal(whereActive.roleId, 'role-1');
  assert.equal(whereActive.employmentType, 'FULL_TIME');
  assert.ok(Array.isArray(whereActive.OR));

  const whereDeleted = buildEmployeeDirectoryWhere('ws-2', {
    status: 'DELETED',
  });
  assert.equal(whereDeleted.workspaceId, 'ws-2');
  assert.deepEqual(whereDeleted.deletedAt, { not: null });

  assert.equal(
    updateEmployeeLifecycleSchema.safeParse({
      userId: 'u1',
      employeeCode: 'AV-EMP-100',
      employmentType: 'INTERN',
      onboardingStatus: 'IN_PROGRESS',
    }).success,
    true
  );
  assert.equal(
    updateEmployeeLifecycleSchema.safeParse({
      userId: 'u1',
      employeeCode: 'invalid code!',
    }).success,
    false
  );
  assert.equal(deactivateEmployeeSchema.safeParse({ userId: 'u1' }).success, true);
  assert.equal(
    softDeleteEmployeeSchema.safeParse({
      userId: 'u1',
      reassignToUserId: 'u2',
    }).success,
    true
  );
  assert.equal(
    restoreEmployeeSchema.safeParse({ userId: 'u1', activateImmediately: false }).success,
    true
  );
  assert.equal(
    updateHrSettingsSchema.safeParse({
      hrEmployeeCodePrefix: 'AV-HR',
      hrDefaultEmploymentType: 'FULL_TIME',
      hrRequireReassignmentOnDeactivate: true,
    }).success,
    true
  );
});

test('Active user assignment guard blocks inactive and soft-deleted owners, project members, and task assignees', () => {
  assert.equal(
    isUserAssignable({ id: 'u1', status: 'ACTIVE', deletedAt: null }),
    true
  );
  assert.equal(
    isUserAssignable({ id: 'u2', status: 'INACTIVE', deletedAt: null }),
    false
  );
  assert.equal(
    isUserAssignable({ id: 'u3', status: 'ACTIVE', deletedAt: new Date() }),
    false
  );
  assert.equal(isUserAssignable(null), false);

  // Verify server validation enforces isUserAssignable for projects & tasks
  const projectsSrc = fs.readFileSync(
    path.join(ROOT, 'features/projects/services/project-validation.service.ts'),
    'utf8'
  );
  assert.equal(projectsSrc.includes('isUserAssignable'), true);
  assert.equal(projectsSrc.includes('findInactiveOrMissingUserError'), true);

  const tasksSrc = fs.readFileSync(
    path.join(ROOT, 'features/tasks/services/task-validation.service.ts'),
    'utf8'
  );
  assert.equal(tasksSrc.includes('isUserAssignable'), true);
});

test('Session tokenVersion issuance and cross-instance revocation reject stale tokens immediately', async () => {
  const tokenV2 = await createSessionToken('user-1', 2);
  const payload = await verifySessionToken(tokenV2);
  assert.ok(payload);
  assert.equal(payload.userId, 'user-1');
  assert.equal(payload.tokenVersion, 2);

  // Reject mismatched tokenVersion (simulating another instance reading incremented DB tokenVersion)
  assert.equal(
    isSessionStateValid(payload, {
      status: 'ACTIVE',
      deletedAt: null,
      tokenVersion: 3,
    }),
    false
  );

  // Reject INACTIVE user even if tokenVersion matches
  assert.equal(
    isSessionStateValid(payload, {
      status: 'INACTIVE',
      deletedAt: null,
      tokenVersion: 2,
    }),
    false
  );

  // Reject soft-deleted user
  assert.equal(
    isSessionStateValid(payload, {
      status: 'ACTIVE',
      deletedAt: new Date(),
      tokenVersion: 2,
    }),
    false
  );

  // Accept valid matching active state
  assert.equal(
    isSessionStateValid(payload, {
      status: 'ACTIVE',
      deletedAt: null,
      tokenVersion: 2,
    }),
    true
  );

  // Reject forged or legacy tokens lacking tokenVersion
  const legacyPayload = Buffer.from(
    JSON.stringify({ userId: 'user-1', exp: Math.floor(Date.now() / 1000) + 3600 })
  ).toString('base64url');
  assert.equal(await verifySessionToken(`${legacyPayload}.invalid`), null);
});

test('HR RBAC never auto-grants access to employees or all admins, and isolates workspaces', () => {
  // Catalog includes Phase 1 HR permissions but excludes them from ADMIN & system role defaults
  for (const key of HR_PERMISSION_KEYS) {
    assert.equal(ALL_PERMISSION_KEYS.includes(key), true);
    assert.equal(DEFAULT_ADMIN_PERMISSION_KEYS.includes(key), false);
  }
  for (const roleSpec of SYSTEM_ROLE_SPECS) {
    for (const hrKey of HR_PERMISSION_KEYS) {
      assert.equal(roleSpec.permissions.includes(hrKey), false);
    }
  }

  // Workspace ADMIN receives full HR Admin Oversight in their workspace (matching Finance)
  const adminWithOversight = makeAuthUser({
    id: 'admin-1',
    isAdmin: true,
    roleName: 'ADMIN',
    permissions: DEFAULT_ADMIN_PERMISSION_KEYS,
  });
  assert.equal(hasPermission(adminWithOversight, 'hr.view'), false);
  const adminDecision = resolveHrAuthorizationForUser(adminWithOversight, 'default');
  assert.equal(adminDecision.authorized, true);
  assert.equal(resolveHrAuthorizationForUser(adminWithOversight, 'other-workspace').authorized, false);

  // An EMPLOYEE without hr.* is denied
  const regularEmployee = makeAuthUser({ id: 'emp-1', roleName: 'EMPLOYEE' });
  assert.equal(hasPermission(regularEmployee, 'hr.view'), false);
  assert.equal(resolveHrAuthorizationForUser(regularEmployee, 'default').authorized, false);

  // A custom HR role explicitly granted hr.* receives scoped access in its workspace only
  const hrSpecialist = makeAuthUser({
    id: 'hr-1',
    roleName: 'HR_SPECIALIST',
    permissions: ['hr.view', 'hr.manage_departments', 'hr.manage_teams'],
  });
  assert.equal(hasPermission(hrSpecialist, 'hr.view'), true);
  assert.equal(hasPermission(hrSpecialist, 'hr.manage_employees'), false);

  const allowedSameWs = resolveHrAuthorizationForUser(hrSpecialist, 'default');
  assert.equal(allowedSameWs.authorized, true);

  const deniedOtherWs = resolveHrAuthorizationForUser(hrSpecialist, 'other-workspace');
  assert.equal(deniedOtherWs.authorized, false);
  if (!deniedOtherWs.authorized) {
    assert.equal(deniedOtherWs.reason, 'WORKSPACE_MISMATCH');
  }
});

test('Audit logging actions cover HR lifecycle events without logging sensitive credentials', () => {
  const filesToInspect = [
    'features/hr/services/department.service.ts',
    'features/hr/services/team.service.ts',
    'features/hr/services/employee-lifecycle.service.ts',
    'features/hr/services/hr-settings.service.ts',
  ];

  const expectedActions = [
    'DEPARTMENT_CREATED',
    'DEPARTMENT_UPDATED',
    'DEPARTMENT_ACTIVATED',
    'DEPARTMENT_DEACTIVATED',
    'DEPARTMENT_DELETED',
    'TEAM_CREATED',
    'TEAM_UPDATED',
    'TEAM_ACTIVATED',
    'TEAM_DEACTIVATED',
    'TEAM_DELETED',
    'USER_HR_UPDATED',
    'USER_DEACTIVATED',
    'USER_ACTIVATED',
    'USER_SOFT_DELETED',
    'USER_RESTORED',
    'USER_REASSIGNED',
    'USER_SESSIONS_REVOKED',
    'HR_SETTINGS_UPDATED',
  ];

  const combined = filesToInspect
    .map((rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8'))
    .join('\n');

  for (const action of expectedActions) {
    assert.equal(
      combined.includes(action),
      true,
      `Missing expected audit action ${action}`
    );
  }

  // Ensure no passwordHash or session token values are logged in audit metadata
  assert.equal(combined.includes('passwordHash'), false);
  assert.equal(combined.includes('arthovista_session'), false);
});
