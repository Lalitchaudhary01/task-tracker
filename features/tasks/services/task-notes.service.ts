import { nowIsoLocal } from '@/lib/domain-helpers';
import { runAfterResponseSafely } from '@/lib/server-after';
import type { AuthUser } from '@/lib/rbac';
import { NotificationDispatcherService } from '@/features/notifications/services';
import type { ActionResult, WorkspaceNote } from '@/types';
import {
  createWorkspaceNoteRecord,
  deleteWorkspaceNoteRecord,
  findWorkspaceNoteForAccess,
  updateWorkspaceNoteRecord,
} from '../repositories/task.repository';
import type { CreateNoteInput, UpdateNoteInput } from '../types/task.types';
import { resolveNoteTargetsService } from './task-validation.service';

async function notifyMentionedUser(params: {
  actor: AuthUser;
  mentionedUserId: string;
  noteId: string;
  noteTitle: string;
  noteContent: string;
  projectId: string | null | undefined;
  taskId: string | null | undefined;
  projectName?: string;
  taskCode?: string;
  timestamp: string;
}) {
  if (params.mentionedUserId === params.actor.id) return;
  const scopeParts = [
    params.projectName ? `Project: ${params.projectName}` : null,
    params.taskCode ? `Task: ${params.taskCode}` : null,
  ].filter(Boolean);
  const trimmed = params.noteContent.trim();
  const preview =
    trimmed.length > 80 ? `${trimmed.slice(0, 77)}...` : trimmed;
  const body = preview
    ? `${params.noteTitle}: "${preview}"`
    : params.noteTitle;

  await runAfterResponseSafely('tasks:noteMention:notification', async () => {
    await NotificationDispatcherService.dispatch({
      workspaceId: params.actor.workspaceId,
      recipientIds: [params.mentionedUserId],
      actorId: params.actor.id,
      category: params.taskId ? 'TASKS' : params.projectId ? 'PROJECTS' : 'GENERAL',
      eventType: 'WORKSPACE_NOTE_MENTION',
      severity: 'INFO',
      title: `${params.actor.name} added a note${
        params.taskCode ? ` on ${params.taskCode}` : ''
      }`,
      message: `${body}${
        scopeParts.length ? ` (${scopeParts.join(' · ')})` : ''
      }`,
      timestamp: params.timestamp,
      link: params.taskId
        ? '/dashboard/tasks'
        : params.projectId
          ? `/dashboard/projects/${params.projectId}`
          : '/dashboard/tasks',
      targetId: params.taskId ?? params.projectId ?? params.noteId,
      targetType: params.taskId ? 'task' : params.projectId ? 'project' : null,
      metadata: { noteId: params.noteId },
    });
  });
}

export async function createNoteService(
  user: AuthUser,
  input: CreateNoteInput
): Promise<ActionResult<WorkspaceNote>> {
  const targets = await resolveNoteTargetsService(user, {
    projectId: input.projectId || null,
    taskId: input.taskId || null,
    mentionedUserId: input.mentionedUserId || null,
  });
  if (!targets.ok) {
    return { ok: false, error: targets.error };
  }

  const updatedAt = nowIsoLocal();
  const created = await createWorkspaceNoteRecord({
    title: input.title.trim() || 'Untitled Note',
    content: input.content,
    projectId: targets.projectId ?? null,
    taskId: targets.taskId ?? null,
    mentionedUserId: targets.mentionedUserId ?? null,
    authorId: user.id,
    pinned: Boolean(input.pinned),
    updatedAt,
  });

  if (targets.mentionedUserId && targets.mentionedUserId !== user.id) {
    await notifyMentionedUser({
      actor: user,
      mentionedUserId: targets.mentionedUserId,
      noteId: created.id,
      noteTitle: created.title,
      noteContent: created.content,
      projectId: targets.projectId,
      taskId: targets.taskId,
      projectName: targets.projectName,
      taskCode: targets.taskCode,
      timestamp: updatedAt,
    });
  }

  return {
    ok: true,
    data: {
      id: created.id,
      title: created.title,
      content: created.content,
      projectId: created.projectId ?? undefined,
      taskId: created.taskId ?? undefined,
      mentionedUserId: created.mentionedUserId ?? undefined,
      authorId: created.authorId,
      authorRole: created.author.loginRole,
      pinned: created.pinned,
      updatedAt: created.updatedAt,
    },
  };
}

export async function updateNoteService(
  user: AuthUser,
  noteId: string,
  updates: UpdateNoteInput
): Promise<ActionResult<WorkspaceNote>> {
  const existing = await findWorkspaceNoteForAccess(noteId, user.workspaceId);
  if (!existing) {
    return { ok: false, error: 'Note not found.' };
  }
  if (!user.isAdmin && existing.authorId !== user.id) {
    return { ok: false, error: 'Forbidden: you can only edit your own notes.' };
  }

  const targets = await resolveNoteTargetsService(user, {
    projectId:
      updates.projectId !== undefined ? updates.projectId : existing.projectId,
    taskId: updates.taskId !== undefined ? updates.taskId : existing.taskId,
    mentionedUserId:
      updates.mentionedUserId !== undefined
        ? updates.mentionedUserId
        : existing.mentionedUserId,
  });
  if (!targets.ok) {
    return { ok: false, error: targets.error };
  }

  const updatedAt = nowIsoLocal();
  const shouldPersistProject =
    updates.projectId !== undefined || updates.taskId !== undefined;

  const updated = await updateWorkspaceNoteRecord(noteId, {
    ...(updates.title !== undefined && { title: updates.title }),
    ...(updates.content !== undefined && { content: updates.content }),
    ...(shouldPersistProject && { projectId: targets.projectId ?? null }),
    ...(updates.taskId !== undefined && { taskId: targets.taskId ?? null }),
    ...(updates.mentionedUserId !== undefined && {
      mentionedUserId: targets.mentionedUserId ?? null,
    }),
    ...(updates.pinned !== undefined && { pinned: updates.pinned }),
    updatedAt,
  });

  if (
    updates.mentionedUserId &&
    updates.mentionedUserId !== existing.mentionedUserId &&
    updates.mentionedUserId !== user.id
  ) {
    await notifyMentionedUser({
      actor: user,
      mentionedUserId: updates.mentionedUserId,
      noteId: updated.id,
      noteTitle: updated.title,
      noteContent: updated.content,
      projectId: targets.projectId,
      taskId: targets.taskId,
      projectName: targets.projectName,
      taskCode: targets.taskCode,
      timestamp: updatedAt,
    });
  }

  return {
    ok: true,
    data: {
      id: updated.id,
      title: updated.title,
      content: updated.content,
      projectId: updated.projectId ?? undefined,
      taskId: updated.taskId ?? undefined,
      mentionedUserId: updated.mentionedUserId ?? undefined,
      authorId: updated.authorId,
      authorRole: updated.author.loginRole,
      pinned: updated.pinned,
      updatedAt: updated.updatedAt,
    },
  };
}

export async function deleteNoteService(
  user: AuthUser,
  noteId: string
): Promise<ActionResult> {
  const existing = await findWorkspaceNoteForAccess(noteId, user.workspaceId);
  if (!existing) {
    return { ok: false, error: 'Note not found.' };
  }
  if (!user.isAdmin && existing.authorId !== user.id) {
    return { ok: false, error: 'Forbidden: you can only delete your own notes.' };
  }

  await deleteWorkspaceNoteRecord(noteId);
  return { ok: true, data: undefined };
}
