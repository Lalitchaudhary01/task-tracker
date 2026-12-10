import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  addTaskAttachmentSchema,
  addTaskCommentReplySchema,
  addTaskCommentSchema,
  carryForwardTasksSchema,
  createNoteSchema,
  createTaskSchema,
  deleteTaskAttachmentSchema,
  myDaySummaryQuerySchema,
  reassignTaskSchema,
  taskSearchSchema,
  updateNoteSchema,
  updateTaskSchema,
  updateTaskStatusSchema,
} from '../schemas';
import { TASK_DTO_INCLUDE } from '../repositories/task.repository';
import {
  buildTaskProjectScopeTarget,
  buildTaskScopeTarget,
  computeMyDaySummaryDTO,
  generateNextTaskCode,
  getEffectivePlanDate,
  getPastDates,
} from '../utils/task.utils';

const ROOT = process.cwd();

test('Task code generator produces monotonic non-colliding codes', () => {
  const existing = new Set(['AV-101', 'AV-102', 'AV-103']);
  assert.equal(generateNextTaskCode('AV', existing, 2), 'AV-104');
  assert.equal(generateNextTaskCode('AV', existing), 'AV-105');
});

test('Planner utilities resolve effective plan dates, past date windows, and My Day metrics', () => {
  assert.equal(
    getEffectivePlanDate({
      plannedDate: '2026-12-06',
      startDate: '2026-12-01',
      createdAt: '2026-12-01T10:00:00Z',
    }),
    '2026-12-06'
  );
  assert.equal(
    getEffectivePlanDate({
      plannedDate: null,
      startDate: '2026-12-02',
      createdAt: '2026-12-01T10:00:00Z',
    }),
    '2026-12-02'
  );
  assert.deepEqual(getPastDates('2026-12-07', 3), [
    '2026-12-05',
    '2026-12-06',
    '2026-12-07',
  ]);

  const summary = computeMyDaySummaryDTO('emp-1', 'Lalit', '2026-12-07', [
    {
      id: 't1',
      status: 'Completed',
      taskSource: 'SELF_ASSIGNED',
      assignedById: 'emp-1',
      assigneeId: 'emp-1',
      startDate: '2026-12-07',
      dueDate: '2026-12-07',
      plannedDate: '2026-12-07',
      carriedForwardFromId: null,
      completedAt: new Date('2026-12-07T09:00:00Z'),
      createdAt: '2026-12-07T08:00:00Z',
    },
    {
      id: 't2',
      status: 'Todo',
      taskSource: 'ADMIN_ASSIGNED',
      assignedById: 'admin-1',
      assigneeId: 'emp-1',
      startDate: '2026-12-05',
      dueDate: '2026-12-06',
      plannedDate: '2026-12-06',
      carriedForwardFromId: 't0',
      completedAt: null,
      createdAt: '2026-12-05T08:00:00Z',
    },
  ]);

  assert.equal(summary.employeeId, 'emp-1');
  assert.equal(summary.todayStats.totalPlanned, 2);
  assert.equal(summary.todayStats.completedCount, 1);
  assert.equal(summary.todayStats.pendingCount, 1);
  assert.equal(summary.todayStats.overdueCount, 1);
  assert.equal(summary.todayStats.completionRate, 50);
  assert.equal(summary.todayStats.selfCreatedCount, 1);
  assert.equal(summary.todayStats.adminAssignedCount, 1);
  assert.equal(summary.weeklySummary.length, 7);
});

test('Scope builders preserve project & task target invariants', () => {
  const target = buildTaskScopeTarget({
    id: 't1',
    code: 'PRJ-101',
    title: 'Spec',
    projectId: 'p1',
    assigneeId: 'u2',
    assignedById: 'u1',
    status: 'Todo',
    taskSource: 'ADMIN_ASSIGNED',
    completedAt: null,
    project: {
      id: 'p1',
      code: 'PRJ',
      name: 'Portal',
      ownerId: 'u1',
      departmentId: 'd1',
      members: [{ userId: 'u1' }, { userId: 'u2' }],
    },
  });
  assert.deepEqual(target, {
    id: 't1',
    projectId: 'p1',
    assigneeId: 'u2',
    assignedById: 'u1',
    taskSource: 'ADMIN_ASSIGNED',
  });
  assert.deepEqual(
    buildTaskProjectScopeTarget({
      id: 'p1',
      code: 'PRJ',
      name: 'Portal',
      ownerId: 'u1',
      departmentId: 'd1',
      members: [{ userId: 'u1' }, { userId: 'u2' }],
    }),
    {
      id: 'p1',
      ownerId: 'u1',
      departmentId: 'd1',
      memberIds: ['u1', 'u2'],
    }
  );
});

