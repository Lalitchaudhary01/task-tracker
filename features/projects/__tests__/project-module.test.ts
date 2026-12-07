import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  addProjectMemberSchema,
  createProjectSchema,
  projectSearchSchema,
  removeProjectMemberSchema,
  updateProjectMemberRoleSchema,
  updateProjectSchema,
  updateProjectStatusSchema,
} from '../schemas';
import {
  findInactiveOrMissingUserErrorFromRows,
  resolveValidatedProjectAssigneesFromRows,
} from '../services/project-validation.service';
import type { AssignableProjectUserRow } from '../repositories/project.repository';
import { isPersonalDailyPlanProject } from '@/lib/domain-helpers';
import {
  buildOperationalMemberList,
  buildProjectScopeTarget,
  buildProjectTaskStatsMap,
  computeProjectMemberDiff,
  deriveBaseProjectCode,
  getStatsFromMap,
  isProjectRowInWorkspace,
  resolveUniqueProjectCode,
} from '../utils/project.utils';

const ROOT = process.cwd();

function makeUserRow(
  overrides: Partial<AssignableProjectUserRow> = {}
): AssignableProjectUserRow {
  return {
    id: 'user-1',
    workspaceId: 'ws-1',
    status: 'ACTIVE',
    deletedAt: null,
    role: { name: 'EMPLOYEE', isAdmin: false },
    ...overrides,
  };
}

test('Project code helpers derive uppercase codes and resolve collisions', () => {
  assert.equal(deriveBaseProjectCode(' av26 ', 'Ignored Name'), 'AV26');
  assert.equal(
    deriveBaseProjectCode('', 'Partner Onboarding Portal'),
    'POP'
  );
  assert.equal(deriveBaseProjectCode('', '   '), 'PRJ');
  assert.equal(resolveUniqueProjectCode('POP', false), 'POP');
  assert.match(resolveUniqueProjectCode('POP', true), /^POP-\d{2}$/);
});

test('computeProjectMemberDiff computes batched additions, deletions, and owner promotion cleanly', () => {
  const diff = computeProjectMemberDiff({
    ownerId: 'u-2',
    existingMembers: [
      { userId: 'u-1', projectRole: 'OWNER' },
      { userId: 'u-2', projectRole: 'MEMBER' },
      { userId: 'u-3', projectRole: 'MEMBER' },
    ],
    nextMemberIds: ['u-2', 'u-4', 'u-5'],
  });

  assert.deepEqual(diff.removedUserIds.sort(), ['u-1', 'u-3']);
  assert.deepEqual(diff.addedMembers, [
    { userId: 'u-4', projectRole: 'MEMBER' },
    { userId: 'u-5', projectRole: 'MEMBER' },
  ]);
  assert.equal(diff.promoteOwnerUserId, 'u-2');
  assert.deepEqual(diff.demoteOwnerUserIds, []);
});

test('buildOperationalMemberList filters Workspace Admins while keeping operational owner and members', () => {
  const users = [
    makeUserRow({ id: 'admin-1', role: { name: 'ADMIN', isAdmin: true } }),
    makeUserRow({ id: 'emp-1', role: { name: 'EMPLOYEE', isAdmin: false } }),
    makeUserRow({ id: 'mgr-1', role: { name: 'MANAGER', isAdmin: false } }),
  ];

  // When an Admin owns a project, Admin is not duplicated in operational ProjectMember list
  assert.deepEqual(
    buildOperationalMemberList('admin-1', ['admin-1', 'emp-1', 'mgr-1'], users),
    ['emp-1', 'mgr-1']
  );

  // When an operational user owns a project, owner is ensured present cleanly
  assert.deepEqual(
    buildOperationalMemberList('mgr-1', ['emp-1', 'admin-1'], users),
    ['mgr-1', 'emp-1']
  );
});

