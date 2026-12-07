import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('DashboardLayout imports task overlays directly via subpaths (no barrel bloat) and gates mounts', () => {
  const dashLayout = read('components/layout/DashboardLayout.tsx');

  // Direct subpath imports bypass @/features/tasks barrel
  assert.ok(
    dashLayout.includes("import('@/features/tasks/components/CreateTaskDialog')"),
    'DashboardLayout must import CreateTaskDialog directly'
  );
  assert.ok(
    dashLayout.includes("import('@/features/tasks/components/TaskDetailsDrawer')"),
    'DashboardLayout must import TaskDetailsDrawer directly'
  );
  assert.equal(
    dashLayout.includes("import('@/features/tasks')"),
    false,
    'DashboardLayout must not import task overlays via @/features/tasks barrel'
  );

  // Overlays mount only when active
  assert.ok(dashLayout.includes('{createTaskModalOpen && <CreateTaskDialog />}'));
  assert.ok(dashLayout.includes('{Boolean(selectedTaskId) && <TaskDetailsDrawer />}'));
});

test('TasksWorkspace modularizes subcomponents, uses deferred search, single-pass status grouping, PaginationBar, and lazy overlays', () => {
  const src = read('features/tasks/components/TasksWorkspace.tsx');

  assert.ok(src.includes('useDeferredValue(search)'));
  assert.ok(src.includes('tasksByStatus'));
  assert.ok(src.includes('<TaskListRow'));
  assert.ok(src.includes('<TaskEmployeeSummariesPanel'));
  assert.ok(src.includes('<PaginationBar'));
  assert.ok(src.includes("import('./TaskKanbanBoard')"));
  assert.ok(src.includes("import('./TaskNotepad')"));
  assert.ok(src.includes("import('./TaskHistoryInspectionModal')"));
  assert.ok(src.includes("import('@/components/common/ConfirmDialog')"));
  assert.ok(src.includes('{inspectedSummary && ('));
  assert.ok(src.includes('{taskToDelete && ('));
});

test('MyDayPlannerClient reuses ProgressBar, uses memoized MyDayTaskRow, and lazy-loads History tab and ConfirmDialog', () => {
  const src = read('features/tasks/components/MyDayPlannerClient.tsx');

  assert.ok(src.includes("from '@/components/common/ProgressBar'"));
  assert.ok(src.includes('<ProgressBar'));
  assert.ok(src.includes('<MyDayTaskRow'));
  assert.ok(src.includes("import('./MyDayHistoryTab')"));
  assert.ok(src.includes("import('@/components/common/ConfirmDialog')"));
  assert.ok(src.includes('{carryConfirmOpen && ('));

  // TaskEmployeeSummariesPanel also reuses shared ProgressBar
  const empPanel = read('features/tasks/components/TaskEmployeeSummariesPanel.tsx');
  assert.ok(empPanel.includes("from '@/components/common/ProgressBar'"));
  assert.ok(empPanel.includes('memo('));
});

test('TaskKanbanBoard, TaskNotepad, and TaskInlineComments pre-index Maps and memoize derived lists', () => {
  const kanban = read('features/tasks/components/TaskKanbanBoard.tsx');
  assert.ok(kanban.includes('memo('));
  assert.ok(kanban.includes('tasksByStatus'));
  assert.ok(kanban.includes('latestNoteByTaskId'));

  const notepad = read('features/tasks/components/TaskNotepad.tsx');
  assert.ok(notepad.includes('taskByIdMap'));

  const inlineComments = read('features/tasks/components/TaskInlineComments.tsx');
  assert.ok(inlineComments.includes('useMemo('));
  assert.ok(inlineComments.includes('linkedNotes'));

  const row = read('features/tasks/components/TaskListRow.tsx');
  assert.ok(row.includes('memo('));
  assert.ok(row.includes("import('./TaskInlineComments')"));
});

test('CreateTaskDialog and TaskDetailsDrawer lazy-load heavy overlays and gate preview modal mount', () => {
  const createDialog = read('features/tasks/components/CreateTaskDialog.tsx');
  assert.ok(createDialog.includes("from 'next/dynamic'"));
  assert.ok(createDialog.includes("import('./TaskAttachmentPreviewModal')"));
  assert.ok(createDialog.includes('{previewAttachment && ('));

  const drawer = read('features/tasks/components/TaskDetailsDrawer.tsx');
  assert.ok(drawer.includes("from 'next/dynamic'"));
  assert.ok(drawer.includes("import('./TaskInlineComments')"));
  assert.ok(drawer.includes("import('./TaskAttachmentPreviewModal')"));
  assert.ok(drawer.includes("import('@/components/common/ConfirmDialog')"));
  assert.ok(drawer.includes('{previewAttachment && ('));
  assert.ok(drawer.includes('{task && confirmDeleteOpen && ('));
});

test('features/tasks/components/index.ts preserves all public exports', () => {
  const barrel = read('features/tasks/components/index.ts');
  for (const name of [
    'TasksWorkspace',
    'TasksPage',
    'MyDayPlannerClient',
    'CreateTaskDialog',
    'TaskDetailsDrawer',
    'TaskInlineComments',
    'TaskNotepad',
  ]) {
    assert.ok(barrel.includes(name), `Missing export ${name} in barrel`);
  }
});
