'use client';

import React, { memo } from 'react';
import Link from 'next/link';
import { Calendar, Edit3, Trash2 } from 'lucide-react';
import { ProgressBar } from '@/components/common/ProgressBar';
import { StatusBadge } from '@/components/common/StatusBadge';
import { UserAvatar } from '@/components/common/UserAvatar';
import { formatShortDate } from '@/lib/utils';
import type { Project, TeamMember } from '@/types';
import type { ProjectTaskStats } from '../utils/project.utils';

export interface ProjectCardProps {
  project: Project;
  stats: ProjectTaskStats;
  owner?: TeamMember;
  getMemberById: (id?: string) => TeamMember | undefined;
  canEdit: boolean;
  canDelete: boolean;
  onEdit: (project: Project) => void;
  onDelete: (project: Project) => void;
}

export const ProjectCard = memo(function ProjectCard({
  project,
  stats,
  owner,
  getMemberById,
  canEdit,
  canDelete,
  onEdit,
  onDelete,
}: ProjectCardProps) {
  return (
    <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 transition-colors hover:border-slate-300">
      <div>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-600">
                {project.code}
              </span>
              <span className="text-[11px] font-medium text-slate-400">
                {project.department}
              </span>
            </div>
            <Link
              href={`/dashboard/projects/${project.id}`}
              prefetch={false}
              className="mt-1.5 block text-sm font-semibold text-slate-900 hover:text-[#635BDB]"
            >
              {project.name}
            </Link>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <StatusBadge status={project.status} />
            {canEdit && (
              <button
                type="button"
                onClick={() => onEdit(project)}
                aria-label={`Edit ${project.name}`}
                title="Edit project"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <Edit3 className="h-3.5 w-3.5" />
              </button>
            )}
            {canDelete && (
              <button
                type="button"
                onClick={() => onDelete(project)}
                aria-label={`Delete ${project.name}`}
                title="Delete project"
                className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        <p className="mt-2 text-xs text-slate-500 line-clamp-2 leading-relaxed">
          {project.description}
        </p>
      </div>

      <div className="mt-5 space-y-3.5">
        <div>
          <div className="mb-1.5 flex items-center justify-between text-xs">
            <span className="text-slate-500">
              {stats.completed} of {stats.total} tasks completed
            </span>
            <span className="font-semibold text-slate-800 tabular-nums">
              {stats.pct}%
            </span>
          </div>
          <ProgressBar
            value={stats.pct}
            label={`${project.name} task completion`}
          />
        </div>

        <div className="flex items-center justify-between border-t border-slate-100 pt-3">
          <div className="flex items-center gap-2 min-w-0">
            <UserAvatar member={owner} size="xs" />
            <span className="truncate text-xs font-medium text-slate-700">
              {owner?.name ?? 'Owner'}
            </span>
          </div>

          <div className="flex items-center -space-x-1.5 shrink-0">
            {project.memberIds.slice(0, 4).map((mId) => (
              <UserAvatar
                key={mId}
                member={getMemberById(mId)}
                size="xs"
                className="ring-2 ring-white rounded-full"
              />
            ))}
            {project.memberIds.length > 4 && (
              <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-slate-100 text-[10px] font-medium text-slate-600 ring-2 ring-white">
                +{project.memberIds.length - 4}
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between text-[11px] text-slate-400">
          <span className="inline-flex items-center gap-1">
            <Calendar className="h-3 w-3" />
            {formatShortDate(project.startDate)} –{' '}
            {formatShortDate(project.deadline)}
          </span>
          <Link
            href={`/dashboard/projects/${project.id}`}
            prefetch={false}
            className="font-medium text-[#635BDB] hover:underline"
          >
            Open project
          </Link>
        </div>
      </div>
    </div>
  );
});
