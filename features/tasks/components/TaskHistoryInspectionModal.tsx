'use client';

import React from 'react';
import { Modal } from '@/components/common/Modal';
import { formatShortDate } from '@/lib/utils';
import type { MyDaySummaryDTO } from '../types/task.types';

interface TaskHistoryInspectionModalProps {
  summary: MyDaySummaryDTO | null;
  onClose: () => void;
}

export function TaskHistoryInspectionModal({
  summary,
  onClose,
}: TaskHistoryInspectionModalProps) {
  return (
    <Modal
      open={Boolean(summary)}
      onClose={onClose}
      title={
        summary
          ? `Daily Plan History · ${summary.employeeName}`
          : 'Daily Plan History'
      }
      subtitle="Real database records across assigned and self-created daily plans."
      maxWidth="620px"
    >
      {summary && (
        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-4 gap-2.5">
            <div className="rounded-lg border border-slate-200 p-2.5">
              <p className="text-[11px] text-slate-500">Planned Today</p>
              <p className="mt-0.5 text-base font-semibold text-slate-900">
                {summary.todayStats.totalPlanned}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 p-2.5">
              <p className="text-[11px] text-slate-500">Completed</p>
              <p className="mt-0.5 text-base font-semibold text-emerald-600">
                {summary.todayStats.completedCount}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 p-2.5">
              <p className="text-[11px] text-slate-500">Self Created</p>
              <p className="mt-0.5 text-base font-semibold text-[#5249C9]">
                {summary.todayStats.selfCreatedCount}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 p-2.5">
              <p className="text-[11px] text-slate-500">Completion %</p>
              <p className="mt-0.5 text-base font-semibold text-slate-900">
                {summary.todayStats.completionRate}%
              </p>
            </div>
          </div>

          {summary.historyByDate.length === 0 ? (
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
                  {summary.historyByDate.map((row) => (
                    <tr key={row.date}>
                      <td className="px-3 py-2 font-medium text-slate-900">
                        {formatShortDate(row.date)}
                      </td>
                      <td className="px-3 py-2">{row.plannedCount}</td>
                      <td className="px-3 py-2 text-emerald-600 font-semibold">
                        {row.completedCount}
                      </td>
                      <td className="px-3 py-2">{row.selfCreatedCount}</td>
                      <td className="px-3 py-2">{row.adminAssignedCount}</td>
                      <td className="px-3 py-2 font-semibold">
                        {row.completionRate}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