test('Project validation service enforces active status, soft-delete exclusion, and cross-workspace filtering', () => {
  const activeEmp = makeUserRow({ id: 'u-active' });
  const inactiveEmp = makeUserRow({ id: 'u-inactive', status: 'INACTIVE' });
  const deletedEmp = makeUserRow({
    id: 'u-deleted',
    deletedAt: new Date('2026-12-01T00:00:00Z'),
  });

  const rows = [activeEmp, inactiveEmp, deletedEmp];
  const map = new Map(rows.map((r) => [r.id, r]));

  assert.equal(
    findInactiveOrMissingUserErrorFromRows(['u-active'], map, 'ERR'),
    null
  );
  assert.equal(
    findInactiveOrMissingUserErrorFromRows(['u-inactive'], map, 'Inactive err'),
    'Inactive err'
  );
  assert.equal(
    findInactiveOrMissingUserErrorFromRows(['u-deleted'], map, 'Deleted err'),
    'Deleted err'
  );
  // Missing ID (e.g., cross-workspace user filtered out by repository workspaceId clause)
  assert.equal(
    findInactiveOrMissingUserErrorFromRows(['u-other-workspace'], map, 'Scope err'),
    'Scope err'
  );

  const okResult = resolveValidatedProjectAssigneesFromRows({
    ownerId: 'u-active',
    candidateMemberIds: ['u-active'],
    users: [activeEmp],
  });
  assert.equal(okResult.ok, true);
  if (okResult.ok) {
    assert.deepEqual(okResult.memberIds, ['u-active']);
  }

  const badMember = resolveValidatedProjectAssigneesFromRows({
    ownerId: 'u-active',
    candidateMemberIds: ['u-inactive'],
    users: [activeEmp, inactiveEmp],
  });
  assert.equal(badMember.ok, false);
});

test('Workspace isolation helpers verify workspace boundaries and RBAC scope target', () => {
  const row = {
    id: 'proj-1',
    code: 'PRJ1',
    name: 'Audit Portal',
    ownerId: 'u-1',
    departmentId: 'dept-1',
    status: 'Active',
    department: { workspaceId: 'ws-a', name: 'IT' },
    members: [
      { userId: 'u-1', projectRole: 'OWNER' },
      { userId: 'u-2', projectRole: 'MEMBER' },
    ],
  };

  assert.equal(isProjectRowInWorkspace(row, 'ws-a'), true);
  assert.equal(isProjectRowInWorkspace(row, 'ws-b'), false);
  assert.deepEqual(buildProjectScopeTarget(row), {
    id: 'proj-1',
    ownerId: 'u-1',
    departmentId: 'dept-1',
    memberIds: ['u-1', 'u-2'],
  });
});

test('Project Zod schemas validate creation (including Planning and custom departments), status updates, members, and search filters', () => {
  assert.equal(
    createProjectSchema.safeParse({
      name: 'Client Telemetry Revamp',
      code: 'CTR',
      description: 'Phase 1',
      ownerId: 'u-1',
      memberIds: ['u-1', 'u-2'],
      startDate: '2026-12-01',
      deadline: '2027-01-15',
      status: 'Planning',
      department: 'Custom Analytics Dept',
    }).success,
    true
  );

  assert.equal(
    createProjectSchema.safeParse({
      name: '',
      code: 'CTR',
      description: '',
      ownerId: 'u-1',
      memberIds: [],
      startDate: '2026-12-01',
      deadline: '2027-01-15',
      status: 'Active',
    }).success,
    false
  );

  assert.equal(
    updateProjectSchema.safeParse({ status: 'Planning' }).success,
    true
  );
  assert.equal(
    updateProjectStatusSchema.safeParse({ projectId: 'p1', status: 'Completed' }).success,
    true
  );
  assert.equal(
    updateProjectStatusSchema.safeParse({ projectId: 'p1', status: 'Archived' }).success,
    false
  );

  assert.equal(
    addProjectMemberSchema.safeParse({
      projectId: 'p1',
      userId: 'u2',
      projectRole: 'LEAD',
    }).success,
    true
  );
  assert.equal(
    updateProjectMemberRoleSchema.safeParse({
      projectId: 'p1',
      userId: 'u2',
      projectRole: 'REVIEWER',
    }).success,
    true
  );
  assert.equal(
    removeProjectMemberSchema.safeParse({ projectId: 'p1', userId: 'u2' }).success,
    true
  );

  const parsedSearch = projectSearchSchema.safeParse({
    query: 'Portal',
    status: 'Planning',
    page: 2,
    pageSize: 12,
  });
  assert.equal(parsedSearch.success, true);
  if (parsedSearch.success) {
    assert.equal(parsedSearch.data.sortBy, 'createdAt');
    assert.equal(parsedSearch.data.sortOrder, 'desc');
  }
  assert.equal(
    projectSearchSchema.safeParse({ page: 0, pageSize: 500 }).success,
    false
  );
});

