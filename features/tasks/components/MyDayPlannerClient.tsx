'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  Calendar,
  CalendarCheck2,
  CheckCircle2,
  Clock,
  Edit3,
  Eye,
  History,
  Lock,
  Plus,
  Sun,
} from 'lucide-react';
import { useWorkspace } from '@/features/providers';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState } from '@/components/common/EmptyState';
import { PriorityBadge } from '@/components/common/PriorityBadge';
import { OverduePill, StatusBadge } from '@/components/common/StatusBadge';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { canEditTaskItem, isSelfAssignedTask } from '@/lib/auth-client';
import { todayYmdLocal } from '@/lib/domain-helpers';
import { cn, formatMonthDay, formatShortDate, formatTimestamp, isTaskOverdue } from '@/lib/utils';
import {
  carryForwardTasksAction,
  getMyDaySummaryAction,
  type MyDaySummaryDTO,
} from '../actions/planner.actions';
import type { Priority, Task, TaskStatus } from '@/types';

const STATUSES: TaskStatus[] = [
  'Todo',
  'In Progress',
  'In Review',
  'Completed',
  'Blocked',
];

const PRIORITIES: Priority[] = ['Low', 'Medium', 'High', 'Urgent'];

function addDaysYmd(ymd: string, delta: number): string {
  const dt = new Date(`${ymd}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + delta);
  return dt.toISOString().slice(0, 10);
}

export function MyDayPlannerClient() {
  const {
    tasks,
    projects,
    currentUserId,
    currentMember,
    permissions,
    getMemberById,
    getProjectById,
    createTask,
    updateTaskStatus,
    openCreateTaskModal,
    openEditTaskModal,
    openTaskDrawer,
    refreshWorkspace,
    pushToast,
  } = useWorkspace();

  const todayYmd = todayYmdLocal();
  const tomorrowYmd = addDaysYmd(todayYmd, 1);

  const [activeTab, setActiveTab] = useState<'today' | 'history'>('today');
  const [selectedDate, setSelectedDate] = useState(todayYmd);
  const [quickTitle, setQuickTitle] = useState('');
  const [quickPriority, setQuickPriority] = useState<Priority>('Medium');
  const [quickProjectId, setQuickProjectId] = useState<string>('__personal__');
  const [quickMinutes, setQuickMinutes] = useState<string>('');
  const [quickNotes, setQuickNotes] = useState<string>('');
  const [quickAdding, setQuickAdding] = useState(false);

  const [summary, setSummary] = useState<MyDaySummaryDTO | null>(null);
  const [loadingSummary, setLoadingSummary] = useState(true);
  const [carryConfirmOpen, setCarryConfirmOpen] = useState(false);
  const [carryTargetDate, setCarryTargetDate] = useState(tomorrowYmd);
  const [carrying, setCarrying] = useState(false);

  const loadSummary = useCallback(async () => {
    const res = await getMyDaySummaryAction({ date: todayYmd });
    if (res.ok) {
      setSummary(res.data);
    }
    setLoadingSummary(false);
  }, [todayYmd]);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(async () => {
      if (!active) return;
      const res = await getMyDaySummaryAction({ date: todayYmd });
      if (active && res.ok) {
        setSummary(res.data);
      }
      if (active) setLoadingSummary(false);
    });
    return () => {
      active = false;
    };
  }, [todayYmd, tasks.length]);

  const myTasks = useMemo(
    () => tasks.filter((t) => t.assigneeId === currentUserId),
    [tasks, currentUserId]
  );

  const dayTasks = useMemo(() => {
    return myTasks.filter((t) => {
      const planDate = t.plannedDate || t.startDate || t.createdAt.slice(0, 10);
      if (selectedDate === todayYmd) {
        return (
          planDate === todayYmd ||
          t.dueDate === todayYmd ||
          (t.status !== 'Completed' && t.dueDate < todayYmd)
        );
      }
      return planDate === selectedDate;
    });
  }, [myTasks, selectedDate, todayYmd]);

  const pendingTasks = useMemo(
    () => dayTasks.filter((t) => t.status !== 'Completed'),
    [dayTasks]
  );
  const completedTasks = useMemo(
    () => dayTasks.filter((t) => t.status === 'Completed'),
    [dayTasks]
  );
  const overdueCount = useMemo(
    () => pendingTasks.filter((t) => isTaskOverdue(t, todayYmd)).length,
    [pendingTasks, todayYmd]
  );

  const totalCount = dayTasks.length;
  const doneCount = completedTasks.length;
  const completionPct =
    totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;

  const carryEligibleSelfTasks = useMemo(
    () =>
      pendingTasks.filter(
        (t) =>
          isSelfAssignedTask(t, currentUserId) &&
          (t.plannedDate || t.startDate) !== carryTargetDate
      ),
    [pendingTasks, currentUserId, carryTargetDate]
  );

  const canCreateHere = permissions.canCreateTask || permissions.canCreateSelfTask;

  const handleQuickAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = quickTitle.trim();
    if (!title || quickAdding || !canCreateHere) return;
    setQuickAdding(true);
    try {
      const est = quickMinutes.trim()
        ? Math.max(1, Math.min(1440, Number(quickMinutes)))
        : null;
      const created = await createTask({
        title,
        description: '',
        projectId: quickProjectId || '__personal__',
        assigneeId: currentUserId,
        priority: quickPriority,
        status: 'Todo',
        startDate: todayYmd,
        dueDate: todayYmd,
        plannedDate: todayYmd,
        estimatedMinutes: Number.isFinite(est) ? est : null,
        plannerNotes: quickNotes.trim(),
        attachments: [],
      });
      if (created) {
        setQuickTitle('');
        setQuickMinutes('');
        setQuickNotes('');
        await loadSummary();
      }
    } finally {
      setQuickAdding(false);
    }
  };

  const handleToggleDone = async (task: Task) => {
    const nextStatus: TaskStatus =
      task.status === 'Completed' ? 'Todo' : 'Completed';
    await updateTaskStatus(task.id, nextStatus);
    void loadSummary();
  };

  const handleCarryForward = async () => {
    if (carryEligibleSelfTasks.length === 0 || carrying) return;
    setCarrying(true);
    try {
      const res = await carryForwardTasksAction({
        taskIds: carryEligibleSelfTasks.map((t) => t.id),
        targetDate: carryTargetDate,
      });
      setCarryConfirmOpen(false);
      if (!res.ok) {
        pushToast({ title: res.error, variant: 'danger' });
        return;
      }
      await Promise.all([refreshWorkspace(), loadSummary()]);
      pushToast({
        title: `Carried forward ${res.data.carriedTasks.length} unfinished task(s)`,
        description: `Planned for ${formatShortDate(carryTargetDate)} while keeping previous day history intact.`,
        variant: 'success',
      });
    } finally {
      setCarrying(false);
    }
  };

  const renderTaskRow = (task: Task) => {
    const project = getProjectById(task.projectId);
    const assigner = getMemberById(task.assignedById);
    const overdue = isTaskOverdue(task, todayYmd);
    const isSelf = isSelfAssignedTask(task, currentUserId);
    const canEditThis = canEditTaskItem(currentMember, task);
    const isDone = task.status === 'Completed';

    return (
      <div
        key={task.id}
        className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-slate-50/70"
      >
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <button
            type="button"
            disabled={!permissions.canUpdateTaskStatus || permissions.isReadOnly}
            onClick={() => void handleToggleDone(task)}
            aria-label={`Mark ${task.code} ${isDone ? 'pending' : 'completed'}`}
            className={cn(
              'flex h-4 w-4 shrink-0 items-center justify-center rounded-full border transition-colors cursor-pointer disabled:opacity-50',
              isDone
                ? 'border-emerald-500 bg-emerald-500 text-white'
                : 'border-slate-300 text-transparent hover:border-[#635BDB]'
            )}
          >
            <CheckCircle2 className="h-3 w-3" />
          </button>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-[11px] text-slate-400">
                {task.code}
              </span>
              <button
                type="button"
                onClick={() => openTaskDrawer(task.id)}
                className={cn(
                  'truncate text-left text-xs font-medium hover:text-[#635BDB]',
                  isDone ? 'text-slate-400 line-through' : 'text-slate-900'
                )}
              >
                {task.title}
              </button>
              {isSelf ? (
                <span className="inline-flex items-center rounded border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-[10px] font-medium text-[#5249C9]">
                  Self Created
                </span>
              ) : (
                <span
                  title={`Assigned by ${assigner?.name ?? 'Admin'}. Details are read-only.`}
                  className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-medium text-slate-600"
                >
                  <Lock className="h-2.5 w-2.5" />
                  Assigned
                </span>
              )}
              {task.carriedForwardFromId && (
                <span className="inline-flex items-center gap-1 rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-700">
                  Carried Forward
                </span>
              )}
            </div>
            {(task.plannerNotes || task.estimatedMinutes || task.completedAt) && (
              <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                {task.estimatedMinutes && (
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3 w-3 text-slate-400" />
                    {task.estimatedMinutes}m est.
                  </span>
                )}
                {task.plannerNotes && (
                  <span className="truncate max-w-[360px] text-slate-500">
                    {task.plannerNotes}
                  </span>
                )}
                {isDone && task.completedAt && (
                  <span className="text-emerald-600">
                    Done {formatTimestamp(task.completedAt)}
                  </span>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {project && (
            <span className="hidden md:inline-flex rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] text-slate-600">
              {project.name}
            </span>
          )}
          <PriorityBadge priority={task.priority} compact />
          <select
            aria-label={`Change status for ${task.code}`}
            disabled={!permissions.canUpdateTaskStatus || permissions.isReadOnly}
            value={task.status}
            onChange={(e) => {
              void updateTaskStatus(task.id, e.target.value as TaskStatus).then(() =>
                loadSummary()
              );
            }}
            className="h-7 rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-700 focus:border-[#635BDB] focus:outline-none cursor-pointer"
          >
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <div className="flex items-center gap-1 text-xs tabular-nums">
            <span className={overdue ? 'font-semibold text-rose-600' : 'text-slate-500'}>
              {formatMonthDay(task.dueDate)}
            </span>
            {overdue && <OverduePill />}
          </div>
          <div className="flex items-center gap-0.5 border-l border-slate-100 pl-2">
            <button
              type="button"
              onClick={() => openTaskDrawer(task.id)}
              title="View details"
              aria-label={`View ${task.code}`}
              className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <Eye className="h-3.5 w-3.5" />
            </button>
            {canEditThis && (
              <button
                type="button"
                onClick={() => openEditTaskModal(task)}
                title="Edit self-created task"
                aria-label={`Edit ${task.code}`}
                className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <Edit3 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <PageHeader
        title="My Day"
        subtitle={`Daily work planner for ${formatShortDate(selectedDate)} — plan your morning tasks and close out pending items before logging off.`}
        badge={
          <span className="inline-flex items-center gap-1.5 rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-[#5249C9] tabular-nums">
            <Sun className="h-3.5 w-3.5" />
            {doneCount} of {totalCount} tasks completed
          </span>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              aria-label="Select planner date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value || todayYmd)}
              className="h-9 rounded-[10px] border border-slate-200 bg-white px-2.5 text-xs text-slate-700"
            />
            {selectedDate !== todayYmd && (
              <button
                type="button"
                onClick={() => setSelectedDate(todayYmd)}
                className="h-9 rounded-[10px] border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Jump to Today
              </button>
            )}
            {canCreateHere && (
              <button
                type="button"
                onClick={() => openCreateTaskModal()}
                className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#635BDB] px-3.5 text-xs font-medium text-white hover:bg-[#5249C9]"
              >
                <Plus className="h-3.5 w-3.5" />
                Add My Task
              </button>
            )}
          </div>
        }
      />

      {/* Today's Overview Stats */}
      <section aria-label="Today overview" className="grid grid-cols-2 gap-3.5 sm:grid-cols-5">
        <div className="rounded-xl border border-slate-200 bg-white p-3.5">
          <p className="text-[11px] font-medium text-slate-500">Total Planned</p>
          <p className="mt-1 text-xl font-semibold text-slate-900 tabular-nums">{totalCount}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5">
          <p className="text-[11px] font-medium text-slate-500">Completed</p>
          <p className="mt-1 text-xl font-semibold text-emerald-600 tabular-nums">{doneCount}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5">
          <p className="text-[11px] font-medium text-slate-500">Pending</p>
          <p className="mt-1 text-xl font-semibold text-amber-600 tabular-nums">{pendingTasks.length}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5">
          <p className="text-[11px] font-medium text-slate-500">Overdue</p>
          <p className="mt-1 text-xl font-semibold text-rose-600 tabular-nums">{overdueCount}</p>
        </div>
        <div className="col-span-2 sm:col-span-1 rounded-xl border border-slate-200 bg-white p-3.5">
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
            <span>Completion</span>
            <span className="font-semibold text-slate-900 tabular-nums">{completionPct}%</span>
          </div>
          <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-[#635BDB] transition-all"
              style={{ width: `${completionPct}%` }}
            />
          </div>
        </div>
      </section>

      {/* Switcher Tabs */}
      <div className="inline-flex rounded-[10px] border border-slate-200 bg-slate-50 p-0.5">
        <button
          type="button"
          onClick={() => setActiveTab('today')}
          className={cn(
            'inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium cursor-pointer',
            activeTab === 'today'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-500 hover:text-slate-800'
          )}
        >
          <CalendarCheck2 className="h-3.5 w-3.5" />
          Daily Plan & Check-Off
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('history')}
          className={cn(
            'inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium cursor-pointer',
            activeTab === 'history'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-500 hover:text-slate-800'
          )}
        >
          <History className="h-3.5 w-3.5" />
          Task History & Productivity
        </button>
      </div>

      {activeTab === 'today' ? (
        <div className="space-y-5">
          {/* Morning Planning Quick Add */}
          {canCreateHere && selectedDate === todayYmd && (
            <form
              onSubmit={(e) => void handleQuickAdd(e)}
              className="rounded-xl border border-indigo-200/80 bg-gradient-to-r from-indigo-50/50 via-white to-white p-4 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-xs font-semibold text-slate-900">
                    Morning Planning Quick-Add ({formatShortDate(todayYmd)})
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Add self-assigned tasks you intend to finish today. Assigned Admin tasks stay read-only for details.
                  </p>
                </div>
                {carryEligibleSelfTasks.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setCarryTargetDate(tomorrowYmd);
                      setCarryConfirmOpen(true);
                    }}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 text-xs font-medium text-amber-800 hover:bg-amber-100"
                  >
                    <ArrowRight className="h-3.5 w-3.5" />
                    Carry Forward Unfinished ({carryEligibleSelfTasks.length})
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                <input
                  type="text"
                  value={quickTitle}
                  onChange={(e) => setQuickTitle(e.target.value)}
                  placeholder="e.g., Complete client research, Update CRM leads..."
                  className="h-9 sm:col-span-5 rounded-[10px] border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#635BDB] focus:outline-none"
                />
                <select
                  aria-label="Project"
                  value={quickProjectId}
                  onChange={(e) => setQuickProjectId(e.target.value)}
                  className="h-9 sm:col-span-2 rounded-[10px] border border-slate-200 bg-white px-2.5 text-xs text-slate-700"
                >
                  <option value="__personal__">My Daily Plan</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Priority"
                  value={quickPriority}
                  onChange={(e) => setQuickPriority(e.target.value as Priority)}
                  className="h-9 sm:col-span-2 rounded-[10px] border border-slate-200 bg-white px-2.5 text-xs text-slate-700"
                >
                  {PRIORITIES.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={1}
                  max={1440}
                  value={quickMinutes}
                  onChange={(e) => setQuickMinutes(e.target.value)}
                  placeholder="Est mins"
                  className="h-9 sm:col-span-1 rounded-[10px] border border-slate-200 bg-white px-2.5 text-xs text-slate-700"
                />
                <button
                  type="submit"
                  disabled={!quickTitle.trim() || quickAdding}
                  className="inline-flex h-9 sm:col-span-2 items-center justify-center gap-1.5 rounded-[10px] bg-[#635BDB] px-3 text-xs font-medium text-white hover:bg-[#5249C9] disabled:opacity-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add to My Day
                </button>
              </div>
              <input
                type="text"
                value={quickNotes}
                onChange={(e) => setQuickNotes(e.target.value)}
                placeholder="Optional morning note or reminder for this task..."
                className="h-8 w-full rounded-lg border border-slate-200/80 bg-white px-3 text-[11px] text-slate-700 placeholder:text-slate-400 focus:border-[#635BDB] focus:outline-none"
              />
            </form>
          )}

          {/* Pending Tasks Section */}
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/70 px-4 py-2.5">
              <div className="flex items-center gap-2">
                <StatusBadge status="Todo" />
                <span className="text-xs font-semibold text-slate-800">
                  Pending Tasks
                </span>
                <span className="text-xs text-slate-500 tabular-nums">
                  ({pendingTasks.length})
                </span>
              </div>
              {carryEligibleSelfTasks.length > 0 && selectedDate !== todayYmd && (
                <button
                  type="button"
                  onClick={() => {
                    setCarryTargetDate(todayYmd);
                    setCarryConfirmOpen(true);
                  }}
                  className="inline-flex h-7 items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 text-[11px] font-medium text-amber-800 hover:bg-amber-100"
                >
                  <ArrowRight className="h-3 w-3" />
                  Carry Forward to Today
                </button>
              )}
            </div>
            {pendingTasks.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  title="No pending tasks for this date"
                  description="Add a self-assigned task above or pick another date in your planner."
                />
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {pendingTasks.map(renderTaskRow)}
              </div>
            )}
          </div>

          {/* Completed Tasks Section */}
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/70 px-4 py-2.5">
              <div className="flex items-center gap-2">
                <StatusBadge status="Completed" />
                <span className="text-xs font-semibold text-slate-800">
                  Completed Tasks
                </span>
                <span className="text-xs text-slate-500 tabular-nums">
                  ({completedTasks.length})
                </span>
              </div>
              <span className="text-[11px] font-medium text-emerald-700">
                {doneCount} of {totalCount} completed ({completionPct}%)
              </span>
            </div>
            {completedTasks.length === 0 ? (
              <p className="px-4 py-6 text-center text-xs text-slate-400">
                Check off completed items above as you finish your day.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {completedTasks.map(renderTaskRow)}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          {loadingSummary && !summary ? (
            <div className="space-y-4">
              <div className="h-36 animate-pulse rounded-xl border border-slate-200 bg-white" />
              <div className="h-64 animate-pulse rounded-xl border border-slate-200 bg-white" />
            </div>
          ) : summary ? (
            <>
              {/* 7-Day Weekly Productivity Summary */}
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <div className="mb-4 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <BarChart3 className="h-4 w-4 text-[#635BDB]" />
                    <h2 className="text-xs font-semibold text-slate-900">
                      7-Day Productivity Summary
                    </h2>
                  </div>
                  <span className="text-[11px] text-slate-500">
                    Real completed vs planned tasks per day
                  </span>
                </div>
                <div className="grid grid-cols-7 gap-2.5 items-end h-32 pt-2">
                  {summary.weeklySummary.map((day) => {
                    const maxVal = Math.max(
                      1,
                      ...summary.weeklySummary.map((d) => d.plannedCount)
                    );
                    const plannedHeight = Math.max(8, Math.round((day.plannedCount / maxVal) * 100));
                    const completedHeight =
                      day.plannedCount > 0
                        ? Math.round((day.completedCount / day.plannedCount) * plannedHeight)
                        : 0;
                    return (
                      <button
                        key={day.date}
                        type="button"
                        onClick={() => {
                          setSelectedDate(day.date);
                          setActiveTab('today');
                        }}
                        className="group flex h-full flex-col items-center justify-end gap-1.5 text-center"
                      >
                        <span className="text-[10px] font-semibold text-slate-600 tabular-nums">
                          {day.completedCount}/{day.plannedCount}
                        </span>
                        <div className="relative flex h-20 w-full max-w-[38px] items-end overflow-hidden rounded-md bg-slate-100">
                          <div
                            className="w-full rounded-t-md bg-indigo-200 transition-all group-hover:bg-indigo-300"
                            style={{ height: `${plannedHeight}%` }}
                          />
                          <div
                            className="absolute bottom-0 left-0 right-0 rounded-t-md bg-[#635BDB]"
                            style={{ height: `${completedHeight}%` }}
                          />
                        </div>
                        <span className="text-[11px] font-medium text-slate-600">
                          {day.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Date-based History Table */}
              <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/70 px-4 py-2.5">
                  <div className="flex items-center gap-2">
                    <Calendar className="h-4 w-4 text-slate-500" />
                    <span className="text-xs font-semibold text-slate-900">
                      Daily Plan History
                    </span>
                  </div>
                  <span className="text-[11px] text-slate-500">
                    Click any row to open that day&apos;s tasks
                  </span>
                </div>
                {summary.historyByDate.length === 0 ? (
                  <div className="p-6">
                    <EmptyState
                      title="No daily plan history yet"
                      description="Create your first self-assigned task or complete an assigned task to populate daily history."
                    />
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-100 bg-slate-50/50 text-[11px] font-medium text-slate-500">
                        <tr>
                          <th className="px-4 py-2.5">Date</th>
                          <th className="px-4 py-2.5">Planned</th>
                          <th className="px-4 py-2.5">Completed</th>
                          <th className="px-4 py-2.5">Pending</th>
                          <th className="px-4 py-2.5">Self Created</th>
                          <th className="px-4 py-2.5">Assigned</th>
                          <th className="px-4 py-2.5">Carried Forward</th>
                          <th className="px-4 py-2.5">Completion %</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {summary.historyByDate.map((row) => (
                          <tr
                            key={row.date}
                            onClick={() => {
                              setSelectedDate(row.date);
                              setActiveTab('today');
                            }}
                            className="cursor-pointer hover:bg-slate-50/80"
                          >
                            <td className="px-4 py-2.5 font-medium text-slate-900">
                              {formatShortDate(row.date)}
                              {row.date === todayYmd && (
                                <span className="ml-1.5 rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] text-[#5249C9]">
                                  Today
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-2.5 tabular-nums">{row.plannedCount}</td>
                            <td className="px-4 py-2.5 font-semibold text-emerald-600 tabular-nums">
                              {row.completedCount}
                            </td>
                            <td className="px-4 py-2.5 text-amber-600 tabular-nums">
                              {row.pendingCount}
                            </td>
                            <td className="px-4 py-2.5 tabular-nums">{row.selfCreatedCount}</td>
                            <td className="px-4 py-2.5 tabular-nums">{row.adminAssignedCount}</td>
                            <td className="px-4 py-2.5 tabular-nums">{row.carryForwardCount}</td>
                            <td className="px-4 py-2.5 font-semibold text-slate-800 tabular-nums">
                              {row.completionRate}%
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          ) : null}
        </div>
      )}

      <ConfirmDialog
        open={carryConfirmOpen}
        onClose={() => setCarryConfirmOpen(false)}
        onConfirm={() => void handleCarryForward()}
        title={`Carry forward ${carryEligibleSelfTasks.length} unfinished self-created task(s)?`}
        description={`This creates a planned follow-up on ${formatShortDate(carryTargetDate)} while keeping yesterday's pending history and original creation date intact.`}
        confirmLabel={carrying ? 'Carrying Forward...' : 'Carry Forward'}
        variant="primary"
        noteLabel=""
      />
    </div>
  );
}
