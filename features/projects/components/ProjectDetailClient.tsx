'use client';

import React, { useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { ArrowLeft, Edit3, Plus } from 'lucide-react';
import { AccessDenied } from '@/components/common/AccessDenied';
import { EmptyState } from '@/components/common/EmptyState';
import {
  OverlayLoadingFallback,
  PanelLoadingFallback,
} from '@/components/common/LazyFallback';
import { StatusBadge } from '@/components/common/StatusBadge';
import { useWorkspace } from '@/features/providers';
import { isAdminMember } from '@/lib/auth-client';
import type { Project } from '@/types';
import { getProjectByIdAction } from '../actions';
import {
  buildProjectTaskStatsMap,
  getStatsFromMap,
} from '../utils/project.utils';
import { ProjectMembersPanel } from './ProjectMembersPanel';
import { ProjectOverviewCards } from './ProjectOverviewCards';
import { ProjectTasksSection } from './ProjectTasksSection';

const CreateProjectDialog = dynamic(
  () => import('./CreateProjectDialog').then((m) => m.CreateProjectDialog),
  { ssr: false, loading: () => <OverlayLoadingFallback /> }
);

const ProjectMilestonesReadOnlyPanel = dynamic(
  () =>
    import(
      '@/features/finance/components/milestones/ProjectMilestonesReadOnlyPanel'
    ).then((m) => m.ProjectMilestonesReadOnlyPanel),
  { loading: () => <PanelLoadingFallback /> }
);

export function ProjectDetailClient({ projectId }: { projectId: string }) {
  const {
    projects,
    tasks,
    teamMembers,
    permissions,
    getMemberById,
    addProjectMember,
    removeProjectMember,
    openTaskDrawer,
    openCreateTaskModal,
  } = useWorkspace();

  const [editOpen, setEditOpen] = useState(false);
  const [forbidden, setForbidden] = useState(false);
  const [fetchedProject, setFetchedProject] = useState<Project | null>(null);

  const projectFromStore = projects.find((p) => p.id === projectId);
  const project = projectFromStore ?? fetchedProject;

  useEffect(() => {
    if (projectFromStore) {
      return;
    }
    let active = true;
    void getProjectByIdAction(projectId)
      .then((res) => {
        if (!active) return;
        if (!res.ok) {
          if (res.status === 403) {
            setForbidden(true);
          }
          return;
        }
        setForbidden(false);
        setFetchedProject(res.data);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [projectId, projectFromStore]);

  const projectTasks = useMemo(
    () => tasks.filter((t) => t.projectId === projectId),
    [tasks, projectId]
  );

  const projectStats = useMemo(() => {
    const statsMap = buildProjectTaskStatsMap(projectTasks);
    return getStatsFromMap(statsMap, projectId);
  }, [projectTasks, projectId]);

  const availableMembers = useMemo(() => {
    if (!project) return [];
    const memberSet = new Set(project.memberIds);
    return teamMembers.filter(
      (m) => m.status === 'ACTIVE' && !isAdminMember(m) && !memberSet.has(m.id)
    );
  }, [teamMembers, project]);

  if (!projectFromStore && forbidden) {
    return (
      <AccessDenied
        title="Project Access Denied (403)"
        description="You are not authorized to view this project. Project-level access is strictly enforced on the server."
        backHref="/dashboard/projects"
        backLabel="Back to Projects"
      />
    );
  }

  if (!project) {
    return (
      <div className="mx-auto max-w-[1200px]">
        <EmptyState
          title="Project not found"
          description="This project may have been removed or is not authorized for your account."
          action={
            <Link
              href="/dashboard/projects"
              prefetch={false}
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#635BDB] px-4 text-xs font-medium text-white"
            >
              Back to Projects
            </Link>
          }
        />
      </div>
    );
  }

  const owner = getMemberById(project.ownerId);

  return (
    <div className="mx-auto max-w-[1400px] space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <Link
            href="/dashboard/projects"
            prefetch={false}
            className="mb-2 inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            All Projects
          </Link>
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs font-semibold text-slate-600">
              {project.code}
            </span>
            <h1 className="text-xl font-semibold tracking-tight text-slate-900">
              {project.name}
            </h1>
            <StatusBadge status={project.status} size="md" />
          </div>
          <p className="mt-1 max-w-2xl text-sm text-slate-500">
            {project.description}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {permissions.canEditProject && (
            <button
              type="button"
              onClick={() => setEditOpen(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Edit3 className="h-3.5 w-3.5" />
              Edit Project
            </button>
          )}
          {permissions.canCreateTask && (
            <button
              type="button"
              onClick={() => openCreateTaskModal(project.id)}
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#635BDB] px-3.5 text-xs font-medium text-white hover:bg-[#5249C9]"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Task
            </button>
          )}
        </div>
      </div>

      <ProjectOverviewCards
        project={project}
        owner={owner}
        stats={projectStats}
      />

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <ProjectTasksSection
          projectId={project.id}
          tasks={projectTasks}
          canCreateTask={permissions.canCreateTask}
          getMemberById={getMemberById}
          onOpenCreateTask={openCreateTaskModal}
          onOpenTaskDrawer={openTaskDrawer}
        />

        <ProjectMembersPanel
          project={project}
          availableMembers={availableMembers}
          canManageMembers={permissions.canManageProjectMembers}
          getMemberById={getMemberById}
          onAddMember={addProjectMember}
          onRemoveMember={removeProjectMember}
        />
      </div>

      <ProjectMilestonesReadOnlyPanel projectId={project.id} />

      {editOpen && (
        <CreateProjectDialog
          open
          onClose={() => setEditOpen(false)}
          editingProject={project}
        />
      )}
    </div>
  );
}
