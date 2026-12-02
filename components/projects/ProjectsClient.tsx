'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Calendar,
  Edit3,
  LayoutGrid,
  List,
  Plus,
  Trash2,
  Users,
} from 'lucide-react';
import { useWorkspace } from '@/components/providers/WorkspaceProvider';
import { PageHeader } from '@/components/common/PageHeader';
import { SearchInput } from '@/components/common/SearchInput';
import { FilterDropdown } from '@/components/common/FilterDropdown';
import { StatusBadge } from '@/components/common/StatusBadge';
import { UserAvatar } from '@/components/common/UserAvatar';
import { EmptyState } from '@/components/common/EmptyState';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { CreateProjectDialog } from './CreateProjectDialog';
import { Project, ProjectStatus } from '@/types';
import { cn, formatShortDate } from '@/lib/utils';

const STATUSES: ProjectStatus[] = ['Active', 'Planning', 'On Hold', 'Completed'];

export function ProjectsClient() {
  const {
    projects,
    tasks,
    departments,
    permissions,
    getMemberById,
    openCreateProjectModal,
    deleteProject,
  } = useWorkspace();

  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [deptFilter, setDeptFilter] = useState('all');
  const [editingProject, setEditingProject] = useState<Project | null>(null);
  const [projectToDelete, setProjectToDelete] = useState<Project | null>(null);

  const enrichedProjects = useMemo(() => {
    const q = search.trim().toLowerCase();
    return projects
      .filter((p) => {
        if (q) {
          const match =
            p.name.toLowerCase().includes(q) ||
            p.code.toLowerCase().includes(q) ||
            p.description.toLowerCase().includes(q);
          if (!match) return false;
        }
        if (statusFilter !== 'all' && p.status !== statusFilter) return false;
        if (deptFilter !== 'all' && p.department !== deptFilter) return false;
        return true;
      })
      .map((project) => {
        const projTasks = tasks.filter((t) => t.projectId === project.id);
        const completedTasks = projTasks.filter(
          (t) => t.status === 'Completed'
        ).length;
        const pct =
          projTasks.length > 0
            ? Math.round((completedTasks / projTasks.length) * 100)
            : 0;
        return {
          project,
          totalTasks: projTasks.length,
          completedTasks,
          pct,
          owner: getMemberById(project.ownerId),
        };
      });
  }, [projects, tasks, search, statusFilter, deptFilter, getMemberById]);

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <PageHeader
        title="Projects"
        subtitle="Monitor timelines, team ownership, and task completion across authorized initiatives."
        badge={
          <span className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-xs font-medium text-slate-600 tabular-nums">
            {enrichedProjects.length}
          </span>
        }
        actions={
          permissions.canCreateProject ? (
            <button
              type="button"
              onClick={openCreateProjectModal}
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#635BDB] px-3.5 text-xs font-medium text-white hover:bg-[#5249C9]"
            >
              <Plus className="h-3.5 w-3.5" />
              Create Project
            </button>
          ) : undefined
        }
      />

      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder="Search projects..."
            className="w-full sm:w-64"
          />
          <FilterDropdown
            label="Status"
            value={statusFilter}
            onChange={setStatusFilter}
            options={[
              { label: 'All', value: 'all' },
              ...STATUSES.map((s) => ({ label: s, value: s })),
            ]}
          />
          <FilterDropdown
            label="Department"
            value={deptFilter}
            onChange={setDeptFilter}
            options={[
              { label: 'All', value: 'all' },
              ...departments
                .filter(
                  (d) =>
                    d.name !== 'Admin' ||
                    projects.some((p) => p.departmentId === d.id)
                )
                .map((d) => ({ label: d.name, value: d.name })),
            ]}
          />
        </div>

        <div
          role="tablist"
          aria-label="Project layout toggle"
          className="inline-flex rounded-[10px] border border-slate-200 bg-slate-50 p-0.5"
        >
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'grid'}
            onClick={() => setViewMode('grid')}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium',
              viewMode === 'grid'
                ? 'bg-white text-slate-900 shadow-xs border-b-2 border-[#635BDB]'
                : 'text-slate-500 hover:text-slate-800'
            )}
          >
            <LayoutGrid className="h-3.5 w-3.5" />
            Grid
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'list'}
            onClick={() => setViewMode('list')}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium',
              viewMode === 'list'
                ? 'bg-white text-slate-900 shadow-xs border-b-2 border-[#635BDB]'
                : 'text-slate-500 hover:text-slate-800'
            )}
          >
            <List className="h-3.5 w-3.5" />
            List
          </button>
        </div>
      </div>

      {enrichedProjects.length === 0 ? (
        <EmptyState
          title="No projects found"
          description="Try clearing your search or check your authorized project memberships."
        />
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {enrichedProjects.map(
            ({ project, totalTasks, completedTasks, pct, owner }) => (
              <div
                key={project.id}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 transition-colors hover:border-slate-300"
              >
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
                        className="mt-1.5 block text-sm font-semibold text-slate-900 hover:text-[#635BDB]"
                      >
                        {project.name}
                      </Link>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <StatusBadge status={project.status} />
                      {permissions.canEditProject && (
                        <button
                          type="button"
                          onClick={() => setEditingProject(project)}
                          aria-label={`Edit ${project.name}`}
                          title="Edit project"
                          className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                      )}
                      {permissions.canDeleteProject && (
                        <button
                          type="button"
                          onClick={() => setProjectToDelete(project)}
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
                        {completedTasks} of {totalTasks} tasks completed
                      </span>
                      <span className="font-semibold text-slate-800 tabular-nums">
                        {pct}%
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full bg-[#635BDB] transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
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
                      className="font-medium text-[#635BDB] hover:underline"
                    >
                      Open project
                    </Link>
                  </div>
                </div>
              </div>
            )
          )}
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
          {enrichedProjects.map(
            ({ project, totalTasks, completedTasks, pct, owner }) => (
              <div
                key={project.id}
                className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between hover:bg-slate-50/70"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-600">
                      {project.code}
                    </span>
                    <Link
                      href={`/dashboard/projects/${project.id}`}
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
                    <span className="text-xs text-slate-600">
                      {owner?.name}
                    </span>
                  </div>

                  <div className="flex items-center gap-1 text-xs text-slate-500">
                    <Users className="h-3.5 w-3.5 text-slate-400" />
                    <span>{project.memberIds.length}</span>
                  </div>

                  <div className="w-32">
                    <div className="mb-1 flex justify-between text-[11px] text-slate-500">
                      <span>
                        {completedTasks}/{totalTasks}
                      </span>
                      <span className="font-semibold text-slate-700">
                        {pct}%
                      </span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full bg-[#635BDB]"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>

                  <span className="text-xs text-slate-500 tabular-nums">
                    Due {formatShortDate(project.deadline)}
                  </span>

                  {permissions.canEditProject && (
                    <button
                      type="button"
                      onClick={() => setEditingProject(project)}
                      aria-label={`Edit ${project.name}`}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            )
          )}
        </div>
      )}

      <CreateProjectDialog
        open={Boolean(editingProject)}
        onClose={() => setEditingProject(null)}
        editingProject={editingProject}
      />

      {projectToDelete && (
        <ConfirmDialog
          open={Boolean(projectToDelete)}
          onClose={() => setProjectToDelete(null)}
          onConfirm={() => {
            void deleteProject(projectToDelete.id);
            setProjectToDelete(null);
          }}
          title={`Delete ${projectToDelete.name}?`}
          description="This permanently deletes the project and all tasks inside it."
          confirmLabel="Delete Project"
          variant="danger"
          noteLabel=""
        />
      )}
    </div>
  );
}
