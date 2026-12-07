'use client';

import React, { memo } from 'react';
import Link from 'next/link';
import { Edit3, Users } from 'lucide-react';
import { ProgressBar } from '@/components/common/ProgressBar';
import { StatusBadge } from '@/components/common/StatusBadge';
import { UserAvatar } from '@/components/common/UserAvatar';
import { formatShortDate } from '@/lib/utils';
import type { Project, TeamMember } from '@/types';
import type { ProjectTaskStats } from '../utils/project.utils';

export interface ProjectListRowProps {
  project: Project;
  stats: ProjectTaskStats;
  owner?: TeamMember;
  canEdit: boolean;
  onEdit: (project: Project) => void;
}

export const ProjectListRow = memo(function ProjectListRow({
  project,
  stats,
  owner,
  canEdit,
  onEdit,
}: ProjectListRowProps) {
  return (
    <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between hover:bg-slate-50/70">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-600">
            {project.code}
          </span>
          <Link
            href={`/dashboard/projects/${project.id}`}
            prefetch={false}
            className="text-sm font-semibold text-slate-900 hover:text-[#635BDB]"
          >
            {project.name}
          </Link>
          <StatusBadge status={project.status} />
        </div>
        <p className="mt-1 text-xs text-slate-500 line-clamp-1">
          {project.description}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-4 shrink-0">
        <div className="flex items-center gap-2">
          <UserAvatar member={owner} size="xs" />
          <span className="text-xs text-slate-600">{owner?.name}</span>
        </div>

        <div className="flex items-center gap-1 text-xs text-slate-500">
          <Users className="h-3.5 w-3.5 text-slate-400" />
          <span>{project.memberIds.length}</span>
        </div>

        <div className="w-32">
          <div className="mb-1 flex justify-between text-[11px] text-slate-500">
            <span>
              {stats.completed}/{stats.total}
            </span>
            <span className="font-semibold text-slate-700">{stats.pct}%</span>
          </div>
          <ProgressBar
            value={stats.pct}
            label={`${project.name} task completion`}
            barClassName="transition-none"
          />
        </div>

        <span className="text-xs text-slate-500 tabular-nums">
          Due {formatShortDate(project.deadline)}
        </span>

        {canEdit && (
          <button
            type="button"
            onClick={() => onEdit(project)}
            aria-label={`Edit ${project.name}`}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <Edit3 className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    </div>
  );
});
