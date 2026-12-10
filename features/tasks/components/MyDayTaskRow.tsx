'use client';

import React, { memo } from 'react';
import { CheckCircle2, Clock, Edit3, Eye, Lock } from 'lucide-react';
import { PriorityBadge } from '@/components/common/PriorityBadge';
import { OverduePill } from '@/components/common/StatusBadge';
import { isSelfAssignedTask } from '@/lib/auth-client';
import { cn, formatMonthDay, formatTimestamp, isTaskOverdue } from '@/lib/utils';
import { formatEstimatedMinutes } from '../lib/duration';
import type { Project, Task, TaskStatus, TeamMember } from '@/types';

const STATUSES: TaskStatus[] = [
  'Todo',
  'In Progress',
  'In Review',
  'Completed',
  'Blocked',
];

export interface MyDayTaskRowProps {
  task: Task;
  project?: Project;
  assigner?: TeamMember;
  currentUserId: string;
  todayYmd: string;
  canUpdateStatus: boolean;
  canEdit: boolean;
  onToggleDone: (task: Task) => void;
  onChangeStatus: (taskId: string, status: TaskStatus) => void;
  onOpenDrawer: (taskId: string) => void;
  onEdit: (task: Task) => void;
}

export const MyDayTaskRow = memo(function MyDayTaskRow({
  task,
  project,
  assigner,
  currentUserId,
  todayYmd,
  canUpdateStatus,
  canEdit,
  onToggleDone,
  onChangeStatus,
  onOpenDrawer,
  onEdit,
}: MyDayTaskRowProps) {
  const overdue = isTaskOverdue(task, todayYmd);
  const isSelf = isSelfAssignedTask(task, currentUserId);
  const isDone = task.status === 'Completed';

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-slate-50/70">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <button
          type="button"
          disabled={!canUpdateStatus}
          onClick={() => onToggleDone(task)}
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
              onClick={() => onOpenDrawer(task.id)}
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
                  {formatEstimatedMinutes(task.estimatedMinutes)} est.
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
          disabled={!canUpdateStatus}
          value={task.status}
          onChange={(e) =>
            onChangeStatus(task.id, e.target.value as TaskStatus)
          }
          className="h-7 rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-700 focus:border-[#635BDB] focus:outline-none cursor-pointer"
        >
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <div className="flex items-center gap-1 text-xs tabular-nums">
          <span
            className={
              overdue ? 'font-semibold text-rose-600' : 'text-slate-500'
            }
          >
            {formatMonthDay(task.dueDate)}
          </span>
          {overdue && <OverduePill />}
        </div>
        <div className="flex items-center gap-0.5 border-l border-slate-100 pl-2">
          <button
            type="button"
            onClick={() => onOpenDrawer(task.id)}
            title="View details"
            aria-label={`View ${task.code}`}
            className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <Eye className="h-3.5 w-3.5" />
          </button>
          {canEdit && (
            <button
              type="button"
              onClick={() => onEdit(task)}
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
});
