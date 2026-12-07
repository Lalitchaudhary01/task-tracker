import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  buildCsvDocument,
  buildSafeCsv,
  escapeCsvCell,
  triggerBrowserCsvDownload,
  triggerBrowserFileDownload,
} from '../utils';
import {
  buildProjectScopeWhere,
  buildTaskScopeWhere,
  canAccessProject,
  canAccessTask,
  canCreateSelfAssignedTask,
  canDeleteOwnedTask,
  canEditTaskDetails,
  isSelfAssignedTask as isServerSelfAssignedTask,
  type AuthUser,
} from '../rbac';
import {
  canDeleteTaskItem,
  canEditTaskItem,
  isSelfAssignedTask as isClientSelfAssignedTask,
} from '../auth-client';
import {
  loginInputSchema,
  registerAdminInputSchema,
  registerDepartmentUserSchema,
} from '../../features/auth/schemas/auth.schemas';
import {
  checkLoginThrottle,
  clearLoginThrottle,
  recordLoginFailure,
  resetInMemoryLoginThrottleForTests,
} from '../../features/auth/lib/rate-limit';
import {
  createTeamMemberSchema,
  updateTeamMemberSchema,
} from '../../features/team/schemas/team.schemas';
import {
  createRoleSchema,
  updateRolePermissionsSchema,
} from '../../features/roles/schemas/roles.schemas';
import {
  addProjectMemberSchema,
  createProjectSchema,
  updateProjectSchema,
} from '../../features/projects/schemas/projects.schemas';
import {
  addTaskAttachmentSchema,
  addTaskCommentReplySchema,
  addTaskCommentSchema,
  carryForwardTasksSchema,
  createNoteSchema,
  createTaskSchema,
  myDaySummaryQuerySchema,
  updateNoteSchema,
  updateTaskSchema,
  updateTaskStatusSchema,
} from '../../features/tasks/schemas/tasks.schemas';
import {
  notificationIdSchema,
  updateMyProfileSchema,
  updateWorkspaceSettingsSchema,
} from '../../features/providers/schemas/workspace.schemas';
import { PaginationBar } from '../../components/common/PaginationBar';
import {
  sanitizeAuditString,
  sanitizeSharedAuditMetadata,
} from '../audit-sanitize';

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

test('CSV formula-injection escaping, buildSafeCsv, and shared browser download helpers work', () => {
  assert.equal(escapeCsvCell('=CMD("calc")'), `"'=CMD(""calc"")"`);
  assert.equal(escapeCsvCell('+1+1'), `"'+1+1"`);
  assert.equal(escapeCsvCell('-SUM(A1)'), `"'-SUM(A1)"`);
  assert.equal(escapeCsvCell('@IMPORTXML'), `"'@IMPORTXML"`);
  assert.equal(escapeCsvCell('  =2+2'), `"'  =2+2"`);
  assert.equal(escapeCsvCell('\r=1'), `"'\r=1"`);
  assert.equal(escapeCsvCell('\t=1'), `"'\\t=1"`.replace('\\t', '\t'));
  assert.equal(escapeCsvCell('Normal "Title"'), `"Normal ""Title"""`);

  const doc = buildSafeCsv(['Code', 'Title'], [['AV-1', '=1+1']]);
  assert.equal(doc, buildCsvDocument(['Code', 'Title'], [['AV-1', '=1+1']]));
  assert.equal(doc, '"Code","Title"\r\n"AV-1","\'=1+1"');

  assert.equal(typeof triggerBrowserFileDownload, 'function');
  assert.equal(typeof triggerBrowserCsvDownload, 'function');
  assert.equal(typeof PaginationBar, 'function');
});

test('Authentication Zod schemas validate login, first admin, and department registration', () => {
  assert.equal(
    loginInputSchema.safeParse({ email: 'not-an-email', password: 'secret' }).success,
    false
  );
  const parsedLogin = loginInputSchema.safeParse({
    email: '  ADMIN@ArthoVista.com ',
    password: 'secret',
    role: 'Admin',
  });
  assert.equal(parsedLogin.success, true);
  if (parsedLogin.success) {
    assert.equal(parsedLogin.data.email, 'admin@arthovista.com');
  }

  assert.equal(
    registerAdminInputSchema.safeParse({
      name: 'Admin',
      email: 'admin@arthovista.com',
      password: '123',
    }).success,
    false
  );

  assert.equal(
    registerDepartmentUserSchema.safeParse({
      name: 'Priya',
      email: 'priya@arthovista.com',
      password: 'password123',
      loginRole: 'Admin',
    }).success,
    false
  );
  assert.equal(
    registerDepartmentUserSchema.safeParse({
      name: 'Priya',
      email: 'priya@arthovista.com',
      password: 'password123',
      loginRole: 'Finance',
    }).success,
    true
  );
});

