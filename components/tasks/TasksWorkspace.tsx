'use client';

import React, { useMemo, useState } from 'react';
import {
  ArrowUpDown,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  Edit3,
  Eye,
  Kanban,
  LayoutList,
  MessageSquare,
  NotebookPen,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { useWorkspace } from '@/components/providers/WorkspaceProvider';
import { PageHeader } from '@/components/common/PageHeader';
import { SearchInput } from '@/components/common/SearchInput';
import { FilterDropdown } from '@/components/common/FilterDropdown';
import { OverduePill, StatusBadge } from '@/components/common/StatusBadge';
import { PriorityBadge } from '@/components/common/PriorityBadge';
import { UserAvatar } from '@/components/common/UserAvatar';
import { EmptyState } from '@/components/common/EmptyState';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { TaskInlineComments } from './TaskInlineComments';
import { TaskNotepad } from './TaskNotepad';
import { Priority, Task, TaskStatus } from '@/types';
import {
  cn,
  exportTasksToCsv,
  formatMonthDay,
  isDueWithinDays,
  isTaskOverdue,
  priorityWeight,
  statusWeight,
} from '@/lib/utils';

const STATUSES: TaskStatus[] = [
  'Todo',
  'In Progress',
  'In Review',
  'Completed',
  'Blocked',
];

const PRIORITIES: Priority[] = ['Low', 'Medium', 'High', 'Urgent'];

type ViewMode = 'list' | 'kanban';
type SortKey = 'dueDate' | 'priority' | 'status' | 'title' | 'createdAt';

interface TasksWorkspaceProps {
  onlyMine?: boolean;
}

export function TasksWorkspace({ onlyMine = false }: TasksWorkspaceProps) {
  const {
    tasks,
    projects,
    teamMembers,
    notes,
    currentMember,
    currentUserId,
    activeRole,
    permissions,
    getMemberById,
    getProjectById,
    openTaskDrawer,
    openCreateTaskModal,
    openEditTaskModal,
    updateTaskStatus,
    deleteTask,
    pushToast,
    settings,
  } = useWorkspace();

  const [viewMode, setViewMode] = useState<ViewMode>(
    settings.defaultTaskView === 'kanban' ? 'kanban' : 'list'
  );
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [projectFilter, setProjectFilter] = useState('all');
  const [assigneeFilter, setAssigneeFilter] = useState('all');
  const [dueFilter, setDueFilter] = useState('all');
  const [sortKey, setSortKey] = useState<SortKey>('dueDate');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null);
  const [dragOverStatus, setDragOverStatus] = useState<TaskStatus | null>(null);
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [expandedTaskIds, setExpandedTaskIds] = useState<Set<string>>(new Set());
  const [taskToDelete, setTaskToDelete] = useState<Task | null>(null);

  const toggleExpandedTask = (taskId: string) => {
    setExpandedTaskIds((prev) => {
      const next = new Set(prev);
      if (next.has(taskId)) next.delete(taskId);
      else next.add(taskId);
      return next;
    });
  };

  const canChangeStatusFor = (task: Task) => {
    if (permissions.isReadOnly || !permissions.canUpdateTaskStatus) return false;
    if (activeRole === 'EMPLOYEE') return task.assigneeId === currentUserId;
    return true;
  };

  const baseTasks = useMemo(() => {
    if (!onlyMine) return tasks;
    return tasks.filter((t) => t.assigneeId === currentUserId);
  }, [tasks, onlyMine, currentUserId]);

  const filteredTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return baseTasks
      .filter((t) => {
        if (q) {
          const proj = getProjectById(t.projectId)?.name.toLowerCase() ?? '';
          const match =
            t.title.toLowerCase().includes(q) ||
            t.code.toLowerCase().includes(q) ||
            proj.includes(q);
          if (!match) return false;
        }
        if (statusFilter !== 'all' && t.status !== statusFilter) return false;
        if (priorityFilter !== 'all' && t.priority !== priorityFilter) return false;
        if (projectFilter !== 'all' && t.projectId !== projectFilter) return false;
        if (!onlyMine && assigneeFilter !== 'all' && t.assigneeId !== assigneeFilter) {
          return false;
        }
        if (dueFilter === 'overdue' && !isTaskOverdue(t)) return false;
        if (dueFilter === 'today' && t.dueDate !== '2026-12-01') return false;
        if (dueFilter === 'week' && !isDueWithinDays(t.dueDate, 7)) return false;
        if (dueFilter === 'upcoming' && t.dueDate < '2026-12-01') return false;
        return true;
      })
      .sort((a, b) => {
        let cmp = 0;
        switch (sortKey) {
          case 'priority':
            cmp = priorityWeight(a.priority) - priorityWeight(b.priority);
            break;
          case 'status':
            cmp = statusWeight(a.status) - statusWeight(b.status);
            break;
          case 'title':
            cmp = a.title.localeCompare(b.title);
            break;
          case 'createdAt':
            cmp = a.createdAt.localeCompare(b.createdAt);
            break;
          case 'dueDate':
          default:
            cmp = a.dueDate.localeCompare(b.dueDate);
            break;
        }
        return sortDir === 'asc' ? cmp : -cmp;
      });
  }, [
    baseTasks,
    search,
    statusFilter,
    priorityFilter,
    projectFilter,
    assigneeFilter,
    dueFilter,
    sortKey,
    sortDir,
    onlyMine,
    getProjectById,
  ]);

  const hasActiveFilters =
    Boolean(search) ||
    statusFilter !== 'all' ||
    priorityFilter !== 'all' ||
    projectFilter !== 'all' ||
    assigneeFilter !== 'all' ||
    dueFilter !== 'all';

  const clearFilters = () => {
    setSearch('');
    setStatusFilter('all');
    setPriorityFilter('all');
    setProjectFilter('all');
    setAssigneeFilter('all');
    setDueFilter('all');
  };

  const handleExport = () => {
    exportTasksToCsv(
      filteredTasks.map((t) => ({
        code: t.code,
        title: t.title,
        project: getProjectById(t.projectId)?.name ?? 'General',
        assignedBy: getMemberById(t.assignedById)?.name ?? 'System',
        assignee: getMemberById(t.assigneeId)?.name ?? 'Unassigned',
        priority: t.priority,
        status: t.status,
        dueDate: t.dueDate,
      })),
      onlyMine ? 'arthovista-my-tasks.csv' : 'arthovista-tasks.csv'
    );
    pushToast({
      title: `Exported ${filteredTasks.length} tasks to CSV`,
      variant: 'success',
    });
  };

  const pageTitle = onlyMine
    ? 'My Tasks'
    : activeRole === 'VIEWER'
    ? 'Authorized Tasks'
    : activeRole === 'MANAGER' || activeRole === 'TEAM_LEAD'
    ? 'Team Tasks'
    : 'All Tasks';

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <PageHeader
        title={pageTitle}
        subtitle={
          onlyMine
            ? 'Your assigned deliverables, reviews, and upcoming deadlines.'
            : permissions.isReadOnly
            ? 'Read-only view of tasks in your authorized projects.'
            : 'Manage, assign, and track deliverables within your authorized scope.'
        }
        badge={
          <span className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-xs font-medium text-slate-600 tabular-nums">
            {filteredTasks.length}
          </span>
        }
        actions={
          <>
            <button
              type="button"
              onClick={handleExport}
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5 text-slate-500" />
              Export CSV
            </button>
            {permissions.canCreateTask && (
              <button
                type="button"
                onClick={() => openCreateTaskModal()}
                className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#635BDB] px-3.5 text-xs font-medium text-white hover:bg-[#5249C9]"
              >
                <Plus className="h-3.5 w-3.5" />
                Create Task
              </button>
            )}
          </>
        }
      />

      {/* Toolbar */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label="Task view mode"
            className="inline-flex rounded-[10px] border border-slate-200 bg-slate-50 p-0.5"
          >
            {(
              [
                { id: 'list', label: 'List', icon: LayoutList },
                { id: 'kanban', label: 'Kanban', icon: Kanban },
              ] as const
            ).map((v) => {
              const Icon = v.icon;
              const active = viewMode === v.id;
              return (
                <button
                  key={v.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setViewMode(v.id)}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors',
                    active
                      ? 'bg-white text-slate-900 shadow-xs border-b-2 border-[#635BDB]'
                      : 'text-slate-500 hover:text-slate-800'
                  )}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {v.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-1 flex-wrap items-center justify-end gap-2">
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder="Search by code, title, or project..."
              className="w-full sm:w-64"
            />
            <div className="flex items-center gap-1.5">
              <FilterDropdown
                label="Sort"
                value={sortKey}
                onChange={(val) => setSortKey(val as SortKey)}
                icon={<ArrowUpDown className="h-3.5 w-3.5" />}
                options={[
                  { label: 'Due Date', value: 'dueDate' },
                  { label: 'Priority', value: 'priority' },
                  { label: 'Status', value: 'status' },
                  { label: 'Title', value: 'title' },
                  { label: 'Created Date', value: 'createdAt' },
                ]}
              />
              <button
                type="button"
                onClick={() => setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))}
                title={`Direction: ${sortDir.toUpperCase()}`}
                className="h-9 rounded-[10px] border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
              >
                {sortDir === 'asc' ? 'Asc' : 'Desc'}
              </button>
            </div>
          </div>
        </div>

        {/* Filter Row */}
        <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
          <FilterDropdown
            label="Status"
            value={statusFilter}
            onChange={setStatusFilter}
            options={[
              { label: 'All', value: 'all' },
              ...STATUSES.map((s) => ({ label: s, value: s })),
            ]}
          />
          <FilterDropdown
            label="Priority"
            value={priorityFilter}
            onChange={setPriorityFilter}
            options={[
              { label: 'All', value: 'all' },
              ...PRIORITIES.map((p) => ({ label: p, value: p })),
            ]}
          />
          <FilterDropdown
            label="Project"
            value={projectFilter}
            onChange={setProjectFilter}
            options={[
              { label: 'All', value: 'all' },
              ...projects.map((p) => ({ label: p.name, value: p.id })),
            ]}
          />
          {!onlyMine && (
            <FilterDropdown
              label="Assignee"
              value={assigneeFilter}
              onChange={setAssigneeFilter}
              options={[
                { label: 'All', value: 'all' },
                ...teamMembers.map((m) => ({ label: m.name, value: m.id })),
              ]}
            />
          )}
          <FilterDropdown
            label="Due"
            value={dueFilter}
            onChange={setDueFilter}
            options={[
              { label: 'All', value: 'all' },
              { label: 'Overdue', value: 'overdue' },
              { label: 'Due Today', value: 'today' },
              { label: 'Next 7 Days', value: 'week' },
              { label: 'Upcoming', value: 'upcoming' },
            ]}
          />

          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="inline-flex h-9 items-center gap-1 rounded-[10px] px-2.5 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800"
            >
              <RotateCcw className="h-3 w-3" />
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Kanban View */}
      {viewMode === 'kanban' && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-5">
          {STATUSES.map((status) => {
            const colTasks = filteredTasks.filter((t) => t.status === status);
            const isDropTarget = dragOverStatus === status;
            return (
              <div
                key={status}
                onDragOver={(e) => {
                  if (permissions.isReadOnly) return;
                  e.preventDefault();
                  setDragOverStatus(status);
                }}
                onDragLeave={() => setDragOverStatus(null)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOverStatus(null);
                  if (draggedTaskId && !permissions.isReadOnly) {
                    void updateTaskStatus(draggedTaskId, status);
                    setDraggedTaskId(null);
                  }
                }}
                className={cn(
                  'flex flex-col rounded-xl border bg-slate-50/70 p-3 min-h-[380px] transition-colors',
                  isDropTarget
                    ? 'border-[#635BDB] bg-indigo-50/40'
                    : 'border-slate-200'
                )}
              >
                <div className="mb-3 flex items-center justify-between gap-2 px-0.5">
                  <StatusBadge status={status} />
                  <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-600 border border-slate-200 tabular-nums">
                    {colTasks.length}
                  </span>
                </div>

                <div className="space-y-2.5 overflow-y-auto max-h-[620px] pr-0.5">
                  {colTasks.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-slate-200 bg-white/60 py-8 text-center text-[11px] text-slate-400">
                      {permissions.isReadOnly ? 'No tasks' : 'Drop task here'}
                    </div>
                  ) : (
                    colTasks.slice(0, 24).map((task) => {
                      const assignee = getMemberById(task.assigneeId);
                      const project = getProjectById(task.projectId);
                      const overdue = isTaskOverdue(task);
                      const draggable = canChangeStatusFor(task);
                      const taskNotes = notes.filter(
                        (n) =>
                          n.taskId === task.id &&
                          Boolean(n.content.trim() || n.title.trim())
                      );
                      const latestNote = taskNotes[0];
                      return (
                        <div
                          key={task.id}
                          draggable={draggable}
                          onDragStart={() => draggable && setDraggedTaskId(task.id)}
                          onDragEnd={() => {
                            setDraggedTaskId(null);
                            setDragOverStatus(null);
                          }}
                          className={cn(
                            'group rounded-xl border border-slate-200 bg-white p-3 transition-shadow hover:border-slate-300 hover:shadow-xs',
                            draggable && 'cursor-grab active:cursor-grabbing'
                          )}
                        >
                          <div className="flex items-center justify-between gap-2 mb-1.5">
                            <span className="font-mono text-[10px] font-medium text-slate-400">
                              {task.code} · {project?.code}
                            </span>
                            <PriorityBadge priority={task.priority} compact />
                          </div>
                          <button
                            type="button"
                            onClick={() => openTaskDrawer(task.id)}
                            className="text-left text-xs font-medium text-slate-900 hover:text-[#635BDB] line-clamp-2 leading-snug"
                          >
                            {task.title}
                          </button>
                          {latestNote && (
                            <button
                              type="button"
                              onClick={() => openTaskDrawer(task.id)}
                              className="mt-2 flex w-full items-center gap-1.5 rounded-md border border-indigo-200/80 bg-indigo-50/70 px-2 py-1 text-left text-[10px] text-[#5249C9] hover:bg-indigo-100/70"
                            >
                              <NotebookPen className="h-3 w-3 shrink-0" />
                              <span className="truncate font-medium">
                                {latestNote.authorRole === 'Admin' ? 'Admin' : 'Note'}:{' '}
                                {latestNote.content.trim() || latestNote.title}
                              </span>
                            </button>
                          )}
                          <div className="mt-3 flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5">
                              <UserAvatar member={assignee} size="xs" />
                              <span className="text-[11px] text-slate-500 truncate max-w-[90px]">
                                {assignee?.name.split(' ')[0]}
                              </span>
                            </div>
                            <div className="flex items-center gap-2">
                              {task.comments.length > 0 && (
                                <span className="inline-flex items-center gap-0.5 text-[10px] text-[#635BDB]">
                                  <MessageSquare className="h-2.5 w-2.5" />
                                  {task.comments.length}
                                </span>
                              )}
                              <span
                                className={cn(
                                  'text-[11px] tabular-nums',
                                  overdue
                                    ? 'font-semibold text-rose-600'
                                    : 'text-slate-400'
                                )}
                              >
                                {formatMonthDay(task.dueDate)}
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* List View */}
      {viewMode === 'list' && (
        <div className="space-y-4">
          {filteredTasks.length === 0 ? (
            <EmptyState
              title="No tasks match your filters"
              description="Adjust your filters or check your assigned tasks."
              action={
                hasActiveFilters ? (
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="h-8 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700"
                  >
                    Clear Filters
                  </button>
                ) : undefined
              }
            />
          ) : (
            STATUSES.map((status) => {
              const groupTasks = filteredTasks.filter((t) => t.status === status);
              if (groupTasks.length === 0) return null;
              const isCollapsed = Boolean(collapsedGroups[status]);
              return (
                <div
                  key={status}
                  className="overflow-hidden rounded-xl border border-slate-200 bg-white"
                >
                  <button
                    type="button"
                    onClick={() =>
                      setCollapsedGroups((prev) => ({
                        ...prev,
                        [status]: !prev[status],
                      }))
                    }
                    className="flex w-full items-center justify-between border-b border-slate-100 bg-slate-50/70 px-4 py-2.5 text-left"
                  >
                    <div className="flex items-center gap-2">
                      {isCollapsed ? (
                        <ChevronRight className="h-4 w-4 text-slate-400" />
                      ) : (
                        <ChevronDown className="h-4 w-4 text-slate-400" />
                      )}
                      <StatusBadge status={status} />
                      <span className="text-xs font-medium text-slate-500 tabular-nums">
                        {groupTasks.length}
                      </span>
                    </div>
                  </button>

                  {!isCollapsed && (
                    <div className="divide-y divide-slate-100">
                      {groupTasks.map((task) => {
                        const assignee = getMemberById(task.assigneeId);
                        const project = getProjectById(task.projectId);
                        const overdue = isTaskOverdue(task);
                        const isExpanded = expandedTaskIds.has(task.id);
                        const canStatus = canChangeStatusFor(task);
                        const taskNotes = notes.filter(
                          (n) =>
                            n.taskId === task.id &&
                            Boolean(n.content.trim() || n.title.trim())
                        );
                        const latestNote = taskNotes[0];
                        const latestNoteAuthor = latestNote
                          ? getMemberById(latestNote.authorId)
                          : undefined;
                        return (
                          <div key={task.id}>
                            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 hover:bg-slate-50/70">
                              <div className="flex min-w-0 flex-1 items-center gap-3">
                                <button
                                  type="button"
                                  disabled={!canStatus}
                                  onClick={() =>
                                    void updateTaskStatus(
                                      task.id,
                                      task.status === 'Completed'
                                        ? 'Todo'
                                        : 'Completed'
                                    )
                                  }
                                  aria-label={`Toggle completion for ${task.code}`}
                                  className={cn(
                                    'flex h-4 w-4 shrink-0 items-center justify-center rounded-full border transition-colors disabled:opacity-50 disabled:cursor-not-allowed',
                                    task.status === 'Completed'
                                      ? 'border-emerald-500 bg-emerald-500 text-white'
                                      : 'border-slate-300 text-transparent hover:border-[#635BDB]'
                                  )}
                                >
                                  <CheckCircle2 className="h-3 w-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => toggleExpandedTask(task.id)}
                                  className="flex min-w-0 flex-1 flex-wrap items-center gap-2 text-left"
                                >
                                  <span className="font-mono text-[11px] text-slate-400 shrink-0">
                                    {task.code}
                                  </span>
                                  <span
                                    className={cn(
                                      'truncate text-xs font-medium hover:text-[#635BDB]',
                                      task.status === 'Completed'
                                        ? 'text-slate-400 line-through'
                                        : 'text-slate-900'
                                    )}
                                  >
                                    {task.title}
                                  </span>
                                  {latestNote && (
                                    <span
                                      title={`${latestNoteAuthor?.name ?? latestNote.authorRole}: ${latestNote.content.trim() || latestNote.title}`}
                                      className="inline-flex max-w-[260px] items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-[#5249C9] shrink-0"
                                    >
                                      <NotebookPen className="h-3 w-3 shrink-0" />
                                      <span className="truncate">
                                        {latestNote.authorRole === 'Admin'
                                          ? 'Admin'
                                          : (latestNoteAuthor?.name.split(' ')[0] ?? 'Note')}
                                        :{' '}
                                        {latestNote.content.trim() ||
                                          latestNote.title.trim()}
                                      </span>
                                      {taskNotes.length > 1 && (
                                        <span className="rounded bg-white px-1 text-[10px] text-[#5249C9]">
                                          +{taskNotes.length - 1}
                                        </span>
                                      )}
                                    </span>
                                  )}
                                </button>
                              </div>

                              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                                <span className="hidden md:inline-flex rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] text-slate-600">
                                  {project?.name}
                                </span>
                                <PriorityBadge priority={task.priority} compact />
                                <select
                                  aria-label={`Change status for ${task.code}`}
                                  disabled={!canStatus}
                                  value={task.status}
                                  onChange={(e) =>
                                    void updateTaskStatus(
                                      task.id,
                                      e.target.value as TaskStatus
                                    )
                                  }
                                  className="h-7 rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-700 disabled:bg-slate-50 disabled:text-slate-400 focus:border-[#635BDB] focus:outline-none cursor-pointer disabled:cursor-not-allowed"
                                >
                                  {STATUSES.map((s) => (
                                    <option key={s} value={s}>
                                      {s}
                                    </option>
                                  ))}
                                </select>
                                <div className="hidden sm:flex items-center gap-1.5 w-28">
                                  <UserAvatar member={assignee} size="xs" />
                                  <span className="truncate text-xs text-slate-600">
                                    {assignee?.name}
                                  </span>
                                </div>
                                <div className="flex items-center gap-1">
                                  <span
                                    className={cn(
                                      'text-xs tabular-nums',
                                      overdue
                                        ? 'font-semibold text-rose-600'
                                        : 'text-slate-500'
                                    )}
                                  >
                                    {formatMonthDay(task.dueDate)}
                                  </span>
                                  {overdue && <OverduePill />}
                                </div>

                                <div className="flex items-center gap-0.5 border-l border-slate-100 pl-2">
                                  <button
                                    type="button"
                                    onClick={() => toggleExpandedTask(task.id)}
                                    title="View comments"
                                    aria-label={`Toggle comments for ${task.code}`}
                                    aria-expanded={isExpanded}
                                    className={cn(
                                      'inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-[11px] font-medium transition-colors',
                                      isExpanded
                                        ? 'bg-indigo-50 text-[#635BDB]'
                                        : 'text-slate-500 hover:bg-slate-100'
                                    )}
                                  >
                                    <MessageSquare className="h-3.5 w-3.5" />
                                    <span className="tabular-nums">
                                      {task.comments.length}
                                    </span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => openTaskDrawer(task.id)}
                                    title="View details"
                                    aria-label={`View ${task.code}`}
                                    className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                                  >
                                    <Eye className="h-3.5 w-3.5" />
                                  </button>
                                  {permissions.canEditTask && (
                                    <button
                                      type="button"
                                      onClick={() => openEditTaskModal(task)}
                                      title="Edit task"
                                      aria-label={`Edit ${task.code}`}
                                      className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                                    >
                                      <Edit3 className="h-3.5 w-3.5" />
                                    </button>
                                  )}
                                  {permissions.canDeleteTask && (
                                    <button
                                      type="button"
                                      onClick={() => setTaskToDelete(task)}
                                      title="Delete task"
                                      aria-label={`Delete ${task.code}`}
                                      className="rounded-md p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  )}
                                </div>
                              </div>
                            </div>
                            {isExpanded && (
                              <div className="border-t border-slate-100 bg-slate-50/60 px-4 py-3">
                                <TaskInlineComments task={task} />
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {!onlyMine &&
        !permissions.isReadOnly &&
        Boolean(currentMember?.isAdminRole || permissions.canManageRoles) && (
          <TaskNotepad tasks={baseTasks} />
        )}

      {taskToDelete && (
        <ConfirmDialog
          open={Boolean(taskToDelete)}
          onClose={() => setTaskToDelete(null)}
          onConfirm={() => {
            void deleteTask(taskToDelete.id);
            setTaskToDelete(null);
          }}
          title={`Delete ${taskToDelete.code}?`}
          description={`Are you sure you want to delete "${taskToDelete.title}"?`}
          confirmLabel="Delete Task"
          variant="danger"
          noteLabel=""
        />
      )}
    </div>
  );
}