test('Tasks Zod schemas validate CRUD, reassignment, status transitions, search, notes, and attachments', () => {
  assert.equal(
    createTaskSchema.safeParse({
      title: 'Deliver audit',
      description: 'Notes',
      projectId: 'p1',
      assigneeId: 'u1',
      priority: 'High',
      status: 'Todo',
      startDate: '2026-12-07',
      dueDate: '2026-12-10',
      attachments: [],
    }).success,
    true
  );
  assert.equal(
    updateTaskSchema.safeParse({ priority: 'INVALID' }).success,
    false
  );
  assert.equal(
    updateTaskStatusSchema.safeParse({ taskId: 't1', status: 'In Review' }).success,
    true
  );
  assert.equal(
    reassignTaskSchema.safeParse({ taskId: 't1', assigneeId: 'u2' }).success,
    true
  );
  assert.equal(
    reassignTaskSchema.safeParse({ taskId: 't1', assigneeId: '' }).success,
    false
  );
  assert.equal(
    deleteTaskAttachmentSchema.safeParse({ taskId: 't1', attachmentId: 'att1' }).success,
    true
  );
  assert.equal(
    addTaskCommentSchema.safeParse({ taskId: 't1', content: 'Updated spec' }).success,
    true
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
      name: 'doc.pdf',
      size: '10 KB',
      type: 'PDF',
    }).success,
    true
  );
  assert.equal(
    carryForwardTasksSchema.safeParse({
      taskIds: ['t1'],
      targetDate: '2026-12-08',
    }).success,
    true
  );
  assert.equal(
    myDaySummaryQuerySchema.safeParse({ date: '2026-12-07' }).success,
    true
  );
  assert.equal(
    createNoteSchema.safeParse({ title: 'Daily note', content: 'Checklist' }).success,
    true
  );
  assert.equal(
    updateNoteSchema.safeParse({ pinned: true }).success,
    true
  );

  const searchOk = taskSearchSchema.safeParse({
    query: 'audit',
    status: 'In Progress',
    priority: 'High',
    page: 1,
    pageSize: 20,
  });
  assert.equal(searchOk.success, true);
  assert.equal(
    taskSearchSchema.safeParse({ page: 0, pageSize: 250 }).success,
    false
  );
});

test('Modular Tasks architecture separates actions/services/repository and enforces workspace isolation & binary exclusion', () => {
  const read = (rel: string) =>
    fs.readFileSync(path.join(ROOT, rel), 'utf8');

  // Services and repository must never declare 'use server'
  for (const rel of [
    'features/tasks/repositories/task.repository.ts',
    'features/tasks/services/task-validation.service.ts',
    'features/tasks/services/task.service.ts',
    'features/tasks/services/task-assignment.service.ts',
    'features/tasks/services/task-status.service.ts',
    'features/tasks/services/task-comments.service.ts',
    'features/tasks/services/task-attachments.service.ts',
    'features/tasks/services/task-dashboard.service.ts',
    'features/tasks/services/task-search.service.ts',
    'features/tasks/services/task-notes.service.ts',
  ]) {
    const src = read(rel);
    assert.equal(src.includes("'use server'"), false, `${rel} must not use 'use server'`);
    assert.equal(src.includes('"use server"'), false, `${rel} must not use "use server"`);
  }

  // Repository uses TASK_ATTACHMENT_METADATA_SELECT (never fileData) and enforces workspaceId filtering
  assert.equal(
    'fileData' in TASK_DTO_INCLUDE.attachments.select,
    false
  );
  const repoSrc = read('features/tasks/repositories/task.repository.ts');
  assert.ok(repoSrc.includes('department: { workspaceId }'));
  assert.ok(repoSrc.includes('author: { workspaceId }'));
  assert.ok(repoSrc.includes('executeCarryForwardBatchInTx'));
  assert.ok(repoSrc.includes('Promise.all('));

  // Compatibility facades remain slim (< 85 lines)
  for (const compat of [
    'features/tasks/actions/tasks.actions.ts',
    'features/tasks/actions/planner.actions.ts',
    'features/tasks/actions/notes.actions.ts',
  ]) {
    const lines = read(compat).split('\n').length;
    assert.ok(lines < 85, `Expected slim facade ${compat}, got ${lines} lines`);
  }

  // Action barrel exports all 8 modular slices cleanly
  const actionBarrel = read('features/tasks/actions/index.ts');
  for (const slice of [
    './task.actions',
    './task-assignment.actions',
    './task-status.actions',
    './task-comments.actions',
    './task-attachments.actions',
    './task-dashboard.actions',
    './task-search.actions',
    './task-notes.actions',
  ]) {
    assert.ok(actionBarrel.includes(slice), `Missing barrel export for ${slice}`);
  }
});