test('Login throttle enforces rate limits per identifier/context and clears on success', async () => {
  resetInMemoryLoginThrottleForTests();
  const email = 'target@arthovista.com';
  const fp = 'fp-test-1';

  const initial = await checkLoginThrottle(email, fp);
  assert.equal(initial.allowed, true);
  assert.equal(initial.backend, 'memory');

  for (let i = 0; i < 8; i++) {
    await recordLoginFailure(email, fp);
  }
  const blocked = await checkLoginThrottle(email, fp);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSeconds > 0);

  // Other accounts on another fingerprint remain unaffected
  const other = await checkLoginThrottle('other@arthovista.com', 'fp-test-2');
  assert.equal(other.allowed, true);

  // Clearing after successful login restores access
  await clearLoginThrottle(email, fp);
  const restored = await checkLoginThrottle(email, fp);
  assert.equal(restored.allowed, true);
});

test('Legacy workspace Server Action Zod schemas validate tasks, notes, projects, roles, team, and profile', () => {
  assert.equal(
    createTeamMemberSchema.safeParse({
      name: 'User',
      email: 'user@arthovista.com',
      roleTitle: 'Engineer',
    }).success,
    true
  );
  assert.equal(
    updateTeamMemberSchema.safeParse({ status: 'ACTIVE', password: '' }).success,
    true
  );
  assert.equal(
    updateTeamMemberSchema.safeParse({ password: 'short' }).success,
    false
  );

  assert.equal(createRoleSchema.safeParse({ name: 'A' }).success, false);
  assert.equal(createRoleSchema.safeParse({ name: 'SENIOR_AUDITOR' }).success, true);
  assert.equal(
    updateRolePermissionsSchema.safeParse({
      roleId: 'r1',
      permissions: ['tasks.view'],
    }).success,
    true
  );

  assert.equal(
    createProjectSchema.safeParse({
      name: 'Tax Audit 2026',
      code: 'TAX26',
      description: 'Scope',
      ownerId: 'u1',
      memberIds: ['u1'],
      startDate: '2026-12-01',
      deadline: '2026-12-31',
      status: 'Active',
    }).success,
    true
  );
  assert.equal(updateProjectSchema.safeParse({ status: 'INVALID' }).success, false);
  assert.equal(
    addProjectMemberSchema.safeParse({ projectId: 'p1', userId: 'u2' }).success,
    true
  );

  assert.equal(
    createTaskSchema.safeParse({
      title: 'Review filings',
      description: '',
      projectId: 'p1',
      assigneeId: 'u1',
      priority: 'High',
      status: 'In Progress',
      startDate: '2026-12-01',
      dueDate: '2026-12-10',
      attachments: [],
    }).success,
    true
  );
  assert.equal(updateTaskSchema.safeParse({ priority: 'Urgent' }).success, true);
  assert.equal(
    updateTaskStatusSchema.safeParse({ taskId: 't1', status: 'Completed' }).success,
    true
  );
  assert.equal(
    addTaskCommentSchema.safeParse({ taskId: 't1', content: '   ' }).success,
    false
  );
  assert.equal(
    addTaskCommentReplySchema.safeParse({
      taskId: 't1',
      commentId: 'c1',
      content: 'Done',
    }).success,
    true
  );
  assert.equal(
    addTaskAttachmentSchema.safeParse({
      taskId: 't1',
      name: 'report.pdf',
      size: '12 KB',
      type: 'application/pdf',
    }).success,
    true
  );

  assert.equal(createNoteSchema.safeParse({ title: 'Memo', content: 'Body' }).success, true);
  assert.equal(updateNoteSchema.safeParse({ pinned: true }).success, true);
  assert.equal(notificationIdSchema.safeParse('').success, false);
  assert.equal(
    updateWorkspaceSettingsSchema.safeParse({ defaultTaskView: 'kanban' }).success,
    true
  );
  assert.equal(updateMyProfileSchema.safeParse({ newPassword: '123' }).success, false);
  assert.equal(updateMyProfileSchema.safeParse({ newPassword: '' }).success, true);
});

