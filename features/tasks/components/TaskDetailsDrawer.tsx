'use client';

import React, { useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import {
  Calendar,
  Edit3,
  FolderKanban,
  History,
  Lock,
  Paperclip,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  OverlayLoadingFallback,
  PanelLoadingFallback,
} from '@/components/common/LazyFallback';
import { Modal } from '@/components/common/Modal';
import { OverduePill, StatusBadge } from '@/components/common/StatusBadge';
import { PriorityBadge } from '@/components/common/PriorityBadge';
import { UserAvatar } from '@/components/common/UserAvatar';
import { useWorkspace } from '@/features/providers';
import { canDeleteTaskItem, canEditTaskItem, isSelfAssignedTask } from '@/lib/auth-client';
import { todayYmdLocal } from '@/lib/domain-helpers';
import { Attachment, Priority, TaskStatus } from '@/types';
import { formatShortDate, formatTimestamp, isTaskOverdue } from '@/lib/utils';
import {
  isBlockedAttachmentExtension,
  MAX_TASK_ATTACHMENT_BYTES,
} from '../lib/attachments';
import { TaskAttachmentRowActions } from './TaskAttachmentPreviewModal';

const TaskInlineComments = dynamic(
  () => import('./TaskInlineComments').then((m) => m.TaskInlineComments),
  { ssr: false, loading: () => <PanelLoadingFallback /> }
);
const ConfirmDialog = dynamic(
  () =>
    import('@/components/common/ConfirmDialog').then((m) => m.ConfirmDialog),
  { ssr: false, loading: () => <OverlayLoadingFallback /> }
);
const TaskAttachmentPreviewModal = dynamic(
  () =>
    import('./TaskAttachmentPreviewModal').then(
      (m) => m.TaskAttachmentPreviewModal
    ),
  { ssr: false, loading: () => <OverlayLoadingFallback /> }
);

const STATUSES: TaskStatus[] = [
  'Todo',
  'In Progress',
  'In Review',
  'Completed',
  'Blocked',
];

const PRIORITIES: Priority[] = ['Low', 'Medium', 'High', 'Urgent'];

export function TaskDetailsDrawer() {
  const {
    selectedTaskId,
    openTaskDrawer,
    tasks,
    teamMembers,
    currentUserId,
    currentMember,
    activeRole,
    permissions,
    getMemberById,
    getProjectById,
    updateTask,
    updateTaskStatus,
    deleteTask,
    openEditTaskModal,
    ensureTaskDetailsLoaded,
    upsertTasksInState,
    pushToast,
  } = useWorkspace();

  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [previewAttachment, setPreviewAttachment] =
    useState<Attachment | null>(null);
  const [uploadingAttachment, setUploadingAttachment] = useState(false);

  const task = useMemo(
    () => tasks.find((t) => t.id === selectedTaskId) ?? null,
    [tasks, selectedTaskId]
  );

  useEffect(() => {
    if (task && task.detailsLoaded === false) {
      void ensureTaskDetailsLoaded(task.id);
    }
  }, [task, ensureTaskDetailsLoaded]);
  const project = task ? getProjectById(task.projectId) : undefined;
  const assignee = task ? getMemberById(task.assigneeId) : undefined;
  const assignedBy = task ? getMemberById(task.assignedById) : undefined;
  const overdue = task ? isTaskOverdue(task, todayYmdLocal()) : false;
  const isSelfTask = task ? isSelfAssignedTask(task, currentUserId) : false;
  const canEditThisTask = task ? canEditTaskItem(currentMember, task) : false;
  const canDeleteThisTask = task ? canDeleteTaskItem(currentMember, task) : false;

  const canUpdateStatus =
    Boolean(task) &&
    !permissions.isReadOnly &&
    permissions.canUpdateTaskStatus &&
    (activeRole !== 'EMPLOYEE' || task?.assigneeId === currentUserId);

  const handleAttachFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!task || !e.target.files?.length || permissions.isReadOnly) return;
    const file = e.target.files[0];
    e.target.value = '';

    if (isBlockedAttachmentExtension(file.name)) {
      pushToast({
        title: 'File blocked',
        description: `Unsupported or unsafe file type: "${file.name}".`,
        variant: 'danger',
      });
      return;
    }
    if (file.size <= 0) {
      pushToast({
        title: 'Empty file',
        description: `"${file.name}" is empty and cannot be uploaded.`,
        variant: 'danger',
      });
      return;
    }
    if (file.size > MAX_TASK_ATTACHMENT_BYTES) {
      pushToast({
        title: 'File too large',
        description: `"${file.name}" exceeds the 10 MB per-attachment limit.`,
        variant: 'danger',
      });
      return;
    }

    setUploadingAttachment(true);
    try {
      const formData = new FormData();
      formData.append('file', file);

      const res = await fetch(`/api/tasks/${task.id}/attachments`, {
        method: 'POST',
        credentials: 'same-origin',
        body: formData,
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        pushToast({
          title: 'Attachment blocked',
          description: err.error || 'Unable to upload attachment.',
          variant: 'danger',
        });
        return;
      }
      const payload = (await res.json().catch(() => null)) as {
        ok?: boolean;
        data?: import('@/types').Task;
      } | null;
      if (payload?.ok && payload.data) {
        upsertTasksInState([{ ...payload.data, detailsLoaded: true }]);
      }
      pushToast({ title: `Attached ${file.name}`, variant: 'success' });
    } finally {
      setUploadingAttachment(false);
    }
  };

  return (
    <>
      <Modal
        open={Boolean(task)}
        onClose={() => openTaskDrawer(null)}
        title={task ? `${task.code} — Task Details` : 'Task Details'}
        subtitle={project ? project.name : undefined}
        variant="drawer"
        maxWidth="560px"
        footer={
          task ? (
            <div className="flex w-full items-center justify-between gap-2">
              {canDeleteThisTask ? (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteOpen(true)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-rose-200 bg-white px-3 text-xs font-medium text-rose-600 hover:bg-rose-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete
                </button>
              ) : (
                <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                  {permissions.isReadOnly ? (
                    'Read-only access'
                  ) : activeRole === 'EMPLOYEE' && !isSelfTask ? (
                    <>
                      <Lock className="h-3 w-3" />
                      Assigned by {assignedBy?.name ?? 'Admin'} · Details locked
                    </>
                  ) : null}
                </span>
              )}
              <div className="flex items-center gap-2">
                {canEditThisTask && (
                  <button
                    type="button"
                    onClick={() => {
                      openTaskDrawer(null);
                      openEditTaskModal(task);
                    }}
                    className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    Edit Task
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => openTaskDrawer(null)}
                  className="h-9 rounded-[10px] bg-[#635BDB] px-4 text-xs font-medium text-white hover:bg-[#5249C9]"
                >
                  Done
                </button>
              </div>
            </div>
          ) : undefined
        }
      >
        {task && (
          <div className="space-y-6">
            <div>
              <div className="flex flex-wrap items-center gap-2 mb-2">
                <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-medium text-slate-600">
                  {task.code}
                </span>
                <StatusBadge status={task.status} />
                <PriorityBadge priority={task.priority} />
                {overdue && <OverduePill />}
              </div>
              <h2 className="text-base font-semibold text-slate-900 leading-snug">
                {task.title}
              </h2>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed whitespace-pre-line">
                {task.description || 'No detailed description provided.'}
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3.5 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-2">
              <div>
                <span className="block text-[11px] font-medium uppercase tracking-wider text-slate-400 mb-1">
                  Status
                </span>
                <select
                  aria-label="Update task status"
                  disabled={!canUpdateStatus}
                  value={task.status}
                  onChange={async (e) => {
                    const next = e.target.value as TaskStatus;
                    const ok = await updateTaskStatus(task.id, next);
                    if (ok) {
                      pushToast({
                        title: `Marked ${task.code} as ${next}`,
                        variant: 'success',
                      });
                    }
                  }}
                  className="h-8 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-800 disabled:bg-slate-100 disabled:text-slate-500 focus:border-[#635BDB] focus:outline-none"
                >
                  {STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <span className="block text-[11px] font-medium uppercase tracking-wider text-slate-400 mb-1">
                  Priority
                </span>
                <select
                  aria-label="Update task priority"
                  disabled={!canEditThisTask || permissions.isReadOnly}
                  value={task.priority}
                  onChange={async (e) => {
                    const next = e.target.value as Priority;
                    const ok = await updateTask(task.id, { priority: next });
                    if (ok) {
                      pushToast({
                        title: `Priority updated to ${next}`,
                        variant: 'default',
                      });
                    }
                  }}
                  className="h-8 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-800 disabled:bg-slate-100 disabled:text-slate-500 focus:border-[#635BDB] focus:outline-none"
                >
                  {PRIORITIES.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <span className="block text-[11px] font-medium uppercase tracking-wider text-slate-400 mb-1">
                  Assignee
                </span>
                <div className="flex items-center gap-2">
                  <UserAvatar member={assignee} size="xs" />
                  <select
                    aria-label="Change assignee"
                    disabled={!permissions.canAssignTask || permissions.isReadOnly}
                    value={task.assigneeId}
                    onChange={async (e) => {
                      const ok = await updateTask(task.id, {
                        assigneeId: e.target.value,
                      });
                      if (ok) {
                        pushToast({
                          title: 'Assignee updated',
                          variant: 'success',
                        });
                      }
                    }}
                    className="h-8 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs font-medium text-slate-800 disabled:bg-slate-100 disabled:text-slate-500 focus:border-[#635BDB] focus:outline-none"
                  >
                    {teamMembers
                      .filter((m) => {
                        if (!project) return m.status === 'ACTIVE' || m.id === task.assigneeId;
                        const allowedIds = new Set([project.ownerId, ...project.memberIds]);
                        return (
                          (m.status === 'ACTIVE' && allowedIds.has(m.id)) ||
                          m.id === task.assigneeId
                        );
                      })
                      .map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              <div>
                <span className="block text-[11px] font-medium uppercase tracking-wider text-slate-400 mb-1">
                  Assigned By
                </span>
                <div className="flex h-8 items-center gap-2">
                  <UserAvatar member={assignedBy} size="xs" />
                  <span className="text-xs font-medium text-slate-700 truncate">
                    {assignedBy?.name ?? 'System'}
                  </span>
                </div>
              </div>

              <div>
                <span className="block text-[11px] font-medium uppercase tracking-wider text-slate-400 mb-1">
                  Project
                </span>
                {project ? (
                  <Link
                    href={`/dashboard/projects/${project.id}`}
                    prefetch={false}
                    onClick={() => openTaskDrawer(null)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#635BDB] hover:underline"
                  >
                    <FolderKanban className="h-3.5 w-3.5" />
                    {project.name}
                  </Link>
                ) : (
                  <span className="text-xs text-slate-500">—</span>
                )}
              </div>

              <div>
                <span className="block text-[11px] font-medium uppercase tracking-wider text-slate-400 mb-1">
                  Schedule
                </span>
                <div className="flex items-center gap-1.5 text-xs text-slate-700">
                  <Calendar className="h-3.5 w-3.5 text-slate-400" />
                  <span>
                    {formatShortDate(task.startDate)} →{' '}
                    <strong className={overdue ? 'text-rose-600' : 'text-slate-900'}>
                      {formatShortDate(task.dueDate)}
                    </strong>
                  </span>
                </div>
              </div>
            </div>

            {/* Attachments */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <h3 className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                  <Paperclip className="h-3.5 w-3.5 text-slate-400" />
                  Attachments ({task.attachments.length})
                </h3>
                {!permissions.isReadOnly && (
                  <label className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50">
                    <Upload className="h-3 w-3 text-[#635BDB]" />
                    {uploadingAttachment ? 'Uploading...' : 'Add File'}
                    <input
                      type="file"
                      disabled={uploadingAttachment}
                      onChange={handleAttachFile}
                      className="sr-only"
                    />
                  </label>
                )}
              </div>
              {task.attachments.length === 0 ? (
                <p className="text-xs text-slate-400">No attachments yet.</p>
              ) : (
                <div className="space-y-1.5">
                  {task.attachments.map((att) => (
                    <div
                      key={att.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="font-medium text-slate-700 truncate">
                          {att.name}
                        </p>
                        <div className="mt-0.5 flex items-center gap-2 text-[11px] text-slate-400">
                          <span>
                            {att.type} · {att.size}
                          </span>
                          {!att.hasFile && !att.dataBase64 && (
                            <span className="rounded bg-amber-50 px-1.5 py-0.2 text-[10px] font-medium text-amber-700 border border-amber-200">
                              Re-upload to view/download
                            </span>
                          )}
                        </div>
                      </div>
                      <TaskAttachmentRowActions
                        attachment={att}
                        taskId={task.id}
                        onView={setPreviewAttachment}
                        onDownloadUnavailable={() =>
                          pushToast({
                            title: 'File preview unavailable',
                            description:
                              'This older attachment only saved filename metadata. Re-upload the document to enable preview and download.',
                            variant: 'default',
                          })
                        }
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Comments */}
            <TaskInlineComments task={task} inDrawer />

            {/* Activity History */}
            <div>
              <h3 className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 mb-3">
                <History className="h-3.5 w-3.5 text-slate-400" />
                Activity History
              </h3>
              <ol className="space-y-2.5 border-l border-slate-200 ml-2 pl-4">
                {task.history.map((h) => {
                  const actor = getMemberById(h.actorId);
                  return (
                    <li key={h.id} className="relative text-xs">
                      <span className="absolute -left-[21px] top-1.5 h-2 w-2 rounded-full border border-white bg-slate-300" />
                      <p className="text-slate-700">
                        <span className="font-medium text-slate-900">
                          {actor?.name ?? 'User'}
                        </span>{' '}
                        {h.action}
                      </p>
                      <span className="text-[11px] text-slate-400">
                        {formatTimestamp(h.timestamp)}
                      </span>
                    </li>
                  );
                })}
              </ol>
            </div>
          </div>
        )}
      </Modal>

      {task && confirmDeleteOpen && (
        <ConfirmDialog
          open={confirmDeleteOpen}
          onClose={() => setConfirmDeleteOpen(false)}
          onConfirm={() => {
            void deleteTask(task.id);
            setConfirmDeleteOpen(false);
          }}
          title={`Delete ${task.code}?`}
          description={`This will permanently remove "${task.title}" from ${project?.name ?? 'the workspace'}.`}
          confirmLabel="Delete Task"
          variant="danger"
          noteLabel=""
        />
      )}

      {previewAttachment && (
        <TaskAttachmentPreviewModal
          attachment={previewAttachment}
          taskId={task?.id}
          onClose={() => setPreviewAttachment(null)}
        />
      )}
    </>
  );
}
