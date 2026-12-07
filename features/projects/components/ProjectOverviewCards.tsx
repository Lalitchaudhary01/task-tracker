'use client';

import React, { memo } from 'react';
import { Calendar } from 'lucide-react';
import { ProgressBar } from '@/components/common/ProgressBar';
import { UserAvatar } from '@/components/common/UserAvatar';
import { formatShortDate } from '@/lib/utils';
import type { Project, TeamMember } from '@/types';
import type { ProjectTaskStats } from '../utils/project.utils';

interface ProjectOverviewCardsProps {
  project: Project;
  owner?: TeamMember;
  stats: ProjectTaskStats;
}

export const ProjectOverviewCards = memo(function ProjectOverviewCards({
  project,
  owner,
  stats,
}: ProjectOverviewCardsProps) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="text-xs font-medium text-slate-500">Completion</div>
        <div className="mt-1.5 flex items-baseline justify-between">
          <span className="text-2xl font-semibold text-slate-900 tabular-nums">
            {stats.pct}%
          </span>
          <span className="text-xs text-slate-500">
            {stats.completed}/{stats.total} tasks
          </span>
        </div>
        <ProgressBar
          value={stats.pct}
          label={`${project.name} completion`}
          className="mt-2.5"
          barClassName="transition-none"
        />
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="text-xs font-medium text-slate-500">Workload Status</div>
        <div className="mt-2 flex items-center gap-4 text-xs">
          <div>
            <span className="block text-lg font-semibold text-slate-900 tabular-nums">
              {stats.inProgress}
            </span>
            <span className="text-slate-500">In Progress</span>
          </div>
          <div className="h-8 w-px bg-slate-100" />
          <div>
            <span className="block text-lg font-semibold text-rose-600 tabular-nums">
              {stats.blocked}
            </span>
            <span className="text-slate-500">Blocked</span>
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="text-xs font-medium text-slate-500">Project Owner</div>
        <div className="mt-2.5 flex items-center gap-2.5">
          <UserAvatar member={owner} size="md" showAvailability />
          <div>
            <div className="text-xs font-semibold text-slate-900">
              {owner?.name ?? 'Assigned Owner'}
            </div>
            <div className="text-[11px] text-slate-500">
              {owner?.roleTitle ?? ''} · {project.department}
            </div>
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="text-xs font-medium text-slate-500">Timeline</div>
        <div className="mt-2.5 flex items-center gap-2 text-xs text-slate-700">
          <Calendar className="h-4 w-4 text-slate-400" />
          <span>
            {formatShortDate(project.startDate)} →{' '}
            <strong className="text-slate-900">
              {formatShortDate(project.deadline)}
            </strong>
          </span>
        </div>
        <div className="mt-1.5 text-[11px] text-slate-400">
          {project.memberIds.length} active team member
          {project.memberIds.length === 1 ? '' : 's'}
        </div>
      </div>
    </div>
  );
});
