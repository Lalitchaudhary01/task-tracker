'use client';

import React, { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ChevronLeft,
  ChevronRight,
  Flag,
  Plus,
} from 'lucide-react';
import { useWorkspace } from '@/features/providers';
import { PageHeader } from '@/components/common/PageHeader';
import { FilterDropdown } from '@/components/common/FilterDropdown';
import { StatusBadge } from '@/components/common/StatusBadge';
import { PriorityBadge } from '@/components/common/PriorityBadge';
import { UserAvatar } from '@/components/common/UserAvatar';
import { Priority, type ProjectStatus, type TaskStatus } from '@/types';
import { isPersonalDailyPlanProject, todayYmdLocal } from '@/lib/domain-helpers';
import { cn, formatShortDate } from '@/lib/utils';

type CalendarView = 'month' | 'week' | 'day';

interface CalendarEvent {
  id: string;
  date: string;
  kind: 'task' | 'milestone';
  title: string;
  code: string;
  projectId: string;
  priority?: Priority;
  status: TaskStatus | ProjectStatus;
  assigneeId?: string;
}

const PRIORITY_DOT: Record<Priority, string> = {
  Urgent: 'bg-rose-500',
  High: 'bg-orange-500',
  Medium: 'bg-amber-500',
  Low: 'bg-slate-400',
};

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

