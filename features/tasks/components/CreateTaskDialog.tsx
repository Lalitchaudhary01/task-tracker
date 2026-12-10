'use client';

import React, { useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { Paperclip, Trash2, Upload } from 'lucide-react';
import { OverlayLoadingFallback } from '@/components/common/LazyFallback';
import { Modal } from '@/components/common/Modal';
import { useWorkspace } from '@/features/providers';
import { isAdminMember } from '@/lib/auth-client';
import { isPersonalDailyPlanProject, todayYmdLocal } from '@/lib/domain-helpers';
import { Attachment, Priority, Task, TaskStatus } from '@/types';
import {
  formatAttachmentSize,
  inferAttachmentMimeType,
  isBlockedAttachmentExtension,
  MAX_TASK_ATTACHMENT_BYTES,
} from '../lib/attachments';
import {
  formatEstimatedMinutes,
  parseEstimatedDurationToMinutes,
} from '../lib/duration';
import { TaskAttachmentRowActions } from './TaskAttachmentPreviewModal';

const TaskAttachmentPreviewModal = dynamic(
  () =>
    import('./TaskAttachmentPreviewModal').then(
      (m) => m.TaskAttachmentPreviewModal
    ),
  { ssr: false, loading: () => <OverlayLoadingFallback /> }
);

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const idx = result.indexOf(',');
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(new Error(`Unable to read "${file.name}".`));
    reader.readAsDataURL(file);
  });
}

const STATUSES: TaskStatus[] = [
  'Todo',
  'In Progress',
  'In Review',
  'Completed',
  'Blocked',
];

const PRIORITIES: Priority[] = ['Low', 'Medium', 'High', 'Urgent'];