test('Modular Projects architecture cleanly separates actions, services, and repository without server leaks', () => {
  const read = (rel: string) =>
    fs.readFileSync(path.join(ROOT, rel), 'utf8');

  // Services and repositories must never declare 'use server'
  for (const rel of [
    'features/projects/repositories/project.repository.ts',
    'features/projects/services/project.service.ts',
    'features/projects/services/project-members.service.ts',
    'features/projects/services/project-status.service.ts',
    'features/projects/services/project-dashboard.service.ts',
    'features/projects/services/project-search.service.ts',
    'features/projects/services/project-validation.service.ts',
  ]) {
    const src = read(rel);
    assert.equal(src.includes("'use server'"), false, `${rel} must not use 'use server'`);
    assert.equal(src.includes('"use server"'), false, `${rel} must not use "use server"`);
  }

  // Repository uses strict select projections and workspaceId filtering instead of broad department includes
  const repoSrc = read('features/projects/repositories/project.repository.ts');
  assert.equal(repoSrc.includes('PROJECT_DTO_SELECT'), true);
  assert.equal(repoSrc.includes('workspaceId'), true);
  assert.equal(repoSrc.includes('department: true'), false);
  assert.equal(repoSrc.includes('syncProjectMembersInTx'), true);

  // Compatibility facade projects.actions.ts remains thin (< 90 lines)
  const compatLines = read('features/projects/actions/projects.actions.ts').split('\n').length;
  assert.ok(compatLines < 90, `Expected slim facade, got ${compatLines} lines`);

  // Action barrel exports all modular action slices cleanly
  const actionBarrel = read('features/projects/actions/index.ts');
  for (const slice of [
    './project.actions',
    './project-members.actions',
    './project-status.actions',
    './project-dashboard.actions',
    './project-search.actions',
  ]) {
    assert.ok(actionBarrel.includes(slice), `Missing barrel export for ${slice}`);
  }
});

test('buildProjectTaskStatsMap indexes completion and workload stats in a single linear pass', () => {
  const stats = buildProjectTaskStatsMap([
    { projectId: 'p1', status: 'Completed' },
    { projectId: 'p1', status: 'Completed' },
    { projectId: 'p1', status: 'In Progress' },
    { projectId: 'p1', status: 'Blocked' },
    { projectId: 'p2', status: 'Todo' },
  ]);

  assert.deepEqual(getStatsFromMap(stats, 'p1'), {
    total: 4,
    completed: 2,
    inProgress: 1,
    blocked: 1,
    pct: 50,
  });
  assert.deepEqual(getStatsFromMap(stats, 'p2'), {
    total: 1,
    completed: 0,
    inProgress: 0,
    blocked: 0,
    pct: 0,
  });
  assert.deepEqual(getStatsFromMap(stats, 'p-empty'), {
    total: 0,
    completed: 0,
    inProgress: 0,
    blocked: 0,
    pct: 0,
  });
});