test('Workspace authorization rules and Prisma scope filters behave consistently for all roles', () => {
  const admin = makeAuthUser({ id: 'admin-1', isAdmin: true, roleName: 'ADMIN', permissions: [] });
  const owner = makeAuthUser({ id: 'owner-1', roleName: 'TEAM_LEAD', ownedProjectIds: new Set(['p1']) });
  const member = makeAuthUser({ id: 'member-1', roleName: 'TEAM_LEAD', memberProjectIds: new Set(['p1']) });
  const teamLead = makeAuthUser({
    id: 'tl-1',
    roleName: 'TEAM_LEAD',
    directLeadReportIds: new Set(['emp-1']),
  });
  const manager = makeAuthUser({
    id: 'mgr-1',
    roleName: 'MANAGER',
    departmentId: 'dept-fin',
    directManagerReportIds: new Set(['tl-1']),
  });
  const assignee = makeAuthUser({ id: 'emp-1', roleName: 'EMPLOYEE', assignedTaskProjectIds: new Set(['p1']) });
  const assigner = makeAuthUser({ id: 'emp-2', roleName: 'EMPLOYEE' });
  const viewer = makeAuthUser({ id: 'vw-1', roleName: 'VIEWER', memberProjectIds: new Set(['p1']) });

  const projectScopeTarget = {
    id: 'p1',
    ownerId: 'owner-1',
    departmentId: 'dept-fin',
    memberIds: ['member-1', 'vw-1'],
  };
  const taskInP1 = {
    id: 't1',
    projectId: 'p1',
    assigneeId: 'emp-1',
    assignedById: 'emp-2',
  };
  const unrelatedTask = {
    id: 't2',
    projectId: 'p-other',
    assigneeId: 'stranger',
    assignedById: 'other-mgr',
  };
  const unrelatedProject = {
    id: 'p-other',
    ownerId: 'other',
    departmentId: 'dept-ops',
    memberIds: [],
  };

  // Admin
  assert.deepEqual(buildProjectScopeWhere(admin), {});
  assert.deepEqual(buildTaskScopeWhere(admin), {});
  assert.equal(canAccessProject(admin, unrelatedProject), true);
  assert.equal(canAccessTask(admin, unrelatedTask, unrelatedProject), true);

  // Project owner & member
  assert.equal(canAccessProject(owner, projectScopeTarget), true);
  assert.equal(canAccessProject(member, projectScopeTarget), true);
  assert.equal(canAccessTask(owner, taskInP1, projectScopeTarget), true);
  assert.equal(canAccessTask(member, taskInP1, projectScopeTarget), true);

  // Manager (same dept + direct reports)
  assert.equal(canAccessProject(manager, projectScopeTarget), true);
  assert.equal(canAccessProject(manager, unrelatedProject), false);
  const mgrTaskWhere = buildTaskScopeWhere(manager);
  assert.ok(Array.isArray(mgrTaskWhere.OR));

  // Team Lead (direct lead report)
  assert.equal(canAccessTask(teamLead, taskInP1, projectScopeTarget), true);
  assert.equal(canAccessTask(teamLead, unrelatedTask, unrelatedProject), false);
  assert.ok(Array.isArray(buildTaskScopeWhere(teamLead).OR));

  // Employee assignee & assigner
  assert.equal(canAccessTask(assignee, taskInP1, projectScopeTarget), true);
  assert.equal(canAccessTask(assigner, taskInP1, projectScopeTarget), true);
  assert.equal(canAccessTask(assignee, unrelatedTask, unrelatedProject), false);

  // Viewer (read-only project member scope)
  assert.equal(canAccessProject(viewer, projectScopeTarget), true);
  assert.equal(canAccessTask(viewer, taskInP1, projectScopeTarget), true);
  assert.equal(canAccessTask(viewer, unrelatedTask, unrelatedProject), false);
});

