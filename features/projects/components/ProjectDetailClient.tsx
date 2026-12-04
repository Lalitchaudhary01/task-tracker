'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  Calendar,
  Edit3,
  Plus,
  UserMinus,
  UserPlus,
} from 'lucide-react';
import { useWorkspace } from '@/features/providers';
import { StatusBadge, OverduePill } from '@/components/common/StatusBadge';
import { PriorityBadge } from '@/components/common/PriorityBadge';
import { UserAvatar } from '@/components/common/UserAvatar';
import { EmptyState } from '@/components/common/EmptyState';
import { AccessDenied } from '@/components/common/AccessDenied';
import { CreateProjectDialog } from './CreateProjectDialog';
import { ProjectMilestonesReadOnlyPanel } from '@/features/finance/components/milestones/ProjectMilestonesReadOnlyPanel';
import { Project } from '@/types';
import { isAdminMember } from '@/lib/auth-client';
import { formatMonthDay, formatShortDate, isTaskOverdue } from '@/lib/utils';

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
  const [memberToAdd, setMemberToAdd] = useState('');
  const [forbidden, setForbidden] = useState(false);
  const [fetchedProject, setFetchedProject] = useState<Project | null>(null);

  const projectFromStore = projects.find((p) => p.id === projectId);
  const project = projectFromStore ?? fetchedProject;

  useEffect(() => {
    if (projectFromStore) {
      return;
    }
    let active = true;
    fetch(`/api/projects/${projectId}`, { credentials: 'same-origin' })
      .then(async (res) => {
        if (res.status === 403) {
          if (active) setForbidden(true);
          return null;
        }
        return res.ok ? ((await res.json()) as { project: Project }) : null;
      })
      .then((data) => {
        if (active && data?.project) {
          setForbidden(false);
          setFetchedProject(data.project);
        }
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
  const completedCount = projectTasks.filter((t) => t.status === 'Completed').length;
  const inProgressCount = projectTasks.filter((t) => t.status === 'In Progress').length;
  const blockedCount = projectTasks.filter((t) => t.status === 'Blocked').length;
  const pct =
    projectTasks.length > 0
      ? Math.round((completedCount / projectTasks.length) * 100)
      : 0;

  const availableMembers = teamMembers.filter(
    (m) =>
      m.status === 'ACTIVE' &&
      !isAdminMember(m) &&
      !project.memberIds.includes(m.id)
  );

  const handleAddMember = async () => {
    if (!memberToAdd) return;
    const ok = await addProjectMember(project.id, memberToAdd);
    if (ok) setMemberToAdd('');
  };

  const handleRemoveMember = async (memberId: string) => {
    if (memberId === project.ownerId) return;
    await removeProjectMember(project.id, memberId);
  };

  return (
    <div className="mx-auto max-w-[1400px] space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <Link
            href="/dashboard/projects"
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

      {/* Progress Overview Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Completion</div>
          <div className="mt-1.5 flex items-baseline justify-between">
            <span className="text-2xl font-semibold text-slate-900 tabular-nums">
              {pct}%
            </span>
            <span className="text-xs text-slate-500">
              {completedCount}/{projectTasks.length} tasks
            </span>
          </div>
          <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-[#635BDB]"
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Workload Status</div>
          <div className="mt-2 flex items-center gap-4 text-xs">
            <div>
              <span className="block text-lg font-semibold text-slate-900 tabular-nums">
                {inProgressCount}
              </span>
              <span className="text-slate-500">In Progress</span>
            </div>
            <div className="h-8 w-px bg-slate-100" />
            <div>
              <span className="block text-lg font-semibold text-rose-600 tabular-nums">
                {blockedCount}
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

      {/* Main Content */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <section className="xl:col-span-8 rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
            <h2 className="text-sm font-semibold text-slate-900">
              Project Tasks ({projectTasks.length})
            </h2>
            {permissions.canCreateTask && (
              <button
                type="button"
                onClick={() => openCreateTaskModal(project.id)}
                className="text-xs font-medium text-[#635BDB] hover:underline"
              >
                + Add Task
              </button>
            )}
          </div>
          {projectTasks.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No authorized tasks found for this project.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {projectTasks.map((t) => {
                const assignee = getMemberById(t.assigneeId);
                const overdue = isTaskOverdue(t);
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => openTaskDrawer(t.id)}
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
          )}
        </section>

        <div className="xl:col-span-4 space-y-6">
          <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="border-b border-slate-100 px-5 py-3.5">
              <h2 className="text-sm font-semibold text-slate-900">
                Project Members ({project.memberIds.length})
              </h2>
            </div>
            <div className="divide-y divide-slate-100">
              {project.memberIds.map((mId) => {
                const m = getMemberById(mId);
                if (!m) return null;
                const isOwner = m.id === project.ownerId;
                return (
                  <div
                    key={m.id}
                    className="flex items-center justify-between gap-2 px-5 py-2.5"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <UserAvatar member={m} size="sm" showAvailability />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-slate-900">
                          {m.name}
                        </p>
                        <p className="truncate text-[11px] text-slate-500">
                          {m.roleTitle}
                          {isOwner ? ' · Owner' : ''}
                        </p>
                      </div>
                    </div>
                    {!isOwner && permissions.canManageProjectMembers && (
                      <button
                        type="button"
                        onClick={() => void handleRemoveMember(m.id)}
                        title={`Remove ${m.name}`}
                        aria-label={`Remove ${m.name} from project`}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <UserMinus className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
            {permissions.canManageProjectMembers && availableMembers.length > 0 && (
              <div className="flex items-center gap-2 border-t border-slate-100 bg-slate-50/70 p-3">
                <select
                  aria-label="Select member to add"
                  value={memberToAdd}
                  onChange={(e) => setMemberToAdd(e.target.value)}
                  className="h-8 flex-1 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-800"
                >
                  <option value="">Add member to project...</option>
                  {availableMembers.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.department})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!memberToAdd}
                  onClick={() => void handleAddMember()}
                  className="inline-flex h-8 items-center gap-1 rounded-lg bg-slate-900 px-2.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-40"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  Add
                </button>
              </div>
            )}
          </section>
        </div>
      </div>

      <ProjectMilestonesReadOnlyPanel projectId={project.id} />

      <CreateProjectDialog
        open={editOpen}
        onClose={() => setEditOpen(false)}
        editingProject={project}
      />
    </div>
  );
}