test('Projects UI reuses shared ProgressBar, splits heavy modals/panels via next/dynamic, and avoids O(P*T) loops', () => {
  const read = (rel: string) =>
    fs.readFileSync(path.join(ROOT, rel), 'utf8');

  const progressBarSrc = read('components/common/ProgressBar.tsx');
  assert.ok(progressBarSrc.includes('role="progressbar"'));
  assert.ok(progressBarSrc.includes('aria-valuenow'));

  // DashboardLayout imports CreateProjectDialog directly (not via barrel) and mounts lazily
  const dashLayout = read('components/layout/DashboardLayout.tsx');
  assert.ok(
    dashLayout.includes("import('@/features/projects/components/CreateProjectDialog')")
  );
  assert.ok(dashLayout.includes('{createProjectModalOpen && <CreateProjectDialog />}'));

  // ProjectsClient uses O(T) task map, PaginationBar, and lazy-loaded overlays
  const projectsClient = read('features/projects/components/ProjectsClient.tsx');
  assert.ok(projectsClient.includes('buildProjectTaskStatsMap'));
  assert.ok(projectsClient.includes('PaginationBar'));
  assert.ok(projectsClient.includes("import('./CreateProjectDialog')"));
  assert.ok(projectsClient.includes("import('@/components/common/ConfirmDialog')"));
  assert.ok(projectsClient.includes('{editingProject && ('));
  assert.ok(projectsClient.includes('{projectToDelete && ('));

  // ProjectDetailClient splits heavy finance milestones and edit modal via next/dynamic
  const detailClient = read('features/projects/components/ProjectDetailClient.tsx');
  assert.ok(detailClient.includes('ProjectMilestonesReadOnlyPanel'));
  assert.ok(detailClient.includes("import('./CreateProjectDialog')"));
  assert.ok(detailClient.includes('{editOpen && ('));
  assert.ok(detailClient.includes('ProjectOverviewCards'));
  assert.ok(detailClient.includes('ProjectTasksSection'));
  assert.ok(detailClient.includes('ProjectMembersPanel'));

  // Consolidated progress bars reuse shared ProgressBar across Projects, Overview, and HR
  for (const rel of [
    'features/projects/components/ProjectCard.tsx',
    'features/projects/components/ProjectListRow.tsx',
    'features/projects/components/ProjectOverviewCards.tsx',
    'features/dashboard/components/OverviewClient.tsx',
    'features/hr/components/HrOverviewClient.tsx',
    'features/hr/components/HrOnboardingDashboardClient.tsx',
    'features/hr/components/HrTrainingDashboardClient.tsx',
  ]) {
    assert.ok(read(rel).includes('ProgressBar'), `${rel} should reuse ProgressBar`);
  }
});

test('Personal My Daily Plan container projects are excluded from project lists and dashboards', () => {
  assert.equal(
    isPersonalDailyPlanProject({ code: 'DAILY-HP1Q', name: 'My Daily Plan' }),
    true
  );
  assert.equal(
    isPersonalDailyPlanProject({ code: 'STBU', name: 'Security Tech Build Up' }),
    false
  );
  assert.equal(
    isPersonalDailyPlanProject({ code: 'DAILY-OPS', name: 'Daily Operations' }),
    false
  );

  const read = (rel: string) =>
    fs.readFileSync(path.join(ROOT, rel), 'utf8');

  for (const rel of [
    'features/projects/components/ProjectsClient.tsx',
    'features/dashboard/components/OverviewClient.tsx',
    'features/reports/components/ReportsClient.tsx',
    'features/calendar/components/CalendarClient.tsx',
    'features/tasks/components/CreateTaskDialog.tsx',
    'features/tasks/components/MyDayPlannerClient.tsx',
    'features/tasks/components/TasksWorkspace.tsx',
  ]) {
    assert.ok(
      read(rel).includes('isPersonalDailyPlanProject'),
      `${rel} must exclude personal daily plan projects from project lists`
    );
  }

  const projectRepoSrc = read('features/projects/repositories/project.repository.ts');
  assert.ok(projectRepoSrc.includes('EXCLUDE_PERSONAL_DAILY_PROJECT'));
});
