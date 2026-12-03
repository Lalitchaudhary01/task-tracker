'use server';

import { prisma } from '@/lib/prisma';
import {
  createNoteSchema,
  entityIdSchema,
  updateNoteSchema,
} from '../schemas/tasks.schemas';
import {
  canAccessProject,
  canAccessTask,
  getActionErrorMessage,
  requireAuth,
  type AuthUser,
} from '@/lib/rbac';
import { nowIsoLocal } from '@/lib/domain-helpers';
import type { ActionResult, WorkspaceNote } from '@/types';

async function resolveNoteTargets(
  user: AuthUser,
  input: {
    projectId?: string | null;
    taskId?: string | null;
    mentionedUserId?: string | null;
  }
): Promise<
  | {
      ok: true;
      projectId: string | null | undefined;
      taskId: string | null | undefined;
      mentionedUserId: string | null | undefined;
      projectName?: string;
      taskCode?: string;
    }
  | { ok: false; error: string }
> {
  let resolvedProjectId = input.projectId;
  const resolvedTaskId = input.taskId;
  const resolvedMentionedId = input.mentionedUserId;
  let projectName: string | undefined;
  let taskCode: string | undefined;

  if (resolvedTaskId) {
    const task = await prisma.task.findUnique({
      where: { id: resolvedTaskId },
      include: {
        project: {
          include: { members: { select: { userId: true } } },
        },
      },
    });
    if (!task) {
      return { ok: false, error: 'Selected task not found.' };
    }
    const allowed = canAccessTask(
      user,
      {
        id: task.id,
        projectId: task.projectId,
        assigneeId: task.assigneeId,
        assignedById: task.assignedById,
      },
      {
        id: task.project.id,
        ownerId: task.project.ownerId,
        departmentId: task.project.departmentId,
        memberIds: task.project.members.map((m) => m.userId),
      }
    );
    if (!allowed) {
      return { ok: false, error: 'Forbidden: you do not have access to the selected task.' };
    }
    resolvedProjectId = task.projectId;
    projectName = task.project.name;
    taskCode = task.code;
  } else if (resolvedProjectId) {
    const project = await prisma.project.findUnique({
      where: { id: resolvedProjectId },
      include: { members: { select: { userId: true } } },
    });
    if (!project) {
      return { ok: false, error: 'Selected project not found.' };
    }
    const allowed = canAccessProject(user, {
      id: project.id,
      ownerId: project.ownerId,
      departmentId: project.departmentId,
      memberIds: project.members.map((m) => m.userId),
    });
    if (!allowed) {
      return {
        ok: false,
        error: 'Forbidden: you do not have access to the selected project.',
      };
    }
    projectName = project.name;
  }

  if (resolvedMentionedId) {
    const mentioned = await prisma.user.findUnique({
      where: { id: resolvedMentionedId },
      select: { id: true, status: true },
    });
    if (!mentioned || mentioned.status !== 'ACTIVE') {
      return { ok: false, error: 'Mentioned user is not an active workspace member.' };
    }
  }

  return {
    ok: true,
    projectId: resolvedProjectId,
    taskId: resolvedTaskId,
    mentionedUserId: resolvedMentionedId,
    projectName,
    taskCode,
  };
}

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
  const body = preview ? `${params.noteTitle}: "${preview}"` : params.noteTitle;

  await prisma.notification.create({
    data: {
      userId: params.mentionedUserId,
      title: `${params.actor.name} added a note${params.taskCode ? ` on ${params.taskCode}` : ''}`,
      message: `${body}${scopeParts.length ? ` (${scopeParts.join(' · ')})` : ''}`,
      timestamp: params.timestamp,
      read: false,
      link: params.taskId
        ? '/dashboard/tasks'
        : params.projectId
          ? `/dashboard/projects/${params.projectId}`
          : '/dashboard/tasks',
      targetId: params.taskId ?? params.projectId ?? params.noteId,
      targetType: params.taskId ? 'task' : params.projectId ? 'project' : null,
    },
  });
}

export async function createNoteAction(input: {
  title: string;
  content: string;
  projectId?: string | null;
  taskId?: string | null;
  mentionedUserId?: string | null;
  pinned?: boolean;
}): Promise<ActionResult<WorkspaceNote>> {
  try {
    const user = await requireAuth();
    if (user.roleName === 'VIEWER') {
      return { ok: false, error: 'Forbidden: viewers have read-only access.' };
    }

    const parsed = createNoteSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid workspace note payload.',
      };
    }

    const targets = await resolveNoteTargets(user, {
      projectId: input.projectId || null,
      taskId: input.taskId || null,
      mentionedUserId: input.mentionedUserId || null,
    });
    if (!targets.ok) {
      return { ok: false, error: targets.error };
    }

    const updatedAt = nowIsoLocal();

    const created = await prisma.workspaceNote.create({
      data: {
        title: input.title.trim() || 'Untitled Note',
        content: input.content,
        projectId: targets.projectId ?? null,
        taskId: targets.taskId ?? null,
        mentionedUserId: targets.mentionedUserId ?? null,
        authorId: user.id,
        pinned: Boolean(input.pinned),
        updatedAt,
      },
      include: {
        author: { select: { loginRole: true } },
      },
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
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to create note.'),
    };
  }
}

export async function updateNoteAction(
  noteId: string,
  updates: Partial<{
    title: string;
    content: string;
    projectId: string | null;
    taskId: string | null;
    mentionedUserId: string | null;
    pinned: boolean;
  }>
): Promise<ActionResult<WorkspaceNote>> {
  try {
    const user = await requireAuth();
    if (user.roleName === 'VIEWER') {
      return { ok: false, error: 'Forbidden: viewers have read-only access.' };
    }

    const parsed = updateNoteSchema.safeParse(updates);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid workspace note payload.',
      };
    }

    const existing = await prisma.workspaceNote.findUnique({
      where: { id: noteId },
    });
    if (!existing) {
      return { ok: false, error: 'Note not found.' };
    }
    if (!user.isAdmin && existing.authorId !== user.id) {
      return { ok: false, error: 'Forbidden: you can only edit your own notes.' };
    }

    const targets = await resolveNoteTargets(user, {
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

    const updated = await prisma.workspaceNote.update({
      where: { id: noteId },
      data: {
        ...(updates.title !== undefined && { title: updates.title }),
        ...(updates.content !== undefined && { content: updates.content }),
        ...(shouldPersistProject && { projectId: targets.projectId ?? null }),
        ...(updates.taskId !== undefined && { taskId: targets.taskId ?? null }),
        ...(updates.mentionedUserId !== undefined && {
          mentionedUserId: targets.mentionedUserId ?? null,
        }),
        ...(updates.pinned !== undefined && { pinned: updates.pinned }),
        updatedAt,
      },
      include: {
        author: { select: { loginRole: true } },
      },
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
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to update note.'),
    };
  }
}

export async function deleteNoteAction(noteId: string): Promise<ActionResult> {
  try {
    const user = await requireAuth();

    const parsedId = entityIdSchema.safeParse(noteId);
    if (!parsedId.success) {
      return { ok: false, error: parsedId.error.issues[0]?.message ?? 'Invalid note ID.' };
    }

    const existing = await prisma.workspaceNote.findUnique({
      where: { id: noteId },
    });
    if (!existing) {
      return { ok: false, error: 'Note not found.' };
    }
    if (!user.isAdmin && existing.authorId !== user.id) {
      return { ok: false, error: 'Forbidden: you can only delete your own notes.' };
    }

    await prisma.workspaceNote.delete({ where: { id: noteId } });
    return { ok: true, data: undefined };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to delete note.'),
    };
  }
}