test('Personal daily plan project creation omits timezone-less createdAt string and resolves __personal__ safely', () => {
  const read = (rel: string) =>
    fs.readFileSync(path.join(ROOT, rel), 'utf8');

  const repoSrc = read('features/tasks/repositories/task.repository.ts');
  const personalFnStart = repoSrc.indexOf('export async function findOrCreatePersonalProjectForUser');
  const personalFnEnd = repoSrc.indexOf('export async function createTaskWithRelations');
  assert.ok(personalFnStart !== -1 && personalFnEnd > personalFnStart);

  const personalFnSrc = repoSrc.slice(personalFnStart, personalFnEnd);
  assert.equal(
    personalFnSrc.includes('createdAt:'),
    false,
    'Project.createdAt is DateTime @default(now()); must not pass local timestamp string'
  );
  assert.ok(personalFnSrc.includes("ownerId: user.id"));
  assert.ok(personalFnSrc.includes("name: 'My Daily Plan'"));
  assert.ok(personalFnSrc.includes('resolvePersonalProjectCode'));

  const serviceSrc = read('features/tasks/services/task.service.ts');
  assert.ok(serviceSrc.includes("updates.projectId === '__personal__'"));
  assert.ok(serviceSrc.includes('findOrCreatePersonalProjectForUser'));
});

test('Estimated time parser & formatter handle minutes, hours, compound inputs, decimals, and validation errors', async () => {
  const { formatEstimatedMinutes, parseEstimatedDurationToMinutes } = await import(
    '../lib/duration'
  );

  assert.deepEqual(parseEstimatedDurationToMinutes(''), { ok: true, minutes: null });
  assert.deepEqual(parseEstimatedDurationToMinutes('   '), { ok: true, minutes: null });
  assert.deepEqual(parseEstimatedDurationToMinutes('45'), { ok: true, minutes: 45 });
  assert.deepEqual(parseEstimatedDurationToMinutes('45m'), { ok: true, minutes: 45 });
  assert.deepEqual(parseEstimatedDurationToMinutes('30 mins'), { ok: true, minutes: 30 });
  assert.deepEqual(parseEstimatedDurationToMinutes('2h'), { ok: true, minutes: 120 });
  assert.deepEqual(parseEstimatedDurationToMinutes('5 hours'), { ok: true, minutes: 300 });
  assert.deepEqual(parseEstimatedDurationToMinutes('1.5 hrs'), { ok: true, minutes: 90 });
  assert.deepEqual(parseEstimatedDurationToMinutes('1h 30m'), { ok: true, minutes: 90 });
  assert.deepEqual(parseEstimatedDurationToMinutes('2h30m'), { ok: true, minutes: 150 });
  assert.deepEqual(parseEstimatedDurationToMinutes('1:45'), { ok: true, minutes: 105 });

  assert.equal(parseEstimatedDurationToMinutes('0').ok, false);
  assert.equal(parseEstimatedDurationToMinutes('25 hours').ok, false);
  assert.equal(parseEstimatedDurationToMinutes('invalid text').ok, false);
  assert.equal(parseEstimatedDurationToMinutes('2hoursxyz').ok, false);

  assert.equal(formatEstimatedMinutes(45), '45m');
  assert.equal(formatEstimatedMinutes(120), '2h');
  assert.equal(formatEstimatedMinutes(90), '1h 30m');

  const createDialogSrc = fs.readFileSync(
    path.join(ROOT, 'features/tasks/components/CreateTaskDialog.tsx'),
    'utf8'
  );
  const myDaySrc = fs.readFileSync(
    path.join(ROOT, 'features/tasks/components/MyDayPlannerClient.tsx'),
    'utf8'
  );
  assert.ok(createDialogSrc.includes('parseEstimatedDurationToMinutes'));
  assert.equal(createDialogSrc.includes('type="number"'), false);
  assert.ok(myDaySrc.includes('parseEstimatedDurationToMinutes'));
  assert.equal(myDaySrc.includes('type="number"'), false);
});
