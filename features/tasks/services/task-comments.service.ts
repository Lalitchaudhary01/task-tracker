import { recordAuditLog } from '@/lib/audit';
import { nowIsoLocal } from '@/lib/domain-helpers';
import { runAfterResponseSafely } from '@/lib/server-after';
import { NotificationDispatcherService } from '@/features/notifications/services';
import { canAccessTask, type AuthUser } from '@/lib/rbac';
import { serializeTask } from '@/lib/serializers';
import type { ActionResult, Task } from '@/types';
import {
  createCommentReplyAndFetchTask,
  findCommentAccessById,
  updateTaskWithOptionalAttachments,
} from '../repositories/task.repository';
import {
  buildTaskProjectScopeTarget,
  buildTaskScopeTarget,
} from '../utils/task.utils';
import { authorizeTaskAccess } from './task-validation.service';

export async function addTaskCommentService(
  user: AuthUser,
  input: {
    taskId: string;
    content: string;
    kind?: 'comment' | 'admin_note';
    targetUserId?: string;
  }
): Promise<ActionResult<Task>> {
  const access = await authorizeTaskAccess(
    user,
    input.taskId,
    'Forbidden: cannot comment on unauthorized task.'
  );
  if (!access.ok) {
    return { ok: false, error: access.error };
  }

  const targetId = input.targetUserId || access.task.assigneeId;
  const resolvedKind =
    input.kind === 'admin_note' && user.isAdmin ? 'admin_note' : 'comment';
  const timestamp = nowIsoLocal();

  const updated = await updateTaskWithOptionalAttachments({
    taskId: access.task.id,
    data: {
      comments: {
        create: {
          authorId: user.id,
          content: input.content,
          kind: resolvedKind,
          targetUserId: targetId,
          createdAt: timestamp,
        },
      },
      history: {
        create: {
          actorId: user.id,
          action:
            resolvedKind === 'admin_note'
              ? 'Added Admin change note'
              : 'Added task comment',
          timestamp,
        },
      },
    },
  });

  await runAfterResponseSafely('tasks:comment:postWrite', async () => {
    const recipientIds = Array.from(
      new Set(
        [targetId, access.task.assignedById].filter(
          (id): id is string => Boolean(id) && id !== user.id
        )
      )
    );
    await Promise.all([
      recipientIds.length > 0
        ? NotificationDispatcherService.dispatch({
            workspaceId: user.workspaceId,
            recipientIds,
            actorId: user.id,
            category: 'TASKS',
            eventType: 'TASK_COMMENT_ADDED',
            severity: 'INFO',
            title:
              resolvedKind === 'admin_note'
                ? `Admin note on ${access.task.code}`
                : `New comment on ${access.task.code}`,
            message: input.content.slice(0, 120),
            timestamp,
            link: '/dashboard/tasks',
            targetId: access.task.id,
            targetType: 'task',
            metadata: { kind: resolvedKind },
          })
        : Promise.resolve(),
      recordAuditLog({
        actor: user,
        action: 'TASK_COMMENT_ADDED',
        targetType: 'TASK',
        targetId: access.task.id,
        targetLabel: `${access.task.code} · ${access.task.title}`,
        metadata: {
          workspaceId: user.workspaceId,
          targetUserId: targetId,
          kind: resolvedKind,
        },
      }),
    ]);
  });

  return { ok: true, data: serializeTask(updated) };
}

export async function addTaskCommentReplyService(
  user: AuthUser,
  input: {
    taskId: string;
    commentId: string;
    content: string;
  }
): Promise<ActionResult<Task>> {
  const comment = await findCommentAccessById(
    input.commentId,
    input.taskId,
    user.workspaceId
  );
  if (!comment || comment.taskId !== input.taskId) {
    return { ok: false, error: 'Comment thread not found.' };
  }

  const allowed = canAccessTask(
    user,
    buildTaskScopeTarget(comment.task),
    buildTaskProjectScopeTarget(comment.task.project)
  );
  if (!allowed) {
    return {
      ok: false,
      error: 'Forbidden: cannot reply on unauthorized task.',
    };
  }

  const timestamp = nowIsoLocal();
  const refreshed = await createCommentReplyAndFetchTask({
    taskId: comment.task.id,
    commentId: comment.id,
    authorId: user.id,
    content: input.content,
    timestamp,
  });

  await runAfterResponseSafely('tasks:reply:postWrite', async () => {
    await Promise.all([
      comment.authorId !== user.id
        ? NotificationDispatcherService.dispatch({
            workspaceId: user.workspaceId,
            recipientIds: [comment.authorId],
            actorId: user.id,
            category: 'TASKS',
            eventType: 'TASK_COMMENT_REPLY',
            severity: 'INFO',
            title: `Reply on ${comment.task.code}`,
            message: `${user.name} replied: ${input.content.slice(0, 100)}`,
            timestamp,
            link: '/dashboard/tasks',
            targetId: comment.task.id,
            targetType: 'task',
          })
        : Promise.resolve(),
      recordAuditLog({
        actor: user,
        action: 'TASK_COMMENT_REPLIED',
        targetType: 'TASK',
        targetId: comment.task.id,
        targetLabel: `${comment.task.code} · ${comment.task.title}`,
        metadata: { workspaceId: user.workspaceId },
      }),
    ]);
  });

  return { ok: true, data: serializeTask(refreshed) };
}