test('Dead code removal, centralized downloaders, lazy loading, and safe boundaries hold', () => {
  assert.equal(
    fs.existsSync(path.join(ROOT, 'features/passwords/services/vault.service.ts')),
    false
  );
  const teamService = fs.readFileSync(
    path.join(ROOT, 'features/team/services/team.service.ts'),
    'utf8'
  );
  assert.equal(teamService.includes('Welcome@123'), false);
  assert.equal(teamService.includes('randomBytes'), true);

  // Centralized createObjectURL & lazy loading checks
  const dashboardLayout = fs.readFileSync(
    path.join(ROOT, 'components/layout/DashboardLayout.tsx'),
    'utf8'
  );
  assert.equal(dashboardLayout.includes("import dynamic from 'next/dynamic'"), true);
  assert.equal(dashboardLayout.includes('OverlayLoadingFallback'), true);

  const errorState = fs.readFileSync(
    path.join(ROOT, 'components/common/RouteErrorState.tsx'),
    'utf8'
  );
  assert.equal(errorState.includes('error.message'), false);
});

test('Employee self-assigned task permissions allow own tasks while locking Admin-assigned task edits', () => {
  const admin = makeAuthUser({ id: 'admin-1', isAdmin: true, roleName: 'ADMIN', permissions: [] });
  const employee = makeAuthUser({
    id: 'emp-1',
    roleName: 'EMPLOYEE',
    permissions: ['projects.view', 'tasks.view', 'tasks.update_status'],
    assignedTaskProjectIds: new Set(['p1']),
  });
  const viewer = makeAuthUser({
    id: 'vw-1',
    roleName: 'VIEWER',
    permissions: ['projects.view', 'tasks.view'],
    memberProjectIds: new Set(['p1']),
  });

  const project = {
    id: 'p1',
    ownerId: 'admin-1',
    departmentId: 'dept-it',
    memberIds: ['vw-1'],
  };
  const selfTask = {
    id: 't-self',
    projectId: 'p1',
    assigneeId: 'emp-1',
    assignedById: 'emp-1',
  };
  const adminAssignedTask = {
    id: 't-admin',
    projectId: 'p1',
    assigneeId: 'emp-1',
    assignedById: 'admin-1',
  };

  // Server guards
  assert.equal(canCreateSelfAssignedTask(employee), true);
  assert.equal(canCreateSelfAssignedTask(viewer), false);
  assert.equal(isServerSelfAssignedTask(selfTask, 'emp-1'), true);
  assert.equal(isServerSelfAssignedTask(adminAssignedTask, 'emp-1'), false);

  assert.equal(canEditTaskDetails(employee, selfTask, project), true);
  assert.equal(canDeleteOwnedTask(employee, selfTask, project), true);
  assert.equal(canEditTaskDetails(employee, adminAssignedTask, project), false);
  assert.equal(canDeleteOwnedTask(employee, adminAssignedTask, project), false);
  assert.equal(canEditTaskDetails(admin, selfTask, project), true);
  assert.equal(canDeleteOwnedTask(admin, adminAssignedTask, project), true);

  // Client UI helpers
  const empClient = {
    id: 'emp-1',
    systemRole: 'EMPLOYEE' as const,
    isAdminRole: false,
    permissions: ['projects.view' as const, 'tasks.view' as const, 'tasks.update_status' as const],
  };
  assert.equal(isClientSelfAssignedTask(selfTask, 'emp-1'), true);
  assert.equal(canEditTaskItem(empClient, selfTask), true);
  assert.equal(canDeleteTaskItem(empClient, selfTask), true);
  assert.equal(canEditTaskItem(empClient, adminAssignedTask), false);
  assert.equal(canDeleteTaskItem(empClient, adminAssignedTask), false);

  // Explicit taskSource = ADMIN_ASSIGNED locks even when assigneeId === assignedById unless admin/edit-privileged
  const forcedAdminTask = { ...selfTask, taskSource: 'ADMIN_ASSIGNED' as const };
  assert.equal(isServerSelfAssignedTask(forcedAdminTask, 'emp-1'), false);
  assert.equal(canEditTaskDetails(employee, forcedAdminTask, project), false);

  // Carry-forward and My Day summary schemas
  assert.equal(
    carryForwardTasksSchema.safeParse({ taskIds: ['t1'], targetDate: '2026-12-04' }).success,
    true
  );
  assert.equal(
    carryForwardTasksSchema.safeParse({ taskIds: [], targetDate: '12/04/2026' }).success,
    false
  );
  assert.equal(
    myDaySummaryQuerySchema.safeParse({ date: '2026-12-03', employeeId: 'emp-1' }).success,
    true
  );
});

