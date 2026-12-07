'use client';

import React, {
  useCallback,
  useDeferredValue,
  useMemo,
  useState,
} from 'react';
import dynamic from 'next/dynamic';
import { LayoutGrid, List, Plus } from 'lucide-react';
import { EmptyState } from '@/components/common/EmptyState';
import { FilterDropdown } from '@/components/common/FilterDropdown';
import { OverlayLoadingFallback } from '@/components/common/LazyFallback';
import { PageHeader } from '@/components/common/PageHeader';
import { PaginationBar } from '@/components/common/PaginationBar';
import { SearchInput } from '@/components/common/SearchInput';
import { useWorkspace } from '@/features/providers';
import { isPersonalDailyPlanProject } from '@/lib/domain-helpers';
import { cn } from '@/lib/utils';
import type { Project, ProjectStatus } from '@/types';
import {
  buildProjectTaskStatsMap,
  getStatsFromMap,
} from '../utils/project.utils';
import { ProjectCard } from './ProjectCard';
import { ProjectListRow } from './ProjectListRow';

const CreateProjectDialog = dynamic(
  () => import('./CreateProjectDialog').then((m) => m.CreateProjectDialog),
  { ssr: false, loading: () => <OverlayLoadingFallback /> }
);

const ConfirmDialog = dynamic(
  () =>
    import('@/components/common/ConfirmDialog').then((m) => m.ConfirmDialog),
  { ssr: false, loading: () => <OverlayLoadingFallback /> }
);

const STATUSES: ProjectStatus[] = ['Active', 'Planning', 'On Hold', 'Completed'];
const DEFAULT_PAGE_SIZE = 12;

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
  const deferredSearch = useDeferredValue(search);
  const [statusFilter, setStatusFilter] = useState('all');
  const [deptFilter, setDeptFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [editingProject, setEditingProject] = useState<Project | null>(null);
  const [projectToDelete, setProjectToDelete] = useState<Project | null>(null);

  const assignedProjects = useMemo(
    () => projects.filter((p) => !isPersonalDailyPlanProject(p)),
    [projects]
  );

  // Single O(T) index built only when tasks change — avoids O(P * T) filtering on search/filter keystrokes.
  const taskStatsByProject = useMemo(
    () => buildProjectTaskStatsMap(tasks),
    [tasks]
  );

  const departmentOptions = useMemo(
    () => [
      { label: 'All', value: 'all' },
      ...departments
        .filter(
          (d) =>
            d.name !== 'Admin' ||
            assignedProjects.some((p) => p.departmentId === d.id)
        )
        .map((d) => ({ label: d.name, value: d.name })),
    ],
    [departments, assignedProjects]
  );

  const filteredProjects = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    return assignedProjects.filter((p) => {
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
    });
  }, [assignedProjects, deferredSearch, statusFilter, deptFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredProjects.length / pageSize));
  const currentPage = Math.min(page, totalPages);

  const paginatedProjects = useMemo(() => {
    if (filteredProjects.length <= pageSize && currentPage === 1) {
      return filteredProjects;
    }
    const start = (currentPage - 1) * pageSize;
    return filteredProjects.slice(start, start + pageSize);
  }, [filteredProjects, currentPage, pageSize]);

  const handleSearchChange = useCallback((value: string) => {
    setSearch(value);
    setPage(1);
  }, []);

  const handleStatusChange = useCallback((value: string) => {
    setStatusFilter(value);
    setPage(1);
  }, []);

  const handleDeptChange = useCallback((value: string) => {
    setDeptFilter(value);
    setPage(1);
  }, []);

  const handlePageSizeChange = useCallback((nextSize: number) => {
    setPageSize(nextSize);
    setPage(1);
  }, []);

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <PageHeader
        title="Projects"
        subtitle="Monitor timelines, team ownership, and task completion across authorized initiatives."
        badge={
          <span className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-xs font-medium text-slate-600 tabular-nums">
            {filteredProjects.length}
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
            onChange={handleSearchChange}
            placeholder="Search projects..."
            className="w-full sm:w-64"
          />
          <FilterDropdown
            label="Status"
            value={statusFilter}
            onChange={handleStatusChange}
            options={[
              { label: 'All', value: 'all' },
              ...STATUSES.map((s) => ({ label: s, value: s })),
            ]}
          />
          <FilterDropdown
            label="Department"
            value={deptFilter}
            onChange={handleDeptChange}
            options={departmentOptions}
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

      {filteredProjects.length === 0 ? (
        <EmptyState
          title="No projects found"
          description="Try clearing your search or check your authorized project memberships."
        />
      ) : viewMode === 'grid' ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {paginatedProjects.map((project) => (
              <ProjectCard
                key={project.id}
                project={project}
                stats={getStatsFromMap(taskStatsByProject, project.id)}
                owner={getMemberById(project.ownerId)}
                getMemberById={getMemberById}
                canEdit={permissions.canEditProject}
                canDelete={permissions.canDeleteProject}
                onEdit={setEditingProject}
                onDelete={setProjectToDelete}
              />
            ))}
          </div>
          {filteredProjects.length > pageSize && (
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
              <PaginationBar
                page={currentPage}
                pageSize={pageSize}
                total={filteredProjects.length}
                itemLabel="projects"
                pageSizeOptions={[12, 24, 48]}
                onPageChange={setPage}
                onPageSizeChange={handlePageSizeChange}
              />
            </div>
          )}
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="divide-y divide-slate-100">
            {paginatedProjects.map((project) => (
              <ProjectListRow
                key={project.id}
                project={project}
                stats={getStatsFromMap(taskStatsByProject, project.id)}
                owner={getMemberById(project.ownerId)}
                canEdit={permissions.canEditProject}
                onEdit={setEditingProject}
              />
            ))}
          </div>
          {filteredProjects.length > pageSize && (
            <PaginationBar
              page={currentPage}
              pageSize={pageSize}
              total={filteredProjects.length}
              itemLabel="projects"
              pageSizeOptions={[12, 24, 48]}
              onPageChange={setPage}
              onPageSizeChange={handlePageSizeChange}
            />
          )}
        </div>
      )}

      {editingProject && (
        <CreateProjectDialog
          open
          onClose={() => setEditingProject(null)}
          editingProject={editingProject}
        />
      )}

      {projectToDelete && (
        <ConfirmDialog
          open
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
