'use client';

import React, { memo, useMemo, useState } from 'react';
import { MessageSquare, NotebookPen } from 'lucide-react';
import { PriorityBadge } from '@/components/common/PriorityBadge';
import { StatusBadge } from '@/components/common/StatusBadge';
import { UserAvatar } from '@/components/common/UserAvatar';
import { cn, formatMonthDay, isTaskOverdue } from '@/lib/utils';
import { todayYmdLocal } from '@/lib/domain-helpers';
import type { Project, Task, TaskStatus, TeamMember, WorkspaceNote } from '@/types';

const STATUSES: TaskStatus[] = [
  'Todo',
  'In Progress',
  'In Review',
  'Completed',
  'Blocked',
];

interface TaskKanbanBoardProps {
  tasks: Task[];
  notes: WorkspaceNote[];
  isReadOnly: boolean;
  canChangeStatusFor: (task: Task) => boolean;
  getMemberById: (id: string) => TeamMember | undefined;
  getProjectById: (id: string) => Project | undefined;
  onUpdateStatus: (taskId: string, status: TaskStatus) => Promise<unknown>;
  onOpenTask: (taskId: string) => void;
}

export const TaskKanbanBoard = memo(function TaskKanbanBoard({
  tasks,
  notes,
  isReadOnly,
  canChangeStatusFor,
  getMemberById,
  getProjectById,
  onUpdateStatus,
  onOpenTask,
}: TaskKanbanBoardProps) {
  const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null);
  const [dragOverStatus, setDragOverStatus] = useState<TaskStatus | null>(null);
  const todayYmd = todayYmdLocal();

  // Group tasks by status once so drag-hover state changes don't re-filter per column
  const tasksByStatus = useMemo(() => {
    const grouped = new Map<TaskStatus, Task[]>();
    for (const s of STATUSES) grouped.set(s, []);
    for (const t of tasks) {
      const bucket = grouped.get(t.status);
      if (bucket) bucket.push(t);
    }
    return grouped;
  }, [tasks]);

  // Index first non-empty note per taskId once to eliminate O(T * N) nested filters
  const latestNoteByTaskId = useMemo(() => {
    const map = new Map<string, WorkspaceNote>();
    for (const n of notes) {
      if (!n.taskId || map.has(n.taskId)) continue;
      if (n.content.trim() || n.title.trim()) {
        map.set(n.taskId, n);
      }
    }
    return map;
  }, [notes]);

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-5">
      {STATUSES.map((status) => {
        const colTasks = tasksByStatus.get(status) ?? [];
        const isDropTarget = dragOverStatus === status;
        return (
          <div
            key={status}
            onDragOver={(e) => {
              if (isReadOnly) return;
              e.preventDefault();
              if (dragOverStatus !== status) setDragOverStatus(status);
            }}
            onDragLeave={() => setDragOverStatus(null)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOverStatus(null);
              if (draggedTaskId && !isReadOnly) {
                void onUpdateStatus(draggedTaskId, status);
                setDraggedTaskId(null);
              }
            }}
            className={cn(
              'flex min-h-[380px] flex-col rounded-xl border bg-slate-50/70 p-3 transition-colors',
              isDropTarget ? 'border-[#635BDB] bg-indigo-50/40' : 'border-slate-200'
            )}
          >
            <div className="mb-3 flex items-center justify-between gap-2 px-0.5">
              <StatusBadge status={status} />
              <span className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-semibold tabular-nums text-slate-600">
                {colTasks.length}
              </span>
            </div>

            <div className="max-h-[620px] space-y-2.5 overflow-y-auto pr-0.5">
              {colTasks.length === 0 ? (
                <div className="rounded-lg border border-dashed border-slate-200 bg-white/60 py-8 text-center text-[11px] text-slate-400">
                  {isReadOnly ? 'No tasks' : 'Drop task here'}
                </div>
              ) : (
                colTasks.slice(0, 24).map((task) => {
                  const assignee = getMemberById(task.assigneeId);
                  const project = getProjectById(task.projectId);
                  const overdue = isTaskOverdue(task, todayYmd);
                  const draggable = canChangeStatusFor(task);
                  const latestNote = latestNoteByTaskId.get(task.id);
                  return (
                    <div
                      key={task.id}
                      draggable={draggable}
                      onDragStart={() => draggable && setDraggedTaskId(task.id)}
                      onDragEnd={() => {
                        setDraggedTaskId(null);
                        setDragOverStatus(null);
                      }}
                      className={cn(
                        'group rounded-xl border border-slate-200 bg-white p-3 transition-shadow hover:border-slate-300 hover:shadow-xs',
                        draggable && 'cursor-grab active:cursor-grabbing'
                      )}
                    >
                      <div className="mb-1.5 flex items-center justify-between gap-2">
                        <span className="font-mono text-[10px] font-medium text-slate-400">
                          {task.code} · {project?.code}
                        </span>
                        <PriorityBadge priority={task.priority} compact />
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenTask(task.id)}
                        className="line-clamp-2 text-left text-xs font-medium leading-snug text-slate-900 hover:text-[#635BDB]"
                      >
                        {task.title}
                      </button>
                      {latestNote && (
                        <button
                          type="button"
                          onClick={() => onOpenTask(task.id)}
                          className="mt-2 flex w-full items-center gap-1.5 rounded-md border border-indigo-200/80 bg-indigo-50/70 px-2 py-1 text-left text-[10px] text-[#5249C9] hover:bg-indigo-100/70"
                        >
                          <NotebookPen className="h-3 w-3 shrink-0" />
                          <span className="truncate font-medium">
                            {latestNote.authorRole === 'Admin' ? 'Admin' : 'Note'}:{' '}
                            {latestNote.content.trim() || latestNote.title}
                          </span>
                        </button>
                      )}
                      <div className="mt-3 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <UserAvatar member={assignee} size="xs" />
                          <span className="max-w-[90px] truncate text-[11px] text-slate-500">
                            {assignee?.name.split(' ')[0]}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          {(task.detailsLoaded === false
                            ? (task.commentCount ?? task.comments.length)
                            : task.comments.length) > 0 && (
                            <span className="inline-flex items-center gap-0.5 text-[10px] text-[#635BDB]">
                              <MessageSquare className="h-2.5 w-2.5" />
                              {task.detailsLoaded === false
                                ? (task.commentCount ?? task.comments.length)
                                : task.comments.length}
                            </span>
                          )}
                          <span
                            className={cn(
                              'text-[11px] tabular-nums',
                              overdue ? 'font-semibold text-rose-600' : 'text-slate-400'
                            )}
                          >
                            {formatMonthDay(task.dueDate)}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
});