function toYmd(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseUtcDate(ymd: string): Date {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function addDays(date: Date, delta: number): Date {
  const next = new Date(date.getTime());
  next.setUTCDate(next.getUTCDate() + delta);
  return next;
}

function startOfWeekMonday(date: Date): Date {
  const day = date.getUTCDay(); // 0=Sun..6=Sat
  const diff = day === 0 ? -6 : 1 - day;
  return addDays(date, diff);
}

export function CalendarClient() {
  const router = useRouter();
  const {
    tasks,
    projects,
    permissions,
    getMemberById,
    getProjectById,
    openTaskDrawer,
    openCreateTaskModal,
  } = useWorkspace();

  const todayYmd = todayYmdLocal();
  const [view, setView] = useState<CalendarView>('month');
  const [cursorYmd, setCursorYmd] = useState(() => todayYmdLocal());
  const [projectFilter, setProjectFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState<'all' | 'task' | 'milestone'>('all');

  const assignedProjects = useMemo(
    () => projects.filter((p) => !isPersonalDailyPlanProject(p)),
    [projects]
  );

  const cursorDate = useMemo(() => parseUtcDate(cursorYmd), [cursorYmd]);

  const events = useMemo(() => {
    const list: CalendarEvent[] = [];

    if (typeFilter !== 'milestone') {
      for (const t of tasks) {
        if (projectFilter !== 'all' && t.projectId !== projectFilter) continue;
        list.push({
          id: t.id,
          date: t.dueDate,
          kind: 'task',
          title: t.title,
          code: t.code,
          projectId: t.projectId,
          priority: t.priority,
          status: t.status,
          assigneeId: t.assigneeId,
        });
      }
    }

    if (typeFilter !== 'task') {
      for (const p of assignedProjects) {
        if (projectFilter !== 'all' && p.id !== projectFilter) continue;
        list.push({
          id: p.id,
          date: p.deadline,
          kind: 'milestone',
          title: `${p.name} — Deadline`,
          code: p.code,
          projectId: p.id,
          status: p.status,
          assigneeId: p.ownerId,
        });
      }
    }

    return list;
  }, [tasks, assignedProjects, projectFilter, typeFilter]);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    for (const ev of events) {
      const arr = map.get(ev.date) ?? [];
      arr.push(ev);
      map.set(ev.date, arr);
    }
    return map;
  }, [events]);

  const monthDays = useMemo(() => {
    const year = cursorDate.getUTCFullYear();
    const month = cursorDate.getUTCMonth();
    const firstOfMonth = new Date(Date.UTC(year, month, 1));
    const gridStart = startOfWeekMonday(firstOfMonth);
    const cells: Date[] = [];
    for (let i = 0; i < 42; i++) {
      cells.push(addDays(gridStart, i));
    }
    return cells;
  }, [cursorDate]);

  const weekDays = useMemo(() => {
    const start = startOfWeekMonday(cursorDate);
    return Array.from({ length: 7 }, (_, i) => addDays(start, i));
  }, [cursorDate]);

  const stepPeriod = (dir: -1 | 1) => {
    if (view === 'month') {
      const y = cursorDate.getUTCFullYear();
      const m = cursorDate.getUTCMonth() + dir;
      setCursorYmd(toYmd(new Date(Date.UTC(y, m, 1))));
    } else if (view === 'week') {
      setCursorYmd(toYmd(addDays(cursorDate, dir * 7)));
    } else {
      setCursorYmd(toYmd(addDays(cursorDate, dir)));
    }
  };

  const headerTitle = useMemo(() => {
    const m = MONTH_NAMES[cursorDate.getUTCMonth()];
    const y = cursorDate.getUTCFullYear();
    if (view === 'month') return `${m} ${y}`;
    if (view === 'week') {
      const s = weekDays[0];
      const e = weekDays[6];
      return `${MONTH_NAMES[s.getUTCMonth()].slice(0, 3)} ${s.getUTCDate()} – ${MONTH_NAMES[e.getUTCMonth()].slice(0, 3)} ${e.getUTCDate()}, ${e.getUTCFullYear()}`;
    }
    return formatShortDate(cursorYmd);
  }, [cursorDate, view, weekDays, cursorYmd]);

  const handleEventClick = (ev: CalendarEvent) => {
    if (ev.kind === 'task') {
      openTaskDrawer(ev.id);
    } else {
      router.push(`/dashboard/projects/${ev.projectId}`);
    }
  };

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <PageHeader
        title="Calendar"
        subtitle="Track task deadlines, project milestones, and upcoming team deliverables."
        actions={
          permissions.canCreateTask ? (
            <button
              type="button"
              onClick={() => openCreateTaskModal()}
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#635BDB] px-3.5 text-xs font-medium text-white hover:bg-[#5249C9]"
            >
              <Plus className="h-3.5 w-3.5" />
              Schedule Task
            </button>
          ) : undefined
        }
      />

      {/* Calendar Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5">
        <div className="flex items-center gap-2">
          <div className="inline-flex items-center rounded-[10px] border border-slate-200 bg-white">
            <button
              type="button"
              onClick={() => stepPeriod(-1)}
              aria-label="Previous period"
              className="flex h-8 w-8 items-center justify-center text-slate-600 hover:bg-slate-50 rounded-l-[10px]"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setCursorYmd(todayYmdLocal())}
              className="h-8 border-x border-slate-200 px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => stepPeriod(1)}
              aria-label="Next period"
              className="flex h-8 w-8 items-center justify-center text-slate-600 hover:bg-slate-50 rounded-r-[10px]"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
          <h2 className="ml-1 text-sm font-semibold text-slate-900">
            {headerTitle}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <FilterDropdown
            label="Project"
            value={projectFilter}
            onChange={setProjectFilter}
            options={[
              { label: 'All', value: 'all' },
              ...assignedProjects.map((p) => ({ label: p.name, value: p.id })),
            ]}
          />
          <FilterDropdown
            label="Show"
            value={typeFilter}
            onChange={(val) =>
              setTypeFilter(val as 'all' | 'task' | 'milestone')
            }
            options={[
              { label: 'Tasks & Milestones', value: 'all' },
              { label: 'Task Deadlines', value: 'task' },
              { label: 'Project Milestones', value: 'milestone' },
            ]}
          />

          <div
            role="tablist"
            aria-label="Calendar view mode"
            className="inline-flex rounded-[10px] border border-slate-200 bg-slate-50 p-0.5"
          >
            {(['month', 'week', 'day'] as const).map((v) => {
              const active = view === v;
              return (
                <button
                  key={v}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setView(v)}
                  className={cn(
                    'rounded-lg px-3 py-1.5 text-xs font-medium capitalize',
                    active
                      ? 'bg-white text-slate-900 shadow-xs border-b-2 border-[#635BDB]'
                      : 'text-slate-500 hover:text-slate-800'
                  )}
                >
                  {v}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Priority Legend */}
      <div className="flex flex-wrap items-center gap-4 px-1 text-[11px] text-slate-500">
        <span className="font-medium text-slate-700">Indicators:</span>
        {(['Urgent', 'High', 'Medium', 'Low'] as Priority[]).map((p) => (
          <span key={p} className="inline-flex items-center gap-1.5">
            <span className={cn('h-2 w-2 rounded-full', PRIORITY_DOT[p])} />
            {p}
          </span>
        ))}
        <span className="inline-flex items-center gap-1.5">
          <Flag className="h-3 w-3 text-[#635BDB]" />
          Project Milestone
        </span>
      </div>

      {/* Month View */}
      {view === 'month' && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50/80">
            {WEEKDAYS.map((day) => (
              <div
                key={day}
                className="px-3 py-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500"
              >
                {day}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 divide-x divide-y divide-slate-100">
            {monthDays.map((dateObj) => {
              const ymd = toYmd(dateObj);
              const inMonth =
                dateObj.getUTCMonth() === cursorDate.getUTCMonth();
              const isToday = ymd === todayYmd;
              const dayEvents = eventsByDate.get(ymd) ?? [];

              return (
                <div
                  key={ymd}
                  className={cn(
                    'min-h-[116px] p-2 flex flex-col gap-1',
                    !inMonth && 'bg-slate-50/50'
                  )}
                >
                  <div className="flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => {
                        setCursorYmd(ymd);
                        setView('day');
                      }}
                      className={cn(
                        'inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-medium tabular-nums transition-colors',
                        isToday
                          ? 'bg-[#635BDB] text-white font-semibold'
                          : inMonth
                          ? 'text-slate-700 hover:bg-slate-100'
                          : 'text-slate-400 hover:bg-slate-100'
                      )}
                    >
                      {dateObj.getUTCDate()}
                    </button>
                    {dayEvents.length > 0 && (
                      <span className="text-[10px] text-slate-400 tabular-nums">
                        {dayEvents.length}
                      </span>
                    )}
                  </div>

                  <div className="space-y-1">
                    {dayEvents.slice(0, 3).map((ev) => (
                      <button
                        key={`${ev.kind}-${ev.id}`}
                        type="button"
                        onClick={() => handleEventClick(ev)}
                        className={cn(
                          'flex w-full items-center gap-1.5 rounded-md border px-1.5 py-1 text-left text-[11px] transition-colors',
                          ev.kind === 'milestone'
                            ? 'border-indigo-200 bg-indigo-50/80 text-[#5249C9] font-medium hover:bg-indigo-100/70'
                            : 'border-slate-200/80 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                        )}
                      >
                        {ev.kind === 'milestone' ? (
                          <Flag className="h-2.5 w-2.5 shrink-0 text-[#635BDB]" />
                        ) : (
                          <span
                            className={cn(
                              'h-1.5 w-1.5 rounded-full shrink-0',
                              ev.priority
                                ? PRIORITY_DOT[ev.priority]
                                : 'bg-slate-400'
                            )}
                          />
                        )}
                        <span className="truncate">{ev.title}</span>
                      </button>
                    ))}
                    {dayEvents.length > 3 && (
                      <button
                        type="button"
                        onClick={() => {
                          setCursorYmd(ymd);
                          setView('day');
                        }}
                        className="w-full px-1 text-left text-[10px] font-medium text-[#635BDB] hover:underline"
                      >
                        +{dayEvents.length - 3} more
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Week View */}
      {view === 'week' && (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-7">
          {weekDays.map((dateObj) => {
            const ymd = toYmd(dateObj);
            const isToday = ymd === todayYmd;
            const dayEvents = eventsByDate.get(ymd) ?? [];
            const weekdayName =
              WEEKDAYS[(dateObj.getUTCDay() + 6) % 7];

            return (
              <div
                key={ymd}
                className={cn(
                  'rounded-xl border bg-white p-3 min-h-[300px] flex flex-col',
                  isToday ? 'border-[#635BDB]/60' : 'border-slate-200'
                )}
              >
                <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-2">
                  <div>
                    <div className="text-[11px] font-medium uppercase text-slate-400">
                      {weekdayName}
                    </div>
                    <div
                      className={cn(
                        'text-sm font-semibold tabular-nums',
                        isToday ? 'text-[#635BDB]' : 'text-slate-900'
                      )}
                    >
                      {MONTH_NAMES[dateObj.getUTCMonth()].slice(0, 3)}{' '}
                      {dateObj.getUTCDate()}
                    </div>
                  </div>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600 tabular-nums">
                    {dayEvents.length}
                  </span>
                </div>

                <div className="space-y-2 flex-1">
                  {dayEvents.length === 0 ? (
                    <p className="py-6 text-center text-[11px] text-slate-400">
                      No deliverables
                    </p>
                  ) : (
                    dayEvents.map((ev) => (
                      <button
                        key={`${ev.kind}-${ev.id}`}
                        type="button"
                        onClick={() => handleEventClick(ev)}
                        className={cn(
                          'w-full rounded-lg border p-2 text-left transition-colors',
                          ev.kind === 'milestone'
                            ? 'border-indigo-200 bg-indigo-50/70 hover:bg-indigo-100/60'
                            : 'border-slate-200 bg-slate-50/50 hover:bg-white'
                        )}
                      >
                        <div className="flex items-center justify-between gap-1 mb-1">
                          <span className="font-mono text-[10px] text-slate-500">
                            {ev.code}
                          </span>
                          {ev.priority && (
                            <span
                              className={cn(
                                'h-2 w-2 rounded-full',
                                PRIORITY_DOT[ev.priority]
                              )}
                            />
                          )}
                        </div>
                        <div className="text-xs font-medium text-slate-900 line-clamp-2">
                          {ev.title}
                        </div>
                      </button>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Day View */}
      {view === 'day' && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="border-b border-slate-100 px-5 py-3.5 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Deliverables for {formatShortDate(cursorYmd)}
              </h3>
              <p className="text-xs text-slate-500">
                {(eventsByDate.get(cursorYmd) ?? []).length} scheduled item(s)
              </p>
            </div>
          </div>

          {(eventsByDate.get(cursorYmd) ?? []).length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-500">
              No tasks or milestones scheduled for {formatShortDate(cursorYmd)}.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {(eventsByDate.get(cursorYmd) ?? []).map((ev) => {
                const member = getMemberById(ev.assigneeId);
                const proj = getProjectById(ev.projectId);
                return (
                  <button
                    key={`${ev.kind}-${ev.id}`}
                    type="button"
                    onClick={() => handleEventClick(ev)}
                    className="flex w-full items-center justify-between gap-4 px-5 py-3.5 text-left hover:bg-slate-50/70"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        {ev.kind === 'milestone' ? (
                          <Flag className="h-3.5 w-3.5 text-[#635BDB]" />
                        ) : null}
                        <span className="font-mono text-[11px] text-slate-400">
                          {ev.code}
                        </span>
                        <span className="truncate text-sm font-medium text-slate-900">
                          {ev.title}
                        </span>
                      </div>
                      <div className="mt-1 text-xs text-slate-500">
                        {proj?.name}
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <div className="flex items-center gap-2">
                        <UserAvatar member={member} size="xs" />
                        <span className="hidden sm:inline text-xs text-slate-600">
                          {member?.name}
                        </span>
                      </div>
                      {ev.priority && <PriorityBadge priority={ev.priority} />}
                      <StatusBadge status={ev.status} />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

