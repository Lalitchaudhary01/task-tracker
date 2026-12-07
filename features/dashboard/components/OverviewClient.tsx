'use client';

import React, { useMemo } from 'react';
import Link from 'next/link';
import {
  Activity,
  AlertCircle,
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  Clock,
  Eye,
  FolderKanban,
  Layers,
  Plus,
} from 'lucide-react';
import { useWorkspace } from '@/features/providers';
import { OverduePill, StatusBadge } from '@/components/common/StatusBadge';
import { PriorityBadge } from '@/components/common/PriorityBadge';
import { UserAvatar } from '@/components/common/UserAvatar';
import { RoleBadge } from '@/components/common/RoleBadge';
import { ProgressBar } from '@/components/common/ProgressBar';
import { buildProjectTaskStatsMap, getStatsFromMap } from '@/features/projects/utils/project.utils';
import { isPersonalDailyPlanProject } from '@/lib/domain-helpers';
import {
  cn,
  formatMonthDay,
  formatTimestamp,
  isDueWithinDays,
  isTaskOverdue,
  priorityWeight,
} from '@/lib/utils';

export function OverviewClient() {
  const {
    currentMember,
    currentUserId,
    activeRole,
    permissions,
    tasks,
    projects,
    activities,
    getMemberById,
    getProjectById,
    openTaskDrawer,
    openCreateTaskModal,
    updateTaskStatus,
  } = useWorkspace();

  const firstName = currentMember?.name.split(' ')[0] ?? 'User';

  const assignedProjects = useMemo(
    () => projects.filter((p) => !isPersonalDailyPlanProject(p)),
    [projects]
  );

  const stats = useMemo(() => {
    const totalTasks = tasks.length;
    let inProgress = 0;
    let completed = 0;
    let overdue = 0;
    for (const t of tasks) {
      if (t.status === 'In Progress') inProgress += 1;
      if (t.status === 'Completed') {
        completed += 1;
      } else if (isTaskOverdue(t)) {
        overdue += 1;
      }
    }
    let activeProjects = 0;
    for (const p of assignedProjects) {
      if (p.status === 'Active') activeProjects += 1;
    }
    return { totalTasks, inProgress, completed, overdue, activeProjects };
  }, [tasks, assignedProjects]);

  const priorityTasks = useMemo(() => {
    const isPersonalView = activeRole === 'EMPLOYEE';
    return tasks
      .filter(
        (t) =>
          (!isPersonalView || t.assigneeId === currentUserId) &&
          t.status !== 'Completed'
      )
      .sort((a, b) => {
        const pDiff = priorityWeight(b.priority) - priorityWeight(a.priority);
        if (pDiff !== 0) return pDiff;
        return a.dueDate.localeCompare(b.dueDate);
      })
      .slice(0, 6);
  }, [tasks, currentUserId, activeRole]);

  const upcomingDeadlines = useMemo(() => {
    return tasks
      .filter(
        (t) =>
          t.status !== 'Completed' &&
          (isDueWithinDays(t.dueDate, 7) || isTaskOverdue(t))
      )
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
      .slice(0, 6);
  }, [tasks]);

  const projectProgressList = useMemo(() => {
    const statsByProject = buildProjectTaskStatsMap(tasks);
    return assignedProjects.slice(0, 6).map((project) => {
      const s = getStatsFromMap(statsByProject, project.id);
      return {
        project,
        total: s.total,
        completed: s.completed,
        pct: s.pct,
        owner: getMemberById(project.ownerId),
      };
    });
  }, [assignedProjects, tasks, getMemberById]);

  const tasksHref =
    activeRole === 'EMPLOYEE' ? '/dashboard/my-tasks' : '/dashboard/tasks';

  const statCards = [
    {
      label: activeRole === 'EMPLOYEE' ? 'My Tasks' : 'Authorized Tasks',
      value: stats.totalTasks,
      trend: 'Scoped to role',
      icon: Layers,
      href: tasksHref,
    },
    {
      label: 'In Progress',
      value: stats.inProgress,
      trend: `${Math.round((stats.inProgress / Math.max(1, stats.totalTasks)) * 100)}% of workload`,
      icon: Clock,
      href: tasksHref,
    },
    {
      label: 'Completed',
      value: stats.completed,
      trend: `${Math.round((stats.completed / Math.max(1, stats.totalTasks)) * 100)}% completion`,
      icon: CheckCircle2,
      href: tasksHref,
    },
    {
      label: 'Overdue',
      value: stats.overdue,
      trend: stats.overdue > 0 ? 'Needs attention' : 'All on track',
      icon: AlertCircle,
      href: tasksHref,
    },
    {
      label: 'Active Projects',
      value: stats.activeProjects,
      trend: `${assignedProjects.length} accessible`,
      icon: FolderKanban,
      href: '/dashboard/projects',
    },
  ];

  const subtitleByRole =
    activeRole === 'ADMIN'
      ? 'Company-wide visibility across all departments, projects, users, and governance logs.'
      : activeRole === 'MANAGER'
      ? 'Department and project oversight, team workload, and delivery analytics.'
      : activeRole === 'TEAM_LEAD'
      ? 'Assigned projects, task coordination, and team deadline tracking.'
      : activeRole === 'VIEWER'
      ? 'Read-only access to explicitly authorized projects, tasks, and reports.'
      : 'Your personal dashboard, assigned deliverables, and authorized project updates.';

  return (
    <div className="mx-auto max-w-[1400px] space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight text-slate-900">
              Welcome back, {firstName}
            </h1>
            {currentMember && (
              <>
                <span className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                  {currentMember.department}
                </span>
                <RoleBadge role={currentMember.systemRole} />
              </>
            )}
            {permissions.isReadOnly && (
              <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                <Eye className="h-3 w-3" />
                Read-only
              </span>
            )}
          </div>
          <p className="mt-0.5 text-sm text-slate-500">{subtitleByRole}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(permissions.canCreateTask || permissions.canCreateSelfTask) && (
            <button
              type="button"
              onClick={() => openCreateTaskModal()}
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#635BDB] px-3.5 text-xs font-medium text-white hover:bg-[#5249C9] transition-colors"
            >
              <Plus className="h-3.5 w-3.5" />
              {permissions.canCreateTask ? 'New Task' : 'Plan Self Task'}
            </button>
          )}
          {permissions.canCreateProject && (
            <Link
              href="/dashboard/projects"
              prefetch={false}
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Projects
            </Link>
          )}
        </div>
      </div>

      {/* Top Stat Cards */}
      <section
        aria-label="Workspace statistics"
        className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 xl:grid-cols-5"
      >
        {statCards.map((card) => {
          const Icon = card.icon;
          return (
            <Link
              key={card.label}
              href={card.href}
              prefetch={false}
              className="group rounded-xl border border-slate-200 bg-white p-4 transition-colors hover:border-slate-300"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-500">
                  {card.label}
                </span>
                <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-100 bg-slate-50 text-slate-500 group-hover:border-indigo-100 group-hover:bg-indigo-50/70 group-hover:text-[#635BDB] transition-colors">
                  <Icon className="h-3.5 w-3.5" />
                </span>
              </div>
              <div className="mt-2.5 flex items-baseline justify-between gap-2">
                <span className="text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">
                  {card.value}
                </span>
                <span
                  className={cn(
                    'text-[11px] font-medium',
                    card.label === 'Overdue' && stats.overdue > 0
                      ? 'text-rose-600'
                      : 'text-slate-400'
                  )}
                >
                  {card.trend}
                </span>
              </div>
            </Link>
          );
        })}
      </section>

      {/* Main Grid */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <section className="xl:col-span-7 rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                {activeRole === 'ADMIN'
                  ? 'Priority Company Tasks'
                  : activeRole === 'EMPLOYEE'
                  ? 'My Priority Tasks'
                  : activeRole === 'VIEWER'
                  ? 'Authorized Project Tasks'
                  : 'Team Priority Tasks'}
              </h2>
              <p className="text-xs text-slate-500">
                {activeRole === 'EMPLOYEE'
                  ? `Active deliverables assigned to ${currentMember?.name ?? 'you'}`
                  : 'Highest-priority active deliverables within your authorized scope'}
              </p>
            </div>
            <Link
              href={tasksHref}
              prefetch={false}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#635BDB] hover:underline"
            >
              View all
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="divide-y divide-slate-100">
            {priorityTasks.length === 0 ? (
              <div className="px-5 py-10 text-center text-xs text-slate-500">
                No active tasks in this view.
              </div>
            ) : (
              priorityTasks.map((task) => {
                const project = getProjectById(task.projectId);
                const overdue = isTaskOverdue(task);
                const canToggleStatus =
                  permissions.canUpdateTaskStatus &&
                  !permissions.isReadOnly &&
                  (activeRole !== 'EMPLOYEE' || task.assigneeId === currentUserId);

                return (
                  <div
                    key={task.id}
                    className="flex items-center justify-between gap-3 px-5 py-3 transition-colors hover:bg-slate-50/70"
                  >
                    <div className="flex min-w-0 items-start gap-3">
                      {canToggleStatus && (
                        <button
                          type="button"
                          onClick={() =>
                            void updateTaskStatus(task.id, 'Completed')
                          }
                          title="Mark task as completed"
                          aria-label={`Mark ${task.title} as completed`}
                          className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-slate-300 text-transparent hover:border-[#635BDB] hover:text-[#635BDB] transition-colors"
                        >
                          <CheckCircle2 className="h-3 w-3" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openTaskDrawer(task.id)}
                        className="min-w-0 text-left"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-[11px] font-medium text-slate-400">
                            {task.code}
                          </span>
                          <span className="text-xs font-medium text-slate-900 hover:text-[#635BDB] truncate">
                            {task.title}
                          </span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                          <span>{project?.name ?? 'General'}</span>
                          <span>·</span>
                          <span
                            className={cn(
                              overdue && 'font-medium text-rose-600'
                            )}
                          >
                            Due {formatMonthDay(task.dueDate)}
                          </span>
                          {overdue && <OverduePill />}
                        </div>
                      </button>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <PriorityBadge priority={task.priority} compact />
                      <StatusBadge status={task.status} />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* Project Progress */}
        <section className="xl:col-span-5 rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Project Progress
              </h2>
              <p className="text-xs text-slate-500">
                Completion health across authorized initiatives
              </p>
            </div>
            <Link
              href="/dashboard/projects"
              prefetch={false}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#635BDB] hover:underline"
            >
              All projects
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="divide-y divide-slate-100">
            {projectProgressList.length === 0 ? (
              <div className="px-5 py-10 text-center text-xs text-slate-500">
                No projects authorized for your account yet.
              </div>
            ) : (
              projectProgressList.map(({ project, total, completed, pct, owner }) => (
                <Link
                  key={project.id}
                  href={`/dashboard/projects/${project.id}`}
                  prefetch={false}
                  className="block px-5 py-3.5 transition-colors hover:bg-slate-50/70"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[10px] font-semibold text-slate-400">
                          {project.code}
                        </span>
                        <h3 className="truncate text-xs font-semibold text-slate-900">
                          {project.name}
                        </h3>
                      </div>
                      <div className="mt-1 flex items-center gap-2 text-[11px] text-slate-500">
                        <span>Owner: {owner?.name ?? 'Unassigned'}</span>
                        <span>·</span>
                        <span>Due {formatMonthDay(project.deadline)}</span>
                      </div>
                    </div>
                    <StatusBadge status={project.status} />
                  </div>

                  <div className="mt-2.5 flex items-center gap-3">
                    <ProgressBar
                      value={pct}
                      label={`${project.name} task completion`}
                      className="flex-1"
                    />
                    <span className="text-[11px] font-semibold text-slate-700 tabular-nums shrink-0">
                      {pct}% ({completed}/{total})
                    </span>
                  </div>

                  <div className="mt-2 flex items-center -space-x-1.5">
                    {project.memberIds.slice(0, 5).map((mId) => (
                      <UserAvatar
                        key={mId}
                        member={getMemberById(mId)}
                        size="xs"
                        className="ring-2 ring-white rounded-full"
                      />
                    ))}
                    {project.memberIds.length > 5 && (
                      <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-slate-100 text-[10px] font-medium text-slate-600 ring-2 ring-white">
                        +{project.memberIds.length - 5}
                      </span>
                    )}
                  </div>
                </Link>
              ))
            )}
          </div>
        </section>
      </div>

      {/* Bottom Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-slate-400" />
              <h2 className="text-sm font-semibold text-slate-900">
                Recent Activity
              </h2>
            </div>
            {permissions.canViewAuditLogs && (
              <Link
                href="/dashboard/audit-logs"
                prefetch={false}
                className="text-[11px] font-medium text-[#635BDB] hover:underline"
              >
                Full audit log
              </Link>
            )}
          </div>

          <div className="divide-y divide-slate-100">
            {activities.length === 0 ? (
              <div className="px-5 py-8 text-center text-xs text-slate-400">
                No recent audit activity recorded.
              </div>
            ) : (
              activities.slice(0, 6).map((act) => {
                const actor = getMemberById(act.actorId);
                return (
                  <div
                    key={act.id}
                    className="flex items-start gap-3 px-5 py-3"
                  >
                    <UserAvatar
                      member={actor}
                      name={act.actorName}
                      size="sm"
                      className="mt-0.5"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-medium text-slate-800">
                        {act.message}
                      </p>
                      {act.detail && (
                        <p className="mt-0.5 truncate text-[11px] text-slate-500">
                          {act.detail}
                        </p>
                      )}
                      <span className="mt-1 block text-[10px] text-slate-400">
                        {formatTimestamp(act.timestamp)}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
            <div className="flex items-center gap-2">
              <CalendarClock className="h-4 w-4 text-slate-400" />
              <h2 className="text-sm font-semibold text-slate-900">
                Upcoming Deadlines
              </h2>
            </div>
            <Link
              href="/dashboard/calendar"
              prefetch={false}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#635BDB] hover:underline"
            >
              Open calendar
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="divide-y divide-slate-100">
            {upcomingDeadlines.length === 0 ? (
              <div className="px-5 py-8 text-center text-xs text-slate-400">
                No upcoming deadlines in the next 7 days.
              </div>
            ) : (
              upcomingDeadlines.map((task) => {
                const assignee = getMemberById(task.assigneeId);
                const project = getProjectById(task.projectId);
                const overdue = isTaskOverdue(task);
                return (
                  <button
                    key={task.id}
                    type="button"
                    onClick={() => openTaskDrawer(task.id)}
                    className="flex w-full items-center justify-between gap-3 px-5 py-3 text-left transition-colors hover:bg-slate-50/70"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[11px] text-slate-400">
                          {task.code}
                        </span>
                        <span className="truncate text-xs font-medium text-slate-900">
                          {task.title}
                        </span>
                      </div>
                      <div className="mt-1 flex items-center gap-2 text-[11px] text-slate-500">
                        <span>{project?.name}</span>
                        <span>·</span>
                        <span>{assignee?.name}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <PriorityBadge priority={task.priority} compact />
                      <span
                        className={cn(
                          'rounded-md border px-2 py-0.5 text-[11px] font-medium tabular-nums',
                          overdue
                            ? 'border-rose-200 bg-rose-50 text-rose-700'
                            : 'border-slate-200 bg-slate-50 text-slate-700'
                        )}
                      >
                        {formatMonthDay(task.dueDate)}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
