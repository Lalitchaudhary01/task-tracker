'use client';

import React from 'react';
import { cn } from '@/lib/utils';
import { ATTENDANCE_STATUS_META } from '../../constants';
import { formatTimeHhMmInTimezone } from '../../utils/dateTime';
import type { AttendanceRecordDTO, HolidayDTO } from '../../types';

interface HrmsCalendarGridProps {
  monthKey: string; // YYYY-MM
  attendanceRecords: AttendanceRecordDTO[];
  holidays?: HolidayDTO[];
  todayDateKey?: string;
  timezone?: string;
  canMarkToday?: boolean;
  canCheckOutToday?: boolean;
  markingBusy?: boolean;
  onMarkToday?: () => void;
  onCheckOutToday?: () => void;
}

const WEEK_HEADERS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function HrmsCalendarGrid({
  monthKey,
  attendanceRecords,
  holidays = [],
  todayDateKey,
  timezone = 'Asia/Kolkata',
  canMarkToday = false,
  canCheckOutToday = false,
  markingBusy = false,
  onMarkToday,
  onCheckOutToday,
}: HrmsCalendarGridProps) {
  const [yearStr, monthStr] = monthKey.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  const firstDayWeekday = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();

  const recordMap = new Map(attendanceRecords.map((r) => [r.dateKey, r]));
  const holidayMap = new Map(holidays.map((h) => [h.dateKey, h]));

  const cells: Array<{ day: number | null; dateKey?: string }> = [];
  for (let i = 0; i < firstDayWeekday; i += 1) {
    cells.push({ day: null });
  }
  for (let d = 1; d <= daysInMonth; d += 1) {
    const dk = `${monthKey}-${String(d).padStart(2, '0')}`;
    cells.push({ day: d, dateKey: dk });
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="mb-3 grid grid-cols-7 gap-2 text-center text-[11px] font-semibold uppercase tracking-wide text-slate-500">
        {WEEK_HEADERS.map((h) => (
          <div key={h}>{h}</div>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-2">
        {cells.map((cell, idx) => {
          if (!cell.day || !cell.dateKey) {
            return <div key={`empty-${idx}`} className="min-h-[72px] rounded-lg bg-slate-50/50" />;
          }

          const rec = recordMap.get(cell.dateKey);
          const hol = holidayMap.get(cell.dateKey);
          const meta = rec ? ATTENDANCE_STATUS_META[rec.status] : null;
          const isToday = Boolean(todayDateKey && cell.dateKey === todayDateKey);
          const isFuture = Boolean(todayDateKey && cell.dateKey > todayDateKey);

          return (
            <div
              key={cell.dateKey}
              className={cn(
                'flex min-h-[72px] flex-col justify-between gap-1 rounded-lg border p-1.5 text-xs transition-colors',
                hol
                  ? 'border-violet-200 bg-violet-50/70'
                  : isToday
                    ? 'border-[#635BDB] bg-indigo-50/40 ring-1 ring-[#635BDB]/30'
                    : rec
                      ? 'border-slate-200 bg-white'
                      : isFuture
                        ? 'border-slate-100 bg-slate-50/30 opacity-65'
                        : 'border-slate-100 bg-slate-50/40'
              )}
              title={
                hol
                  ? `Holiday: ${hol.name}`
                  : rec
                    ? `${meta?.label ?? rec.status}${rec.checkInTime ? ` · In ${formatTimeHhMmInTimezone(new Date(rec.checkInTime), timezone)}` : ''}`
                    : isToday
                      ? 'Today — check in / check out with current time'
                      : isFuture
                        ? 'Future date — attendance locked'
                        : cell.dateKey
              }
            >
              <div className="flex items-center justify-between gap-1">
                <div className="flex items-center gap-1">
                  <span
                    className={cn(
                      'font-semibold tabular-nums',
                      isToday ? 'text-[#5249C9]' : 'text-slate-700'
                    )}
                  >
                    {cell.day}
                  </span>
                  {isToday && (
                    <span className="rounded bg-[#635BDB] px-1 py-px text-[9px] font-semibold text-white">
                      Today
                    </span>
                  )}
                </div>
                {rec && (
                  <span
                    className={cn(
                      'h-2 w-2 rounded-full',
                      meta?.dotClass ?? 'bg-slate-400'
                    )}
                  />
                )}
              </div>
              {hol ? (
                <span className="truncate text-[10px] font-medium text-violet-700">
                  {hol.name}
                </span>
              ) : rec ? (
                <div className="space-y-1">
                  <div className="truncate text-[10px] font-medium text-slate-600">
                    {meta?.label}
                    {rec.workHours > 0
                      ? ` · ${rec.workHours}h`
                      : rec.checkInTime
                        ? ` · ${formatTimeHhMmInTimezone(new Date(rec.checkInTime), timezone)}`
                        : ''}
                  </div>
                  {isToday && canCheckOutToday && onCheckOutToday && (
                    <button
                      type="button"
                      disabled={markingBusy}
                      onClick={onCheckOutToday}
                      className="w-full truncate rounded bg-slate-900 px-1.5 py-0.5 text-[10px] font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                    >
                      {markingBusy ? 'Saving...' : 'Check Out'}
                    </button>
                  )}
                </div>
              ) : isToday && canMarkToday && onMarkToday ? (
                <button
                  type="button"
                  disabled={markingBusy}
                  onClick={onMarkToday}
                  className="w-full truncate rounded bg-[#635BDB] px-1.5 py-0.5 text-[10px] font-semibold text-white hover:bg-[#5249C9] disabled:opacity-50"
                >
                  {markingBusy ? 'Saving...' : 'Check In'}
                </button>
              ) : isFuture ? (
                <span className="text-[10px] text-slate-300">Locked</span>
              ) : (
                <span className="text-[10px] text-slate-400">—</span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
