'use client';

import React, { useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import {
  ArrowUpDown,
  CalendarCheck2,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  Edit3,
  Eye,
  Kanban,
  LayoutList,
  Lock,
  MessageSquare,
  NotebookPen,
  Plus,
  RotateCcw,
  Sun,
  Trash2,
  Users,
} from 'lucide-react';
import { useWorkspace } from '@/features/providers';
import { canDeleteTaskItem, canEditTaskItem, isSelfAssignedTask } from '@/lib/auth-client';
import { todayYmdLocal } from '@/lib/domain-helpers';
import { PageHeader } from '@/components/common/PageHeader';
import { SearchInput } from '@/components/common/SearchInput';
import { FilterDropdown } from '@/components/common/FilterDropdown';
import { Modal } from '@/components/common/Modal';
import { OverduePill, StatusBadge } from '@/components/common/StatusBadge';
import { PriorityBadge } from '@/components/common/PriorityBadge';
import { UserAvatar } from '@/components/common/UserAvatar';
import { EmptyState } from '@/components/common/EmptyState';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { PanelLoadingFallback } from '@/components/common/LazyFallback';
import { getMyDaySummaryAction, type MyDaySummaryDTO } from '../actions/planner.actions';

const TaskInlineComments = dynamic(
  () => import('./TaskInlineComments').then((m) => m.TaskInlineComments),
  { ssr: false }
);
const TaskNotepad = dynamic(
  () => import('./TaskNotepad').then((m) => m.TaskNotepad),
  { ssr: false, loading: () => <PanelLoadingFallback /> }
);
const TaskKanbanBoard = dynamic(
  () => import('./TaskKanbanBoard').then((m) => m.TaskKanbanBoard),
  { ssr: false, loading: () => <PanelLoadingFallback /> }
);
import { Priority, Task, TaskStatus } from '@/types';
import {
  cn,
  exportTasksToCsv,
  formatMonthDay,
  formatShortDate,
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
    createTask,
    updateTaskStatus,
    deleteTask,
    pushToast,
    settings,
  } = useWorkspace();

  const todayYmd = todayYmdLocal();
  const [viewMode, setViewMode] = useState<ViewMode>(
    settings.defaultTaskView === 'kanban' ? 'kanban' : 'list'
  );
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [projectFilter, setProjectFilter] = useState('all');
  const [assigneeFilter, setAssigneeFilter] = useState('all');
  const [sourceFilter, setSourceFilter] = useState('all');
  const [dueFilter, setDueFilter] = useState('all');
  const [sortKey, setSortKey] = useState<SortKey>('dueDate');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [expandedTaskIds, setExpandedTaskIds] = useState<Set<string>>(new Set());
  const [taskToDelete, setTaskToDelete] = useState<Task | null>(null);
  const [quickTitle, setQuickTitle] = useState('');
  const [quickPriority, setQuickPriority] = useState<Priority>('Medium');
  const [quickProjectId, setQuickProjectId] = useState('');
  const [quickAdding, setQuickAdding] = useState(false);
  const [showEmpSummaries, setShowEmpSummaries] = useState(false);
  const [inspectedSummary, setInspectedSummary] = useState<MyDaySummaryDTO | null>(null);
  const [loadingEmpSummary, setLoadingEmpSummary] = useState(false);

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

  const notesByTaskId = useMemo(() => {
    const map = new Map<string, (typeof notes)[number][]>();
    for (const n of notes) {
      if (!n.taskId || !(n.content.trim() || n.title.trim())) continue;
      const list = map.get(n.taskId);
      if (list) list.push(n);
      else map.set(n.taskId, [n]);
    }
    return map;
  }, [notes]);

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
        if (sourceFilter !== 'all') {
          const isSelf = isSelfAssignedTask(t, t.assigneeId);
          if (sourceFilter === 'SELF_ASSIGNED' && !isSelf) return false;
          if (sourceFilter === 'ADMIN_ASSIGNED' && isSelf) return false;
        }
        if (dueFilter === 'overdue' && !isTaskOverdue(t, todayYmd)) return false;
        if (dueFilter === 'today' && t.dueDate !== todayYmd) return false;
        if (dueFilter === 'week' && !isDueWithinDays(t.dueDate, 7, todayYmd)) return false;
        if (dueFilter === 'upcoming' && t.dueDate < todayYmd) return false;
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
    sourceFilter,
    dueFilter,
    sortKey,
    sortDir,
    onlyMine,
    todayYmd,
    getProjectById,
  ]);

  const employeeDailyRows = useMemo(() => {
    if (onlyMine) return [];
    const map = new Map<
      string,
      {
        userId: string;
        name: string;
        roleTitle: string;
        plannedToday: number;
        completedToday: number;
        selfCreatedTotal: number;
      }
    >();
    for (const t of baseTasks) {
      const m = getMemberById(t.assigneeId);
      if (!m) continue;
      const cur = map.get(t.assigneeId) ?? {
        userId: t.assigneeId,
        name: m.name,
        roleTitle: m.roleTitle,
        plannedToday: 0,
        completedToday: 0,
        selfCreatedTotal: 0,
      };
      const isSelf = isSelfAssignedTask(t, t.assigneeId);
      if (isSelf) cur.selfCreatedTotal += 1;
      const planDate = t.plannedDate || t.startDate || t.createdAt.slice(0, 10);
      if (planDate === todayYmd || t.dueDate === todayYmd) {
        cur.plannedToday += 1;
        if (t.status === 'Completed') cur.completedToday += 1;
      }
      map.set(t.assigneeId, cur);
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [onlyMine, baseTasks, getMemberById, todayYmd]);

  const handleInspectEmployeeSummary = async (employeeId: string) => {
    setLoadingEmpSummary(true);
    try {
      const res = await getMyDaySummaryAction({ employeeId, date: todayYmd });
      if (!res.ok) {
        pushToast({ title: res.error, variant: 'danger' });
        return;
      }
      setInspectedSummary(res.data);
    } finally {
      setLoadingEmpSummary(false);
    }
  };

  const canCreateHere = permissions.canCreateTask || permissions.canCreateSelfTask;
  const resolvedQuickProjectId = quickProjectId || projects[0]?.id || '__personal__';
  const todaysPlanTasks = useMemo(
    () =>
      baseTasks.filter(
        (t) => t.dueDate === todayYmd || t.startDate === todayYmd
      ),
    [baseTasks, todayYmd]
  );
  const todaysCompletedCount = todaysPlanTasks.filter(
    (t) => t.status === 'Completed'
  ).length;

  const handleQuickPlanSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = quickTitle.trim();
    if (!title || quickAdding || !canCreateHere) return;
    setQuickAdding(true);
    try {
      const created = await createTask({
        title,
        description: '',
        projectId: resolvedQuickProjectId,
        assigneeId: currentUserId,
        priority: quickPriority,
        status: 'Todo',
        startDate: todayYmd,
        dueDate: todayYmd,
        attachments: [],
      });
      if (created) {
        setQuickTitle('');
      }
    } finally {
      setQuickAdding(false);
    }
  };

  const hasActiveFilters =
    Boolean(search) ||
    statusFilter !== 'all' ||
    priorityFilter !== 'all' ||
    projectFilter !== 'all' ||
    assigneeFilter !== 'all' ||
    sourceFilter !== 'all' ||
    dueFilter !== 'all';

  const clearFilters = () => {
    setSearch('');
    setStatusFilter('all');
    setPriorityFilter('all');
    setProjectFilter('all');
    setAssigneeFilter('all');
    setSourceFilter('all');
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
            {onlyMine && !permissions.isReadOnly && (
              <Link
                href="/dashboard/my-day"
                className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-indigo-200 bg-indigo-50 px-3 text-xs font-medium text-[#5249C9] hover:bg-indigo-100"
              >
                <Sun className="h-3.5 w-3.5" />
                My Day Planner
              </Link>
            )}
            <button
              type="button"
              onClick={handleExport}
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5 text-slate-500" />
              Export CSV
            </button>
            {(permissions.canCreateTask || (onlyMine && permissions.canCreateSelfTask)) && (
              <button
                type="button"
                onClick={() => openCreateTaskModal()}
                className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#635BDB] px-3.5 text-xs font-medium text-white hover:bg-[#5249C9]"
              >
                <Plus className="h-3.5 w-3.5" />
                {onlyMine ? '+ Add My Task' : permissions.canCreateTask ? 'Create Task' : 'Add My Task'}
              </button>
            )}
          </>
        }
      />

      {onlyMine && !permissions.isReadOnly && canCreateHere && (
        <form
          onSubmit={(e) => void handleQuickPlanSubmit(e)}
          className="flex flex-col gap-3 rounded-xl border border-indigo-200/80 bg-gradient-to-r from-indigo-50/60 via-white to-white p-3.5 shadow-2xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#635BDB]/10 text-[#635BDB]">
                <CalendarCheck2 className="h-4 w-4" />
              </span>
              <div>
                <h2 className="text-xs font-semibold text-slate-900">
                  Today&apos;s Daily Plan ({formatShortDate(todayYmd)})
                </h2>
                <p className="text-[11px] text-slate-500">
                  Plan self-assigned tasks in the morning and check them off before logging off. Admin-assigned task details stay locked.
                </p>
              </div>
            </div>
            <span
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tabular-nums',
                todaysPlanTasks.length > 0 &&
                  todaysCompletedCount === todaysPlanTasks.length
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                  : 'border-slate-200 bg-white text-slate-700'
              )}
            >
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
              {todaysCompletedCount} / {todaysPlanTasks.length} done today
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={quickTitle}
              onChange={(e) => setQuickTitle(e.target.value)}
              placeholder="What will you complete today? (e.g., Audit weekly client checklist)"
              className="h-9 min-w-[220px] flex-1 rounded-[10px] border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#635BDB] focus:outline-none focus:ring-2 focus:ring-[#635BDB]/15"
            />
            {projects.length > 1 && (
              <select
                aria-label="Project for daily task"
                value={resolvedQuickProjectId}
                onChange={(e) => setQuickProjectId(e.target.value)}
                className="h-9 rounded-[10px] border border-slate-200 bg-white px-2.5 text-xs text-slate-700 focus:border-[#635BDB] focus:outline-none"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            )}
            <select
              aria-label="Priority for daily task"
              value={quickPriority}
              onChange={(e) => setQuickPriority(e.target.value as Priority)}
              className="h-9 rounded-[10px] border border-slate-200 bg-white px-2.5 text-xs text-slate-700 focus:border-[#635BDB] focus:outline-none"
            >
              {PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
            <button
              type="submit"
              disabled={!quickTitle.trim() || quickAdding}
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#635BDB] px-3.5 text-xs font-medium text-white hover:bg-[#5249C9] disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" />
              Add for Today
            </button>
          </div>
        </form>
      )}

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
            label="Source"
            value={sourceFilter}
            onChange={setSourceFilter}
            options={[
              { label: 'All Sources', value: 'all' },
              { label: 'Assigned', value: 'ADMIN_ASSIGNED' },
              { label: 'Self Created', value: 'SELF_ASSIGNED' },
            ]}
          />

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

      {/* Admin / Manager Daily Employee Planner Summary */}
      {!onlyMine &&
        (activeRole === 'ADMIN' || activeRole === 'MANAGER' || activeRole === 'TEAM_LEAD') &&
        employeeDailyRows.length > 0 && (
          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <button
              type="button"
              onClick={() => setShowEmpSummaries((v) => !v)}
              className="flex w-full items-center justify-between px-4 py-2.5 text-left bg-slate-50/70 hover:bg-slate-50"
            >
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                <Users className="h-3.5 w-3.5 text-[#635BDB]" />
                Employee Self-Task &amp; Daily Completion Summaries ({employeeDailyRows.length})
              </div>
              <span className="text-[11px] text-slate-500">
                {showEmpSummaries ? 'Hide' : 'Show'}
              </span>
            </button>
            {showEmpSummaries && (
              <div className="grid grid-cols-1 gap-2.5 p-3.5 sm:grid-cols-2 lg:grid-cols-4 border-t border-slate-100">
                {employeeDailyRows.map((emp) => {
                  const pct =
                    emp.plannedToday > 0
                      ? Math.round((emp.completedToday / emp.plannedToday) * 100)
                      : 0;
                  return (
                    <div
                      key={emp.userId}
                      className="rounded-lg border border-slate-200 p-3 text-xs space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-slate-900">{emp.name}</p>
                          <p className="truncate text-[11px] text-slate-500">{emp.roleTitle}</p>
                        </div>
                        <button
                          type="button"
                          disabled={loadingEmpSummary}
                          onClick={() => void handleInspectEmployeeSummary(emp.userId)}
                          className="shrink-0 rounded-md border border-slate-200 px-2 py-1 text-[11px] font-medium text-[#635BDB] hover:bg-indigo-50"
                        >
                          History
                        </button>
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-slate-600">
                        <span>Today: {emp.completedToday}/{emp.plannedToday} ({pct}%)</span>
                        <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-medium text-[#5249C9]">
                          {emp.selfCreatedTotal} self-created
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

      {/* Kanban View */}
      {viewMode === 'kanban' && (
        <TaskKanbanBoard
          tasks={filteredTasks}
          notes={notes}
          isReadOnly={permissions.isReadOnly}
          canChangeStatusFor={canChangeStatusFor}
          getMemberById={getMemberById}
          getProjectById={getProjectById}
          onUpdateStatus={updateTaskStatus}
          onOpenTask={openTaskDrawer}
        />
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
                        const assigner = getMemberById(task.assignedById);
                        const project = getProjectById(task.projectId);
                        const overdue = isTaskOverdue(task, todayYmd);
                        const isExpanded = expandedTaskIds.has(task.id);
                        const canStatus = canChangeStatusFor(task);
                        const canEditThisTask = canEditTaskItem(currentMember, task);
                        const canDeleteThisTask = canDeleteTaskItem(currentMember, task);
                        const taskNotes = notesByTaskId.get(task.id) ?? [];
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
                                  {isSelfAssignedTask(task, task.assigneeId) ? (
                                    <span className="inline-flex items-center rounded border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-[10px] font-medium text-[#5249C9] shrink-0">
                                      Self Created
                                    </span>
                                  ) : (
                                    <span
                                      title={`Assigned by ${assigner?.name ?? 'Admin'}.`}
                                      className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-medium text-slate-500 shrink-0"
                                    >
                                      {activeRole === 'EMPLOYEE' && <Lock className="h-2.5 w-2.5" />}
                                      Assigned
                                    </span>
                                  )}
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
                                  {canEditThisTask && (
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
                                  {canDeleteThisTask && (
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

      <Modal
        open={Boolean(inspectedSummary)}
        onClose={() => setInspectedSummary(null)}
        title={
          inspectedSummary
            ? `Daily Plan History · ${inspectedSummary.employeeName}`
            : 'Daily Plan History'
        }
        subtitle="Real database records across assigned and self-created daily plans."
        maxWidth="620px"
      >
        {inspectedSummary && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-4 gap-2.5">
              <div className="rounded-lg border border-slate-200 p-2.5">
                <p className="text-[11px] text-slate-500">Planned Today</p>
                <p className="mt-0.5 text-base font-semibold text-slate-900">
                  {inspectedSummary.todayStats.totalPlanned}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 p-2.5">
                <p className="text-[11px] text-slate-500">Completed</p>
                <p className="mt-0.5 text-base font-semibold text-emerald-600">
                  {inspectedSummary.todayStats.completedCount}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 p-2.5">
                <p className="text-[11px] text-slate-500">Self Created</p>
                <p className="mt-0.5 text-base font-semibold text-[#5249C9]">
                  {inspectedSummary.todayStats.selfCreatedCount}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 p-2.5">
                <p className="text-[11px] text-slate-500">Completion %</p>
                <p className="mt-0.5 text-base font-semibold text-slate-900">
                  {inspectedSummary.todayStats.completionRate}%
                </p>
              </div>
            </div>

            {inspectedSummary.historyByDate.length === 0 ? (
              <p className="py-4 text-center text-slate-400">
                No recorded daily plan entries yet.
              </p>
            ) : (
              <div className="max-h-64 overflow-y-auto rounded-lg border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-100 bg-slate-50 text-[11px] text-slate-500">
                    <tr>
                      <th className="px-3 py-2">Date</th>
                      <th className="px-3 py-2">Planned</th>
                      <th className="px-3 py-2">Completed</th>
                      <th className="px-3 py-2">Self</th>
                      <th className="px-3 py-2">Assigned</th>
                      <th className="px-3 py-2">%</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {inspectedSummary.historyByDate.map((row) => (
                      <tr key={row.date}>
                        <td className="px-3 py-2 font-medium text-slate-900">{formatShortDate(row.date)}</td>
                        <td className="px-3 py-2">{row.plannedCount}</td>
                        <td className="px-3 py-2 text-emerald-600 font-semibold">{row.completedCount}</td>
                        <td className="px-3 py-2">{row.selfCreatedCount}</td>
                        <td className="px-3 py-2">{row.adminAssignedCount}</td>
                        <td className="px-3 py-2 font-semibold">{row.completionRate}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
