'use client';

import React, { useMemo, useState } from 'react';
import { Search, Users } from 'lucide-react';
import { Modal } from '@/components/common/Modal';
import { UserAvatar } from '@/components/common/UserAvatar';
import { useWorkspace } from '@/components/providers/WorkspaceProvider';
import { formatRoleLabel, isAdminMember } from '@/lib/auth-client';
import { Project, ProjectStatus } from '@/types';
import { cn, REFERENCE_TODAY } from '@/lib/utils';

const PROJECT_STATUSES: ProjectStatus[] = [
  'Active',
  'Planning',
  'On Hold',
  'Completed',
];

interface CreateProjectDialogProps {
  open?: boolean;
  onClose?: () => void;
  editingProject?: Project | null;
}

function ProjectFormBody({
  editingProject,
  onDone,
}: {
  editingProject: Project | null;
  onDone: () => void;
}) {
  const {
    teamMembers,
    departments,
    currentMember,
    currentUserId,
    permissions,
    createProject,
    updateProject,
  } = useWorkspace();

  const isAdmin = isAdminMember(currentMember);

  const projectDepartments = useMemo(
    () => departments.filter((d) => d.name !== 'Admin'),
    [departments]
  );

  const initialDepartmentId =
    editingProject?.departmentId &&
    projectDepartments.some((d) => d.id === editingProject.departmentId)
      ? editingProject.departmentId
      : currentMember?.departmentId &&
          projectDepartments.some((d) => d.id === currentMember.departmentId)
        ? currentMember.departmentId
        : (projectDepartments[0]?.id ?? departments[0]?.id ?? '');

  const initialOwnerId =
    editingProject?.ownerId ?? currentUserId ?? teamMembers[0]?.id ?? '';

  const [name, setName] = useState(editingProject?.name ?? '');
  const [description, setDescription] = useState(
    editingProject?.description ?? ''
  );
  const [ownerId, setOwnerId] = useState(initialOwnerId);
  const [departmentId, setDepartmentId] = useState(initialDepartmentId);
  const [status, setStatus] = useState<ProjectStatus>(
    editingProject?.status ?? 'Active'
  );
  const [startDate, setStartDate] = useState(
    editingProject?.startDate ?? REFERENCE_TODAY
  );
  const [deadline, setDeadline] = useState(
    editingProject?.deadline ?? '2027-01-15'
  );
  const [memberIds, setMemberIds] = useState<string[]>(() => {
    if (editingProject) {
      return editingProject.memberIds.filter(
        (id) => !isAdminMember(teamMembers.find((m) => m.id === id))
      );
    }
    const creator = teamMembers.find((m) => m.id === initialOwnerId);
    return initialOwnerId && !isAdminMember(creator) ? [initialOwnerId] : [];
  });
  const [memberSearch, setMemberSearch] = useState('');
  const [error, setError] = useState('');

  const ownerIsAssignable = useMemo(() => {
    const owner = teamMembers.find((m) => m.id === ownerId);
    return Boolean(ownerId && !isAdminMember(owner));
  }, [teamMembers, ownerId]);

  const assignableMembers = useMemo(
    () =>
      teamMembers.filter(
        (m) =>
          !isAdminMember(m) &&
          (m.status === 'ACTIVE' || memberIds.includes(m.id) || m.id === ownerId)
      ),
    [teamMembers, memberIds, ownerId]
  );

  const filteredMembers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    if (!q) return assignableMembers;
    return assignableMembers.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        m.department.toLowerCase().includes(q) ||
        m.roleTitle.toLowerCase().includes(q) ||
        formatRoleLabel(m.systemRole).toLowerCase().includes(q)
    );
  }, [assignableMembers, memberSearch]);

  const effectiveSelectedIds = useMemo(() => {
    const set = new Set(memberIds);
    if (ownerId && ownerIsAssignable) set.add(ownerId);
    return set;
  }, [memberIds, ownerId, ownerIsAssignable]);

  const handleOwnerChange = (nextOwnerId: string) => {
    const prevOwnerId = ownerId;
    const nextOwner = teamMembers.find((m) => m.id === nextOwnerId);
    const nextAssignable = Boolean(nextOwnerId && !isAdminMember(nextOwner));
    setOwnerId(nextOwnerId);
    setMemberIds((prev) => {
      if (prev.length === 1 && prev[0] === prevOwnerId) {
        return nextAssignable ? [nextOwnerId] : [];
      }
      if (!nextAssignable) {
        return prev;
      }
      return prev.includes(nextOwnerId) ? prev : [...prev, nextOwnerId];
    });
  };

  const toggleMember = (id: string) => {
    if (id === ownerId && ownerIsAssignable) return;
    setMemberIds((prev) =>
      prev.includes(id) ? prev.filter((m) => m !== id) : [...prev, id]
    );
  };

  const selectAllMembers = () => {
    setMemberIds(assignableMembers.map((m) => m.id));
  };

  const clearNonOwnerMembers = () => {
    setMemberIds(ownerId && ownerIsAssignable ? [ownerId] : []);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Project name is required.');
      return;
    }
    const derivedCode =
      editingProject?.code?.trim().toUpperCase() ||
      name
        .trim()
        .split(/\s+/)
        .map((w) => w[0])
        .join('')
        .slice(0, 4)
        .toUpperCase();

    const finalMembers =
      ownerId && ownerIsAssignable && !memberIds.includes(ownerId)
        ? [ownerId, ...memberIds]
        : memberIds;

    if (editingProject) {
      const ok = await updateProject(editingProject.id, {
        name: name.trim(),
        code: derivedCode,
        description: description.trim(),
        ...(isAdmin ? { ownerId, departmentId } : {}),
        status,
        startDate,
        deadline,
        ...(permissions.canManageProjectMembers ? { memberIds: finalMembers } : {}),
      });
      if (ok) onDone();
    } else {
      const created = await createProject({
        name: name.trim(),
        code: derivedCode,
        description: description.trim(),
        ownerId,
        departmentId,
        status,
        startDate,
        deadline,
        memberIds: finalMembers,
      });
      if (created) onDone();
    }
  };

  return (
    <form id="project-modal-form" onSubmit={handleSubmit} className="min-w-0 space-y-3.5">
      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
          {error}
        </div>
      )}

      <div className="min-w-0">
        <label className="block text-xs font-medium text-slate-700 mb-1.5">
          Project Name <span className="text-rose-500">*</span>
        </label>
        <input
          type="text"
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g., Partner Onboarding Portal"
          className="h-9 w-full min-w-0 rounded-[10px] border border-slate-200 px-3 text-sm text-slate-900 focus:border-[#635BDB] focus:outline-none focus:ring-2 focus:ring-[#635BDB]/15"
        />
      </div>

      <div className="min-w-0">
        <label className="block text-xs font-medium text-slate-700 mb-1.5">
          Description
        </label>
        <textarea
          rows={2}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Summarize project scope, objectives, and key outcomes..."
          className="w-full min-w-0 rounded-[10px] border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-[#635BDB] focus:outline-none focus:ring-2 focus:ring-[#635BDB]/15"
        />
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3">
        <div className="min-w-0">
          <label className="block text-xs font-medium text-slate-700 mb-1.5">
            Project Manager / Owner
          </label>
          <select
            disabled={!isAdmin}
            value={ownerId}
            onChange={(e) => handleOwnerChange(e.target.value)}
            className="h-9 w-full min-w-0 rounded-[10px] border border-slate-200 bg-white px-2.5 text-sm text-slate-900 disabled:bg-slate-100 disabled:text-slate-500 focus:border-[#635BDB] focus:outline-none"
          >
            {teamMembers.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </div>
        <div className="min-w-0">
          <label className="block text-xs font-medium text-slate-700 mb-1.5">
            Department
          </label>
          <select
            disabled={!isAdmin}
            value={departmentId}
            onChange={(e) => setDepartmentId(e.target.value)}
            className="h-9 w-full min-w-0 rounded-[10px] border border-slate-200 bg-white px-2.5 text-sm text-slate-900 disabled:bg-slate-100 disabled:text-slate-500 focus:border-[#635BDB] focus:outline-none"
          >
            {projectDepartments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </div>
        <div className="min-w-0 sm:col-span-2 md:col-span-1">
          <label className="block text-xs font-medium text-slate-700 mb-1.5">
            Status
          </label>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as ProjectStatus)}
            className="h-9 w-full min-w-0 rounded-[10px] border border-slate-200 bg-white px-2.5 text-sm text-slate-900 focus:border-[#635BDB] focus:outline-none"
          >
            {PROJECT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="min-w-0">
          <label className="block text-xs font-medium text-slate-700 mb-1.5">
            Start Date
          </label>
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="h-9 w-full min-w-0 max-w-full rounded-[10px] border border-slate-200 px-3 text-sm text-slate-900 focus:border-[#635BDB] focus:outline-none"
          />
        </div>
        <div className="min-w-0">
          <label className="block text-xs font-medium text-slate-700 mb-1.5">
            Deadline
          </label>
          <input
            type="date"
            value={deadline}
            onChange={(e) => setDeadline(e.target.value)}
            className="h-9 w-full min-w-0 max-w-full rounded-[10px] border border-slate-200 px-3 text-sm text-slate-900 focus:border-[#635BDB] focus:outline-none"
          />
        </div>
      </div>

      {permissions.canManageProjectMembers && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
                <Users className="h-3.5 w-3.5 text-[#635BDB]" />
                Assign Project Members (Multi-select)
                <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-[#5249C9] border border-indigo-200/80">
                  {effectiveSelectedIds.size} assigned
                </span>
              </label>
              <p className="text-[11px] text-slate-400">
                Select multiple people for this project. Only assigned members appear in Task assignment.
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={selectAllMembers}
                className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
              >
                Select All
              </button>
              <button
                type="button"
                onClick={clearNonOwnerMembers}
                className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
              >
                {ownerIsAssignable ? 'Only Owner' : 'Clear'}
              </button>
            </div>
          </div>

          {assignableMembers.length > 4 && (
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={memberSearch}
                onChange={(e) => setMemberSearch(e.target.value)}
                placeholder="Search members by name, department, or role..."
                className="h-8 w-full rounded-lg border border-slate-200 bg-white pl-8 pr-3 text-xs text-slate-800 placeholder:text-slate-400 focus:border-[#635BDB] focus:outline-none"
              />
            </div>
          )}

          <div className="grid max-h-40 grid-cols-1 gap-1.5 overflow-y-auto rounded-xl border border-slate-200 p-2 sm:max-h-44 sm:grid-cols-2">
            {filteredMembers.length === 0 ? (
              <p className="col-span-full py-3 text-center text-xs text-slate-400">
                No matching members found.
              </p>
            ) : (
              filteredMembers.map((m) => {
                const isOwner = m.id === ownerId;
                const checked = effectiveSelectedIds.has(m.id);
                return (
                  <label
                    key={m.id}
                    className={cn(
                      'flex min-w-0 cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-2 text-xs transition-colors',
                      checked
                        ? 'border-indigo-200 bg-indigo-50/60'
                        : 'border-transparent hover:bg-slate-50'
                    )}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={isOwner}
                      onChange={() => toggleMember(m.id)}
                      className="h-3.5 w-3.5 shrink-0 rounded border-slate-300 text-[#635BDB] focus:ring-[#635BDB]"
                    />
                    <UserAvatar member={m} size="xs" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="font-medium text-slate-800 truncate">
                          {m.name}
                        </span>
                        {isOwner && (
                          <span className="shrink-0 rounded border border-indigo-200 bg-white px-1 py-0.2 text-[9px] font-semibold uppercase tracking-wide text-[#5249C9]">
                            Owner
                          </span>
                        )}
                      </div>
                      <span className="block text-[10px] text-slate-400 truncate">
                        {formatRoleLabel(m.systemRole)} · {m.department}
                      </span>
                    </div>
                  </label>
                );
              })
            )}
          </div>
        </div>
      )}
    </form>
  );
}

export function CreateProjectDialog({
  open: controlledOpen,
  onClose: controlledClose,
  editingProject = null,
}: CreateProjectDialogProps) {
  const { createProjectModalOpen, closeCreateProjectModal } = useWorkspace();

  const isOpen = controlledOpen ?? createProjectModalOpen;
  const handleClose = controlledClose ?? closeCreateProjectModal;

  return (
    <Modal
      open={isOpen}
      onClose={handleClose}
      title={editingProject ? `Edit ${editingProject.name}` : 'Create New Project'}
      subtitle="Configure ownership, team members, and target milestone deadline."
      maxWidth="640px"
      footer={
        <>
          <button
            type="button"
            onClick={handleClose}
            className="h-9 rounded-[10px] border border-slate-200 bg-white px-4 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="project-modal-form"
            className="h-9 rounded-[10px] bg-[#635BDB] px-4 text-xs font-medium text-white hover:bg-[#5249C9]"
          >
            {editingProject ? 'Save Project' : 'Create Project'}
          </button>
        </>
      }
    >
      {isOpen && (
        <ProjectFormBody
          key={editingProject?.id ?? 'new-project'}
          editingProject={editingProject}
          onDone={handleClose}
        />
      )}
    </Modal>
  );
}
