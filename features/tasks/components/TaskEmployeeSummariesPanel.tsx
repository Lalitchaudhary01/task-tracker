'use client';

import React, { memo, useState } from 'react';
import { Users } from 'lucide-react';
import { ProgressBar } from '@/components/common/ProgressBar';

export interface EmployeeDailySummaryRow {
  userId: string;
  name: string;
  roleTitle: string;
  plannedToday: number;
  completedToday: number;
  selfCreatedTotal: number;
}

interface TaskEmployeeSummariesPanelProps {
  rows: EmployeeDailySummaryRow[];
  loading: boolean;
  onInspectEmployee: (userId: string) => void;
}

export const TaskEmployeeSummariesPanel = memo(
  function TaskEmployeeSummariesPanel({
    rows,
    loading,
    onInspectEmployee,
  }: TaskEmployeeSummariesPanelProps) {
    const [open, setOpen] = useState(false);

    if (rows.length === 0) return null;

    return (
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="flex w-full items-center justify-between px-4 py-2.5 text-left bg-slate-50/70 hover:bg-slate-50"
        >
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
            <Users className="h-3.5 w-3.5 text-[#635BDB]" />
            Employee Self-Task &amp; Daily Completion Summaries ({rows.length})
          </div>
          <span className="text-[11px] text-slate-500">
            {open ? 'Hide' : 'Show'}
          </span>
        </button>

        {open && (
          <div className="grid grid-cols-1 gap-2.5 p-3.5 sm:grid-cols-2 lg:grid-cols-4 border-t border-slate-100">
            {rows.map((emp) => {
              const pct =
                emp.plannedToday > 0
                  ? Math.round((emp.completedToday / emp.plannedToday) * 100)
                  : 0;
              return (
                <div
                  key={emp.userId}
                  className="rounded-lg border border-slate-200 p-3 text-xs space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-slate-900">
                        {emp.name}
                      </p>
                      <p className="truncate text-[11px] text-slate-500">
                        {emp.roleTitle}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => onInspectEmployee(emp.userId)}
                      className="shrink-0 rounded-md border border-slate-200 px-2 py-1 text-[11px] font-medium text-[#635BDB] hover:bg-indigo-50"
                    >
                      History
                    </button>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-600">
                    <span>
                      Today: {emp.completedToday}/{emp.plannedToday} ({pct}%)
                    </span>
                    <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-medium text-[#5249C9]">
                      {emp.selfCreatedTotal} self-created
                    </span>
                  </div>
                  <ProgressBar
                    value={pct}
                    label={`${emp.name} today completion`}
                    barClassName="transition-none"
                  />
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }
);
