'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import {
  ArrowRight,
  CalendarCheck2,
  History,
  Plus,
  Sun,
} from 'lucide-react';
import { useWorkspace } from '@/features/providers';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState } from '@/components/common/EmptyState';
import { StatusBadge } from '@/components/common/StatusBadge';
import { ProgressBar } from '@/components/common/ProgressBar';
import {
  OverlayLoadingFallback,
  PanelLoadingFallback,
} from '@/components/common/LazyFallback';
import { canEditTaskItem, isSelfAssignedTask } from '@/lib/auth-client';
import { isPersonalDailyPlanProject, todayYmdLocal } from '@/lib/domain-helpers';
import { cn, formatShortDate, isTaskOverdue } from '@/lib/utils';
import {
  carryForwardTasksAction,
  getMyDaySummaryAction,
  type MyDaySummaryDTO,
} from '../actions';
import { parseEstimatedDurationToMinutes } from '../lib/duration';
import { MyDayTaskRow } from './MyDayTaskRow';
import type { Priority, Task, TaskStatus } from '@/types';

const MyDayHistoryTab = dynamic(
  () => import('./MyDayHistoryTab').then((m) => m.MyDayHistoryTab),
  { ssr: false, loading: () => <PanelLoadingFallback /> }
);
const ConfirmDialog = dynamic(
  () => import('@/components/common/ConfirmDialog').then((m) => m.ConfirmDialog),
  { ssr: false, loading: () => <OverlayLoadingFallback /> }
);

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
    upsertTasksInState,
    pushToast,
  } = useWorkspace();

  const todayYmd = todayYmdLocal();
  const tomorrowYmd = addDaysYmd(todayYmd, 1);

  const [activeTab, setActiveTab] = useState<'today' | 'history'>('today');
  const [selectedDate, setSelectedDate] = useState(todayYmd);
  const selectableProjects = useMemo(
    () => projects.filter((p) => !isPersonalDailyPlanProject(p)),
    [projects]
  );

  const [quickTitle, setQuickTitle] = useState('');
  const [quickPriority, setQuickPriority] = useState<Priority>('Medium');
  const [quickProjectId, setQuickProjectId] = useState<string>('__personal__');
  const [quickMinutes, setQuickMinutes] = useState<string>('');
  const [quickNotes, setQuickNotes] = useState<string>('');
  const [quickAdding, setQuickAdding] = useState(false);

  const [summary, setSummary] = useState<MyDaySummaryDTO | null>(null);
  const [loadingSummary, setLoadingSummary] = useState(false);
  const [carryConfirmOpen, setCarryConfirmOpen] = useState(false);
  const [carryTargetDate, setCarryTargetDate] = useState(tomorrowYmd);
  const [carrying, setCarrying] = useState(false);

  const loadSummary = useCallback(async () => {
    setLoadingSummary(true);
    const res = await getMyDaySummaryAction({ date: todayYmd });
    if (res.ok) {
      setSummary(res.data);
    }
    setLoadingSummary(false);
  }, [todayYmd]);

  useEffect(() => {
    if (activeTab !== 'history') return;
    let active = true;
    void Promise.resolve().then(async () => {
      if (!active) return;
      setLoadingSummary(true);
      const res = await getMyDaySummaryAction({ date: todayYmd });
      if (active && res.ok) {
        setSummary(res.data);
      }
      if (active) setLoadingSummary(false);
    });
    return () => {
      active = false;
    };
  }, [activeTab, todayYmd, tasks.length]);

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

  const { pendingTasks, completedTasks, overdueCount } = useMemo(() => {
    const pending: Task[] = [];
    const completed: Task[] = [];
    let overdue = 0;
    for (const t of dayTasks) {
      if (t.status === 'Completed') {
        completed.push(t);
      } else {
        pending.push(t);
        if (isTaskOverdue(t, todayYmd)) overdue += 1;
      }
    }
    return {
      pendingTasks: pending,
      completedTasks: completed,
      overdueCount: overdue,
    };
  }, [dayTasks, todayYmd]);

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
  const canUpdateStatus =
    Boolean(permissions.canUpdateTaskStatus) && !permissions.isReadOnly;

  const handleQuickAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = quickTitle.trim();
    if (!title || quickAdding || !canCreateHere) return;
    const parsedEst = parseEstimatedDurationToMinutes(quickMinutes);
    if (!parsedEst.ok) {
      pushToast({
        title: 'Invalid estimated time',
        description: parsedEst.error,
        variant: 'danger',
      });
      return;
    }
    setQuickAdding(true);
    try {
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
        estimatedMinutes: parsedEst.minutes,
        plannerNotes: quickNotes.trim(),
        attachments: [],
      });
      if (created) {
        setQuickTitle('');
        setQuickMinutes('');
        setQuickNotes('');
        if (activeTab === 'history') {
          await loadSummary();
        }
      }
    } finally {
      setQuickAdding(false);
    }
  };

  const handleToggleDone = useCallback(
    (task: Task) => {
      const nextStatus: TaskStatus =
        task.status === 'Completed' ? 'Todo' : 'Completed';
      void updateTaskStatus(task.id, nextStatus).then(() => {
        if (activeTab === 'history') void loadSummary();
      });
    },
    [activeTab, updateTaskStatus, loadSummary]
  );

  const handleChangeStatus = useCallback(
    (taskId: string, status: TaskStatus) => {
      void updateTaskStatus(taskId, status).then(() => {
        if (activeTab === 'history') void loadSummary();
      });
    },
    [activeTab, updateTaskStatus, loadSummary]
  );

  const handleSelectHistoryDate = useCallback((date: string) => {
    setSelectedDate(date);
    setActiveTab('today');
  }, []);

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
      upsertTasksInState(res.data.carriedTasks);
      if (activeTab === 'history') {
        await loadSummary();
      }
      pushToast({
        title: `Carried forward ${res.data.carriedTasks.length} unfinished task(s)`,
        description: `Planned for ${formatShortDate(carryTargetDate)} while keeping previous day history intact.`,
        variant: 'success',
      });
    } finally {
      setCarrying(false);
    }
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
          <ProgressBar
            value={completionPct}
            size="md"
            label="Today completion"
            className="mt-2.5"
          />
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
          Daily Plan &amp; Check-Off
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
          Task History &amp; Productivity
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
                  {selectableProjects.map((p) => (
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
                  type="text"
                  inputMode="text"
                  aria-label="Estimated Time"
                  value={quickMinutes}
                  onChange={(e) => setQuickMinutes(e.target.value)}
                  placeholder="Est (45m, 1.5h)"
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
                {pendingTasks.map((task) => (
                  <MyDayTaskRow
                    key={task.id}
                    task={task}
                    project={getProjectById(task.projectId)}
                    assigner={getMemberById(task.assignedById)}
                    currentUserId={currentUserId}
                    todayYmd={todayYmd}
                    canUpdateStatus={canUpdateStatus}
                    canEdit={canEditTaskItem(currentMember, task)}
                    onToggleDone={handleToggleDone}
                    onChangeStatus={handleChangeStatus}
                    onOpenDrawer={openTaskDrawer}
                    onEdit={openEditTaskModal}
                  />
                ))}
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
                {completedTasks.map((task) => (
                  <MyDayTaskRow
                    key={task.id}
                    task={task}
                    project={getProjectById(task.projectId)}
                    assigner={getMemberById(task.assignedById)}
                    currentUserId={currentUserId}
                    todayYmd={todayYmd}
                    canUpdateStatus={canUpdateStatus}
                    canEdit={canEditTaskItem(currentMember, task)}
                    onToggleDone={handleToggleDone}
                    onChangeStatus={handleChangeStatus}
                    onOpenDrawer={openTaskDrawer}
                    onEdit={openEditTaskModal}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        <MyDayHistoryTab
          loading={loadingSummary}
          summary={summary}
          todayYmd={todayYmd}
          onSelectDate={handleSelectHistoryDate}
        />
      )}

      {carryConfirmOpen && (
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
      )}
    </div>
  );
}
