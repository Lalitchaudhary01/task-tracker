'use client';

import React, { memo } from 'react';
import dynamic from 'next/dynamic';
import {
  CheckCircle2,
  Edit3,
  Eye,
  Lock,
  MessageSquare,
  NotebookPen,
  Trash2,
} from 'lucide-react';
import { PriorityBadge } from '@/components/common/PriorityBadge';
import { OverduePill } from '@/components/common/StatusBadge';
import { UserAvatar } from '@/components/common/UserAvatar';
import { isSelfAssignedTask } from '@/lib/auth-client';
import { cn, formatMonthDay, isTaskOverdue } from '@/lib/utils';
import type {
  Project,
  Task,
  TaskStatus,
  TeamMember,
  UserRole,
  WorkspaceNote,
} from '@/types';

const TaskInlineComments = dynamic(
  () => import('./TaskInlineComments').then((m) => m.TaskInlineComments),
  { ssr: false }
);

const STATUSES: TaskStatus[] = [
  'Todo',
  'In Progress',
  'In Review',
  'Completed',
  'Blocked',
];

export interface TaskListRowProps {
  task: Task;
  assignee?: TeamMember;
  assigner?: TeamMember;
  project?: Project;
  taskNotes: WorkspaceNote[];
  latestNoteAuthor?: TeamMember;
  todayYmd: string;
  activeRole?: UserRole;
  isExpanded: boolean;
  canStatus: boolean;
  canEdit: boolean;
  canDelete: boolean;
  onToggleExpand: (taskId: string) => void;
  onToggleComplete: (taskId: string, nextStatus: TaskStatus) => void;
  onChangeStatus: (taskId: string, nextStatus: TaskStatus) => void;
  onOpenDrawer: (taskId: string) => void;
  onEdit: (task: Task) => void;
  onDelete: (task: Task) => void;
}

export const TaskListRow = memo(function TaskListRow({
  task,
  assignee,
  assigner,
  project,
  taskNotes,
  latestNoteAuthor,
  todayYmd,
  activeRole,
  isExpanded,
  canStatus,
  canEdit,
  canDelete,
  onToggleExpand,
  onToggleComplete,
  onChangeStatus,
  onOpenDrawer,
  onEdit,
  onDelete,
}: TaskListRowProps) {
  const overdue = isTaskOverdue(task, todayYmd);
  const latestNote = taskNotes[0];

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 hover:bg-slate-50/70">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <button
            type="button"
            disabled={!canStatus}
            onClick={() =>
              onToggleComplete(
                task.id,
                task.status === 'Completed' ? 'Todo' : 'Completed'
              )
            }
            aria-label={`Toggle completion for ${task.code}`}
            className={cn(
              'flex h-4 w-4 shrink-0 items-center justify-center rounded-full border transition-colors disabled:opacity-50 disabled:cursor-not-allowed',
              task.status === 'Completed'
                ? 'border-emerald-500 bg-emerald-500 text-white'
                : 'border-slate-300 text-transparent hover:border-[#635BDB]'
            )}
          >
            <CheckCircle2 className="h-3 w-3" />
          </button>

          <button
            type="button"
            onClick={() => onToggleExpand(task.id)}
            className="flex min-w-0 flex-1 flex-wrap items-center gap-2 text-left"
          >
            <span className="font-mono text-[11px] text-slate-400 shrink-0">
              {task.code}
            </span>
            <span
              className={cn(
                'truncate text-xs font-medium hover:text-[#635BDB]',
                task.status === 'Completed'
                  ? 'text-slate-400 line-through'
                  : 'text-slate-900'
              )}
            >
              {task.title}
            </span>
            {isSelfAssignedTask(task, task.assigneeId) ? (
              <span className="inline-flex items-center rounded border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-[10px] font-medium text-[#5249C9] shrink-0">
                Self Created
              </span>
            ) : (
              <span
                title={`Assigned by ${assigner?.name ?? 'Admin'}.`}
                className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-medium text-slate-500 shrink-0"
              >
                {activeRole === 'EMPLOYEE' && <Lock className="h-2.5 w-2.5" />}
                Assigned
              </span>
            )}
            {latestNote && (
              <span
                title={`${latestNoteAuthor?.name ?? latestNote.authorRole}: ${
                  latestNote.content.trim() || latestNote.title
                }`}
                className="inline-flex max-w-[260px] items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-[#5249C9] shrink-0"
              >
                <NotebookPen className="h-3 w-3 shrink-0" />
                <span className="truncate">
                  {latestNote.authorRole === 'Admin'
                    ? 'Admin'
                    : (latestNoteAuthor?.name.split(' ')[0] ?? 'Note')}
                  :{' '}
                  {latestNote.content.trim() || latestNote.title.trim()}
                </span>
                {taskNotes.length > 1 && (
                  <span className="rounded bg-white px-1 text-[10px] text-[#5249C9]">
                    +{taskNotes.length - 1}
                  </span>
                )}
              </span>
            )}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <span className="hidden md:inline-flex rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] text-slate-600">
            {project?.name}
          </span>
          <PriorityBadge priority={task.priority} compact />
          <select
            aria-label={`Change status for ${task.code}`}
            disabled={!canStatus}
            value={task.status}
            onChange={(e) =>
              onChangeStatus(task.id, e.target.value as TaskStatus)
            }
            className="h-7 rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-700 disabled:bg-slate-50 disabled:text-slate-400 focus:border-[#635BDB] focus:outline-none cursor-pointer disabled:cursor-not-allowed"
          >
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <div className="hidden sm:flex items-center gap-1.5 w-28">
            <UserAvatar member={assignee} size="xs" />
            <span className="truncate text-xs text-slate-600">
              {assignee?.name}
            </span>
          </div>
          <div className="flex items-center gap-1">
            <span
              className={cn(
                'text-xs tabular-nums',
                overdue ? 'font-semibold text-rose-600' : 'text-slate-500'
              )}
            >
              {formatMonthDay(task.dueDate)}
            </span>
            {overdue && <OverduePill />}
          </div>

          <div className="flex items-center gap-0.5 border-l border-slate-100 pl-2">
            <button
              type="button"
              onClick={() => onToggleExpand(task.id)}
              title="View comments"
              aria-label={`Toggle comments for ${task.code}`}
              aria-expanded={isExpanded}
              className={cn(
                'inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-[11px] font-medium transition-colors',
                isExpanded
                  ? 'bg-indigo-50 text-[#635BDB]'
                  : 'text-slate-500 hover:bg-slate-100'
              )}
            >
              <MessageSquare className="h-3.5 w-3.5" />
              <span className="tabular-nums">
                {task.detailsLoaded === false
                  ? (task.commentCount ?? task.comments.length)
                  : task.comments.length}
              </span>
            </button>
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
                title="Edit task"
                aria-label={`Edit ${task.code}`}
                className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <Edit3 className="h-3.5 w-3.5" />
              </button>
            )}
            {canDelete && (
              <button
                type="button"
                onClick={() => onDelete(task)}
                title="Delete task"
                aria-label={`Delete ${task.code}`}
                className="rounded-md p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {isExpanded && (
        <div className="border-t border-slate-100 bg-slate-50/60 px-4 py-3">
          <TaskInlineComments task={task} />
        </div>
      )}
    </div>
  );
});
