'use client';

import React, { memo, useMemo, useState } from 'react';
import { PriorityBadge } from '@/components/common/PriorityBadge';
import { PaginationBar } from '@/components/common/PaginationBar';
import { OverduePill, StatusBadge } from '@/components/common/StatusBadge';
import { todayYmdLocal } from '@/lib/domain-helpers';
import { formatMonthDay, isTaskOverdue } from '@/lib/utils';
import type { Task, TeamMember } from '@/types';

const DETAIL_TASKS_PAGE_SIZE = 15;

interface ProjectTasksSectionProps {
  projectId: string;
  tasks: Task[];
  canCreateTask: boolean;
  getMemberById: (id?: string) => TeamMember | undefined;
  onOpenCreateTask: (projectId: string) => void;
  onOpenTaskDrawer: (taskId: string) => void;
}

export const ProjectTasksSection = memo(function ProjectTasksSection({
  projectId,
  tasks,
  canCreateTask,
  getMemberById,
  onOpenCreateTask,
  onOpenTaskDrawer,
}: ProjectTasksSectionProps) {
  const [page, setPage] = useState(1);
  const todayYmd = todayYmdLocal();

  const totalPages = Math.max(
    1,
    Math.ceil(tasks.length / DETAIL_TASKS_PAGE_SIZE)
  );
  const currentPage = Math.min(page, totalPages);

  const visibleTasks = useMemo(() => {
    if (tasks.length <= DETAIL_TASKS_PAGE_SIZE) return tasks;
    const start = (currentPage - 1) * DETAIL_TASKS_PAGE_SIZE;
    return tasks.slice(start, start + DETAIL_TASKS_PAGE_SIZE);
  }, [tasks, currentPage]);

  return (
    <section className="xl:col-span-8 rounded-xl border border-slate-200 bg-white overflow-hidden">
      <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
        <h2 className="text-sm font-semibold text-slate-900">
          Project Tasks ({tasks.length})
        </h2>
        {canCreateTask && (
          <button
            type="button"
            onClick={() => onOpenCreateTask(projectId)}
            className="text-xs font-medium text-[#635BDB] hover:underline"
          >
            + Add Task
          </button>
        )}
      </div>

      {tasks.length === 0 ? (
        <div className="p-8 text-center text-xs text-slate-500">
          No authorized tasks found for this project.
        </div>
      ) : (
        <>
          <div className="divide-y divide-slate-100">
            {visibleTasks.map((t) => {
              const assignee = getMemberById(t.assigneeId);
              const overdue = isTaskOverdue(t, todayYmd);
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onOpenTaskDrawer(t.id)}
                  className="flex w-full items-center justify-between gap-3 px-5 py-3 text-left hover:bg-slate-50/70"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] text-slate-400">
                        {t.code}
                      </span>
                      <span className="truncate text-xs font-medium text-slate-900">
                        {t.title}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center gap-2 text-[11px] text-slate-500">
                      <span>{assignee?.name}</span>
                      <span>·</span>
                      <span>Due {formatMonthDay(t.dueDate)}</span>
                      {overdue && <OverduePill />}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <PriorityBadge priority={t.priority} compact />
                    <StatusBadge status={t.status} />
                  </div>
                </button>
              );
            })}
          </div>

          {tasks.length > DETAIL_TASKS_PAGE_SIZE && (
            <PaginationBar
              page={currentPage}
              pageSize={DETAIL_TASKS_PAGE_SIZE}
              total={tasks.length}
              itemLabel="tasks"
              onPageChange={setPage}
            />
          )}
        </>
      )}
    </section>
  );
});