function TaskFormBody({
  editingTask,
  defaultProjectId,
  onDone,
}: {
  editingTask: Task | null;
  defaultProjectId?: string;
  onDone: () => void;
}) {
  const {
    projects,
    teamMembers,
    currentUserId,
    currentMember,
    permissions,
    createTask,
    updateTask,
    pushToast,
  } = useWorkspace();

  const todayYmd = todayYmdLocal();
  const selectableProjects = useMemo(
    () => projects.filter((p) => !isPersonalDailyPlanProject(p)),
    [projects]
  );
  const editingTaskProject = editingTask
    ? projects.find((p) => p.id === editingTask.projectId)
    : undefined;
  const editingPersonalTask = isPersonalDailyPlanProject(editingTaskProject);

  const [title, setTitle] = useState(editingTask?.title ?? '');
  const [description, setDescription] = useState(editingTask?.description ?? '');
  const initialProjectId =
    (editingPersonalTask &&
    (!permissions.canAssignTask || selectableProjects.length === 0)
      ? '__personal__'
      : editingTask?.projectId) ??
    defaultProjectId ??
    selectableProjects[0]?.id ??
    '__personal__';
  const [projectId, setProjectId] = useState(initialProjectId);

  const getProjectMembers = (targetProjectId: string) => {
    const proj = selectableProjects.find((p) => p.id === targetProjectId);
    if (!proj) {
      return teamMembers.filter(
        (m) => m.status === 'ACTIVE' && !isAdminMember(m)
      );
    }
    const allowedIds = new Set([proj.ownerId, ...proj.memberIds]);
    return teamMembers.filter(
      (m) => m.status === 'ACTIVE' && !isAdminMember(m) && allowedIds.has(m.id)
    );
  };

  const [assigneeId, setAssigneeId] = useState(() => {
    if (editingTask?.assigneeId) return editingTask.assigneeId;
    if (!permissions.canAssignTask) return currentUserId;
    const initialMembers = getProjectMembers(initialProjectId);
    if (initialMembers.some((m) => m.id === currentUserId)) {
      return currentUserId;
    }
    return initialMembers[0]?.id ?? '';
  });

  const selectedProject = useMemo(
    () => selectableProjects.find((p) => p.id === projectId),
    [selectableProjects, projectId]
  );

  const projectAssignableMembers = useMemo(() => {
    if (!selectedProject) {
      return teamMembers.filter(
        (m) =>
          (m.status === 'ACTIVE' && !isAdminMember(m)) ||
          m.id === editingTask?.assigneeId
      );
    }
    const allowedIds = new Set([
      selectedProject.ownerId,
      ...selectedProject.memberIds,
    ]);
    return teamMembers.filter(
      (m) =>
        (m.status === 'ACTIVE' && !isAdminMember(m) && allowedIds.has(m.id)) ||
        m.id === editingTask?.assigneeId
    );
  }, [selectedProject, teamMembers, editingTask?.assigneeId]);

  const handleProjectChange = (nextProjectId: string) => {
    setProjectId(nextProjectId);
    const nextMembers = getProjectMembers(nextProjectId);
    if (!nextMembers.some((m) => m.id === assigneeId)) {
      const preferred = nextMembers.find((m) => m.id === currentUserId);
      setAssigneeId(preferred?.id ?? nextMembers[0]?.id ?? '');
    }
  };
  const [priority, setPriority] = useState<Priority>(
    editingTask?.priority ?? 'Medium'
  );
  const [status, setStatus] = useState<TaskStatus>(editingTask?.status ?? 'Todo');
  const [startDate, setStartDate] = useState(
    editingTask?.plannedDate ?? editingTask?.startDate ?? todayYmd
  );
  const [dueDate, setDueDate] = useState(editingTask?.dueDate ?? todayYmd);
  const [estimatedMinutes, setEstimatedMinutes] = useState<string>(
    editingTask?.estimatedMinutes
      ? formatEstimatedMinutes(editingTask.estimatedMinutes)
      : ''
  );
  const parsedDurationPreview = useMemo(
    () =>
      estimatedMinutes.trim()
        ? parseEstimatedDurationToMinutes(estimatedMinutes)
        : null,
    [estimatedMinutes]
  );
  const [plannerNotes, setPlannerNotes] = useState(editingTask?.plannerNotes ?? '');
  const [attachments, setAttachments] = useState<Attachment[]>(
    editingTask?.attachments ?? []
  );
  const [previewAttachment, setPreviewAttachment] =
    useState<Attachment | null>(null);
  const [error, setError] = useState('');

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    const added: Attachment[] = [];
    for (const [idx, f] of Array.from(files).entries()) {
      if (isBlockedAttachmentExtension(f.name)) {
        pushToast({
          title: 'File blocked',
          description: `Unsupported or unsafe file type: "${f.name}".`,
          variant: 'danger',
        });
        continue;
      }
      if (f.size <= 0) {
        pushToast({
          title: 'Empty file',
          description: `"${f.name}" is empty and was skipped.`,
          variant: 'danger',
        });
        continue;
      }
      if (f.size > MAX_TASK_ATTACHMENT_BYTES) {
        pushToast({
          title: 'File too large',
          description: `"${f.name}" exceeds the 10 MB per-attachment limit.`,
          variant: 'danger',
        });
        continue;
      }

      try {
        const dataBase64 = await readFileAsBase64(f);
        added.push({
          id: `att-${Date.now()}-${idx}`,
          name: f.name,
          size: formatAttachmentSize(f.size),
          type: f.name.split('.').pop()?.toUpperCase() || 'FILE',
          mimeType: inferAttachmentMimeType(f.name, f.type),
          hasFile: true,
          dataBase64,
          uploadedAt: todayYmd,
        });
      } catch {
        pushToast({
          title: 'Read failed',
          description: `Could not read "${f.name}".`,
          variant: 'danger',
        });
      }
    }

    if (added.length > 0) {
      setAttachments((prev) => [...prev, ...added]);
    }
    e.target.value = '';
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Task title is required.');
      return;
    }
    if (!projectId) {
      setError('Please select a project.');
      return;
    }

    const parsedDuration = parseEstimatedDurationToMinutes(estimatedMinutes);
    if (!parsedDuration.ok) {
      setError(parsedDuration.error);
      return;
    }

    if (editingTask) {
      const ok = await updateTask(editingTask.id, {
        title: title.trim(),
        description: description.trim(),
        projectId,
        ...(permissions.canAssignTask ? { assigneeId } : {}),
        priority,
        status,
        startDate: startDate || todayYmd,
        dueDate: dueDate || startDate || todayYmd,
        plannedDate: startDate || todayYmd,
        estimatedMinutes: parsedDuration.minutes,
        plannerNotes: plannerNotes.trim(),
        attachments,
      });
      if (ok) {
        pushToast({
          title: `Updated ${editingTask.code}`,
          description: title.trim(),
          variant: 'success',
        });
        onDone();
      }
    } else {
      const created = await createTask({
        title: title.trim(),
        description: description.trim(),
        projectId,
        assigneeId: permissions.canAssignTask ? assigneeId : currentUserId,
        priority,
        status,
        startDate: startDate || todayYmd,
        dueDate: dueDate || startDate || todayYmd,
        plannedDate: startDate || todayYmd,
        estimatedMinutes: parsedDuration.minutes,
        plannerNotes: plannerNotes.trim(),
        attachments,
      });
      if (created) onDone();
    }
  };

  return (
    <>
    <form id="task-modal-form" onSubmit={handleSubmit} className="space-y-4">
      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
          {error}
        </div>
      )}

      <div>
        <label className="block text-xs font-medium text-slate-700 mb-1.5">
          Task Title <span className="text-rose-500">*</span>
        </label>
        <input
          type="text"
          autoFocus
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="e.g., Implement webhook signature validation for CRM"
          className="h-9 w-full rounded-[10px] border border-slate-200 px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#635BDB] focus:outline-none focus:ring-2 focus:ring-[#635BDB]/15"
        />
      </div>

      <div>
        <label className="block text-xs font-medium text-slate-700 mb-1.5">
          Detailed Description
        </label>
        <textarea
          rows={3}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Outline acceptance criteria, dependencies, and expected deliverables..."
          className="w-full rounded-[10px] border border-slate-200 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#635BDB] focus:outline-none focus:ring-2 focus:ring-[#635BDB]/15"
        />
      </div>

      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
        <div className="min-w-0">
          <label className="block text-xs font-medium text-slate-700 mb-1.5">
            Project <span className="text-rose-500">*</span>
          </label>
          <select
            value={projectId}
            onChange={(e) => handleProjectChange(e.target.value)}
            className="h-9 w-full min-w-0 rounded-[10px] border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-[#635BDB] focus:outline-none focus:ring-2 focus:ring-[#635BDB]/15"
          >
            {!permissions.canAssignTask && (
              <option value="__personal__">My Daily Plan (Personal)</option>
            )}
            {selectableProjects.length === 0 && permissions.canAssignTask ? (
              <option value="__personal__">My Daily Plan</option>
            ) : (
              selectableProjects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))
            )}
            {editingPersonalTask &&
              permissions.canAssignTask &&
              selectableProjects.length > 0 &&
              editingTaskProject && (
                <option value={editingTaskProject.id}>
                  {editingTaskProject.name}
                </option>
              )}
          </select>
        </div>

        <div className="min-w-0">
          <label className="block text-xs font-medium text-slate-700 mb-1.5">
            Assign To
          </label>
          {!permissions.canAssignTask ? (
            <input
              type="text"
              disabled
              value={`Self-Assigned (${currentMember?.name ?? 'Me'})`}
              className="h-9 w-full min-w-0 rounded-[10px] border border-slate-200 bg-slate-100 px-3 text-sm text-slate-600"
            />
          ) : (
            <select
              value={assigneeId}
              onChange={(e) => setAssigneeId(e.target.value)}
              className="h-9 w-full min-w-0 rounded-[10px] border border-slate-200 bg-white px-3 text-sm text-slate-900 disabled:bg-slate-100 disabled:text-slate-500 focus:border-[#635BDB] focus:outline-none focus:ring-2 focus:ring-[#635BDB]/15"
            >
              {projectAssignableMembers.length === 0 ? (
                <option value="">No project members assigned</option>
              ) : (
                projectAssignableMembers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.roleTitle})
                  </option>
                ))
              )}
            </select>
          )}
          {!permissions.canAssignTask ? (
            <p className="mt-1 text-[11px] text-slate-400">
              Self-created tasks are assigned to you and can be edited anytime.
            </p>
          ) : selectedProject ? (
            <p className="mt-1 text-[11px] text-slate-400">
              Showing {projectAssignableMembers.length} member
              {projectAssignableMembers.length === 1 ? '' : 's'} assigned to{' '}
              <span className="font-medium text-slate-600">{selectedProject.name}</span>
            </p>
          ) : null}
        </div>

        <div className="min-w-0">
          <label className="block text-xs font-medium text-slate-700 mb-1.5">
            Priority
          </label>
          <select
            value={priority}
            onChange={(e) => setPriority(e.target.value as Priority)}
            className="h-9 w-full min-w-0 rounded-[10px] border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-[#635BDB] focus:outline-none focus:ring-2 focus:ring-[#635BDB]/15"
          >
            {PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </div>

        <div className="min-w-0">
          <label className="block text-xs font-medium text-slate-700 mb-1.5">
            Status
          </label>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as TaskStatus)}
            className="h-9 w-full min-w-0 rounded-[10px] border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-[#635BDB] focus:outline-none focus:ring-2 focus:ring-[#635BDB]/15"
          >
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>

        <div className="min-w-0">
          <label className="block text-xs font-medium text-slate-700 mb-1.5">
            Planned Date
          </label>
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="h-9 w-full min-w-0 max-w-full rounded-[10px] border border-slate-200 px-3 text-sm text-slate-900 focus:border-[#635BDB] focus:outline-none focus:ring-2 focus:ring-[#635BDB]/15"
          />
        </div>

        <div className="min-w-0">
          <label className="block text-xs font-medium text-slate-700 mb-1.5">
            Due Date <span className="text-[11px] font-normal text-slate-400">(optional)</span>
          </label>
          <input
            type="date"
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
            className="h-9 w-full min-w-0 max-w-full rounded-[10px] border border-slate-200 px-3 text-sm text-slate-900 focus:border-[#635BDB] focus:outline-none focus:ring-2 focus:ring-[#635BDB]/15"
          />
        </div>

        <div className="min-w-0 sm:col-span-2 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
          <div className="min-w-0">
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Estimated Time{' '}
              {parsedDurationPreview === null ? (
                <span className="text-[11px] font-normal text-slate-400">
                  (mins or hours, optional)
                </span>
              ) : parsedDurationPreview.ok && parsedDurationPreview.minutes !== null ? (
                <span className="text-[11px] font-medium text-emerald-600">
                  = {formatEstimatedMinutes(parsedDurationPreview.minutes)} ({parsedDurationPreview.minutes}m)
                </span>
              ) : (
                <span className="text-[11px] font-medium text-amber-600">
                  (use e.g. 45m, 2h, 1h 30m)
                </span>
              )}
            </label>
            <input
              type="text"
              inputMode="text"
              value={estimatedMinutes}
              onChange={(e) => {
                setEstimatedMinutes(e.target.value);
                if (error) setError('');
              }}
              placeholder="e.g., 45m, 2h, 1h 30m, 90"
              className="h-9 w-full rounded-[10px] border border-slate-200 px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#635BDB] focus:outline-none focus:ring-2 focus:ring-[#635BDB]/15"
            />
          </div>
          <div className="min-w-0">
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Daily Notes <span className="text-[11px] font-normal text-slate-400">(optional)</span>
            </label>
            <input
              type="text"
              value={plannerNotes}
              onChange={(e) => setPlannerNotes(e.target.value)}
              placeholder="Short reminder or checklist note..."
              className="h-9 w-full rounded-[10px] border border-slate-200 px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#635BDB] focus:outline-none focus:ring-2 focus:ring-[#635BDB]/15"
            />
          </div>
        </div>
      </div>

      <div>
        <label className="block text-xs font-medium text-slate-700 mb-1.5">
          Attachments
        </label>
        <label className="flex cursor-pointer items-center justify-center gap-2 rounded-[10px] border border-dashed border-slate-300 bg-slate-50/60 px-4 py-3 text-xs text-slate-600 hover:border-[#635BDB] hover:bg-indigo-50/30 transition-colors">
          <Upload className="h-4 w-4 text-slate-400" />
          <span>Attach specification, screenshot, or document</span>
          <input
            type="file"
            multiple
            onChange={handleFilePick}
            className="sr-only"
          />
        </label>

        {attachments.length > 0 && (
          <ul className="mt-2 space-y-1.5">
            {attachments.map((att) => (
              <li
                key={att.id}
                className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Paperclip className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                  <span className="truncate font-medium text-slate-700">
                    {att.name}
                  </span>
                  <span className="text-slate-400 shrink-0">({att.size})</span>
                  {!att.hasFile && !att.dataBase64 && (
                    <span className="shrink-0 rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 border border-amber-200">
                      Re-upload to view
                    </span>
                  )}
                </span>
                <div className="flex items-center gap-1 shrink-0">
                  <TaskAttachmentRowActions
                    attachment={att}
                    taskId={editingTask?.id}
                    compact
                    onView={setPreviewAttachment}
                    onDownloadUnavailable={() =>
                      pushToast({
                        title: 'File preview unavailable',
                        description:
                          'This older attachment only saved filename metadata. Re-upload the file to view and download.',
                        variant: 'default',
                      })
                    }
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setAttachments((prev) =>
                        prev.filter((item) => item.id !== att.id)
                      )
                    }
                    aria-label={`Remove ${att.name}`}
                    className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-rose-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </form>
    {previewAttachment && (
      <TaskAttachmentPreviewModal
        attachment={previewAttachment}
        taskId={editingTask?.id}
        onClose={() => setPreviewAttachment(null)}
      />
    )}
    </>
  );
}

export function CreateTaskDialog() {
  const {
    createTaskModalOpen,
    closeCreateTaskModal,
    createTaskDefaultProjectId,
    editingTask,
  } = useWorkspace();

  return (
    <Modal
      open={createTaskModalOpen}
      onClose={closeCreateTaskModal}
      title={editingTask ? `Edit Task ${editingTask.code}` : 'Create New Task'}
      subtitle={
        editingTask
          ? 'Update task scope, assignee, schedule, or priority.'
          : 'Assign work to a teammate and track progress across your project.'
      }
      maxWidth="620px"
      footer={
        <>
          <button
            type="button"
            onClick={closeCreateTaskModal}
            className="h-9 rounded-[10px] border border-slate-200 bg-white px-4 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="task-modal-form"
            className="h-9 rounded-[10px] bg-[#635BDB] px-4 text-xs font-medium text-white hover:bg-[#5249C9] transition-colors"
          >
            {editingTask ? 'Save Changes' : 'Create Task'}
          </button>
        </>
      }
    >
      {createTaskModalOpen && (
        <TaskFormBody
          key={`${editingTask?.id ?? 'new'}-${createTaskDefaultProjectId ?? ''}`}
          editingTask={editingTask}
          defaultProjectId={createTaskDefaultProjectId}
          onDone={closeCreateTaskModal}
        />
      )}
    </Modal>
  );
}