test('all "use server" modules export only async functions and TypeScript types', () => {
  const roots = ['features', 'lib', 'components', 'app'];
  const collectTs = (dir: string): string[] => {
    const abs = path.join(ROOT, dir);
    if (!fs.existsSync(abs)) return [];
    const out: string[] = [];
    for (const entry of fs.readdirSync(abs, { withFileTypes: true })) {
      const rel = path.join(dir, entry.name);
      if (entry.isDirectory()) out.push(...collectTs(rel));
      else if (/\.(ts|tsx)$/.test(entry.name)) out.push(rel);
    }
    return out;
  };
  for (const rel of roots.flatMap(collectTs)) {
    const content = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    if (!content.includes("'use server'") && !content.includes('"use server"')) continue;
    for (const line of content.split('\n')) {
      const trimmed = line.trim();
      assert.equal(
        /^export\s+(?!async\s+function|type\s+|interface\s+)/.test(trimmed),
        false,
        `Invalid non-async export in "use server" module ${rel}: ${trimmed}`
      );
    }
    assert.equal(/export\s*\{/.test(content), false, `Disallowed re-export block in ${rel}`);
  }
});

test('centralized audit metadata sanitizer strips forbidden keys, tokens, and PEM keys', () => {
  const sanitized = sanitizeSharedAuditMetadata({
    projectCode: 'AV-101',
    password: 'super-secret-password',
    nested: {
      api_key: 'rzp_live_secret',
      secretToken: 'tok_123',
      note: 'Header Bearer abc.def.ghi and Google ya29.test_token_val',
    },
    privateKeyPem: '-----BEGIN PRIVATE KEY-----\nMII\n-----END PRIVATE KEY-----',
  });

  assert.equal(sanitized.projectCode, 'AV-101');
  assert.equal('password' in sanitized, false);
  assert.equal('privateKeyPem' in sanitized, false);
  const nested = sanitized.nested as Record<string, unknown>;
  assert.equal('api_key' in nested, false);
  assert.equal('secretToken' in nested, false);
  assert.equal(
    String(nested.note).includes('abc.def.ghi') ||
      String(nested.note).includes('ya29.test_token_val'),
    false
  );
  assert.equal(
    sanitizeAuditString('Auth Bearer xyz123'),
    'Auth Bearer [REDACTED]'
  );

  const globalAuditSrc = fs.readFileSync(
    path.join(ROOT, 'lib/audit.ts'),
    'utf8'
  );
  assert.ok(globalAuditSrc.includes('sanitizeSharedAuditMetadata'));
});

test('workspace isolation, timeouts, request memoization, and lazy-loading optimizations hold', () => {
  const driveDocRoute = fs.readFileSync(
    path.join(ROOT, 'app/api/drive/documents/[id]/route.ts'),
    'utf8'
  );
  assert.ok(driveDocRoute.includes('doc.workspaceId !== user.workspaceId'));
  assert.equal(driveDocRoute.includes("doc.workspaceId !== 'default'"), false);

  for (const rel of [
    'lib/session.ts',
    'lib/rbac.ts',
    'features/hr/lib/authorization.ts',
    'features/finance/lib/authorization.ts',
    'features/drive-management/lib/authorization.ts',
  ]) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.ok(src.includes("from 'react'"), `Expected React import in ${rel}`);
    assert.ok(/\bcache\s*\(/.test(src), `Expected React.cache memoization in ${rel}`);
  }

  for (const rel of [
    'features/finance/services/email.service.ts',
    'features/finance/services/whatsapp.service.ts',
  ]) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.ok(
      src.includes('AbortSignal.timeout('),
      `Expected AbortSignal.timeout guard in ${rel}`
    );
  }

  for (const rel of [
    'features/hr/components/HrDocumentsClient.tsx',
    'features/hr/components/MyDocumentsClient.tsx',
    'features/hr/components/HrOffboardingDetailClient.tsx',
    'features/finance/components/schedules/PaymentSchedulesClient.tsx',
    'features/finance/components/schedules/PaymentScheduleDetailDrawer.tsx',
    'features/finance/components/installments/InstallmentsClient.tsx',
    'features/tasks/components/TasksWorkspace.tsx',
  ]) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.ok(
      src.includes("from 'next/dynamic'"),
      `Expected next/dynamic lazy loading in ${rel}`
    );
  }
});
