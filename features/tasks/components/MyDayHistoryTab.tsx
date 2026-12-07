'use client';

import React, { useMemo } from 'react';
import { BarChart3, Calendar } from 'lucide-react';
import { EmptyState } from '@/components/common/EmptyState';
import { formatShortDate } from '@/lib/utils';
import type { MyDaySummaryDTO } from '../types/task.types';

interface MyDayHistoryTabProps {
  loading: boolean;
  summary: MyDaySummaryDTO | null;
  todayYmd: string;
  onSelectDate: (date: string) => void;
}

export function MyDayHistoryTab({
  loading,
  summary,
  todayYmd,
  onSelectDate,
}: MyDayHistoryTabProps) {
  const maxWeeklyPlanned = useMemo(
    () =>
      summary
        ? Math.max(1, ...summary.weeklySummary.map((d) => d.plannedCount))
        : 1,
    [summary]
  );

  if (loading && !summary) {
    return (
      <div className="space-y-4">
        <div className="h-36 animate-pulse rounded-xl border border-slate-200 bg-white" />
        <div className="h-64 animate-pulse rounded-xl border border-slate-200 bg-white" />
      </div>
    );
  }

  if (!summary) return null;

  return (
    <div className="space-y-5">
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
            const plannedHeight = Math.max(
              8,
              Math.round((day.plannedCount / maxWeeklyPlanned) * 100)
            );
            const completedHeight =
              day.plannedCount > 0
                ? Math.round(
                    (day.completedCount / day.plannedCount) * plannedHeight
                  )
                : 0;
            return (
              <button
                key={day.date}
                type="button"
                onClick={() => onSelectDate(day.date)}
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
                    onClick={() => onSelectDate(row.date)}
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
                    <td className="px-4 py-2.5 tabular-nums">
                      {row.plannedCount}
                    </td>
                    <td className="px-4 py-2.5 font-semibold text-emerald-600 tabular-nums">
                      {row.completedCount}
                    </td>
                    <td className="px-4 py-2.5 text-amber-600 tabular-nums">
                      {row.pendingCount}
                    </td>
                    <td className="px-4 py-2.5 tabular-nums">
                      {row.selfCreatedCount}
                    </td>
                    <td className="px-4 py-2.5 tabular-nums">
                      {row.adminAssignedCount}
                    </td>
                    <td className="px-4 py-2.5 tabular-nums">
                      {row.carryForwardCount}
                    </td>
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
    </div>
  );
}
