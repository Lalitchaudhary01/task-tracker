'use client';

import {
  Briefcase,
  CheckCircle2,
  Clock,
  FolderKanban,
  History,
  X,
} from 'lucide-react';
import type { EmployeeDetailAnalyticsDTO } from '../../types';

interface EmployeeDetailDrawerProps {
  open: boolean;
  loading: boolean;
  error: string | null;
  detail: EmployeeDetailAnalyticsDTO | null;
  onClose: () => void;
}

export function EmployeeDetailDrawer({
  open,
  loading,
  error,
  detail,
  onClose,
}: EmployeeDetailDrawerProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs"
        onClick={onClose}
      />
      <div className="relative z-10 flex h-full w-full max-w-2xl flex-col bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              {detail ? detail.employee.name : 'Employee Task Breakdown'}
            </h2>
            {detail && (
              <p className="text-xs text-slate-500">
                {detail.employee.roleTitle} • {detail.employee.departmentName}
                {detail.employee.teamName
                  ? ` / ${detail.employee.teamName}`
                  : ''}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close employee details"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto p-6">
          {loading && (
            <div className="space-y-4 animate-pulse">
              <div className="h-24 rounded-xl bg-slate-100" />
              <div className="h-44 rounded-xl bg-slate-100" />
              <div className="h-56 rounded-xl bg-slate-100" />
            </div>
          )}

          {!loading && error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-700">
              {error}
            </div>
          )}

          {!loading && !error && detail && (
            <>
              {/* Task Summary Row */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                  <span className="text-slate-500">Assigned</span>
                  <p className="mt-1 text-lg font-semibold text-slate-900 tabular-nums">
                    {detail.employee.assignedTasks}
                  </p>
                </div>
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3">
                  <span className="text-emerald-800">Completed</span>
                  <p className="mt-1 text-lg font-semibold text-emerald-700 tabular-nums">
                    {detail.employee.completedTasks}
                  </p>
                </div>
                <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-3">
                  <span className="text-amber-800">Pending</span>
                  <p className="mt-1 text-lg font-semibold text-amber-800 tabular-nums">
                    {detail.employee.pendingTasks}
                  </p>
                </div>
                <div className="rounded-xl border border-rose-200 bg-rose-50/50 p-3">
                  <span className="text-rose-800">Overdue</span>
                  <p className="mt-1 text-lg font-semibold text-rose-700 tabular-nums">
                    {detail.employee.overdueTasks}
                  </p>
                </div>
              </div>

              {/* Monthly Completion Trend */}
              <div className="rounded-xl border border-slate-200 p-4">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  Task Completion Trend
                </div>
                <div className="mt-3 flex items-end gap-2 rounded-lg bg-slate-50/70 px-3 pt-4 pb-2 h-32">
                  {detail.completionTrend.map((pt) => {
                    const maxT = Math.max(
                      1,
                      ...detail.completionTrend.map((x) =>
                        Math.max(x.assignedCount, x.completedCount)
                      )
                    );
                    const ha = Math.max(
                      pt.assignedCount > 0 ? 8 : 0,
                      Math.round((pt.assignedCount / maxT) * 100)
                    );
                    const hc = Math.max(
                      pt.completedCount > 0 ? 8 : 0,
                      Math.round((pt.completedCount / maxT) * 100)
                    );
                    return (
                      <div
                        key={pt.monthKey}
                        className="flex flex-1 flex-col items-center justify-end h-full"
                        title={`${pt.monthLabel}: ${pt.assignedCount} assigned / ${pt.completedCount} completed`}
                      >
                        <div className="flex items-end gap-1 h-16">
                          <div
                            className="w-2.5 rounded-t-xs bg-[#635BDB]"
                            style={{ height: `${ha}%` }}
                          />
                          <div
                            className="w-2.5 rounded-t-xs bg-emerald-500"
                            style={{ height: `${hc}%` }}
                          />
                        </div>
                        <span className="mt-1 text-[10px] text-slate-600 truncate max-w-full">
                          {pt.monthLabel}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Assigned Projects */}
              <div className="rounded-xl border border-slate-200 p-4">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                  <Briefcase className="h-4 w-4 text-[#5249C9]" />
                  Assigned Projects ({detail.assignedProjects.length})
                </div>
                {detail.assignedProjects.length === 0 ? (
                  <p className="mt-2 text-xs text-slate-500">
                    No project assignments or tasks in this window.
                  </p>
                ) : (
                  <div className="mt-3 space-y-2 text-xs">
                    {detail.assignedProjects.map((proj) => (
                      <div
                        key={proj.projectId}
                        className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2"
                      >
                        <div>
                          <span className="font-medium text-slate-900">
                            {proj.projectName}
                          </span>{' '}
                          <span className="text-slate-400">
                            ({proj.projectCode}) • {proj.projectRole}
                          </span>
                        </div>
                        <span className="font-medium text-slate-700 tabular-nums">
                          {proj.completedCount}/{proj.taskCount} tasks done
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Recent Tasks */}
              <div className="rounded-xl border border-slate-200 p-4">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                  <FolderKanban className="h-4 w-4 text-[#5249C9]" />
                  Tasks in Window ({detail.recentTasks.length})
                </div>
                {detail.recentTasks.length === 0 ? (
                  <p className="mt-2 text-xs text-slate-500">
                    No tasks assigned in this date range.
                  </p>
                ) : (
                  <div className="mt-3 space-y-2 text-xs">
                    {detail.recentTasks.map((t) => (
                      <div
                        key={t.taskId}
                        className="flex items-start justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50/60 px-3 py-2"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-medium text-slate-900">
                            {t.code}: {t.title}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {t.projectName} • Due {t.dueDate || 'Undated'}
                          </p>
                        </div>
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            t.isOverdue
                              ? 'bg-rose-50 text-rose-700 border border-rose-200'
                              : t.status === 'Completed'
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {t.isOverdue ? 'Overdue' : t.status}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Recent Task History */}
              <div className="rounded-xl border border-slate-200 p-4">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                  <History className="h-4 w-4 text-slate-500" />
                  Recent Task Activity ({detail.recentTaskHistory.length})
                </div>
                {detail.recentTaskHistory.length === 0 ? (
                  <p className="mt-2 text-xs text-slate-500">
                    No recorded task history events.
                  </p>
                ) : (
                  <div className="mt-3 space-y-2 text-xs">
                    {detail.recentTaskHistory.map((h) => (
                      <div
                        key={h.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-slate-100 px-3 py-2"
                      >
                        <span className="truncate text-slate-700">
                          <strong>{h.taskCode}</strong> — {h.action}
                        </span>
                        <span className="inline-flex shrink-0 items-center gap-1 text-[11px] text-slate-400 tabular-nums">
                          <Clock className="h-3 w-3" />
                          {h.timestamp.slice(0, 10)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
