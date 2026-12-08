import { recordAuditLog } from '@/lib/audit';
import { nowIsoLocal } from '@/lib/domain-helpers';
import { runAfterResponseSafely } from '@/lib/server-after';
import { NotificationDispatcherService } from '@/features/notifications/services';
import { canEditTaskDetails, type AuthUser } from '@/lib/rbac';
import { serializeTask } from '@/lib/serializers';
import type { ActionResult, Task } from '@/types';
import { parseAttachmentPayloadBytes } from '../lib/attachment-server';
import {
  findTaskAttachmentMetadataById,
  removeTaskAttachmentAndFetchTask,
  updateTaskWithOptionalAttachments,
} from '../repositories/task.repository';
import { authorizeTaskAccess } from './task-validation.service';

export async function addTaskAttachmentService(
  user: AuthUser,
  input: {
    taskId: string;
    name: string;
    size: string;
    type: string;
    mimeType?: string;
    dataBase64?: string;
  }
): Promise<ActionResult<Task>> {
  const parsedBytes = parseAttachmentPayloadBytes({
    name: input.name,
    size: input.size,
    mimeType: input.mimeType,
    dataBase64: input.dataBase64,
  });
  if (!parsedBytes.ok) {
    return { ok: false, error: parsedBytes.error };
  }

  const access = await authorizeTaskAccess(user, input.taskId);
  if (!access.ok) {
    return { ok: false, error: access.error };
  }

  if (
    user.roleName === 'EMPLOYEE' &&
    access.task.assigneeId !== user.id
  ) {
    return {
      ok: false,
      error:
        'Forbidden: employees can only update status on their own assigned tasks.',
    };
  }

  const timestamp = nowIsoLocal();
  const updated = await updateTaskWithOptionalAttachments({
    taskId: access.task.id,
    data: {
      attachments: {
        create: {
          name: parsedBytes.cleanName,
          size: parsedBytes.resolvedSize,
          type: input.type,
          mimeType: parsedBytes.resolvedMime,
          hasFile: parsedBytes.hasFile,
          fileData: parsedBytes.fileData,
          uploadedAt: timestamp.slice(0, 10),
          uploadedById: user.id,
        },
      },
      history: {
        create: {
          actorId: user.id,
          action: `Attached file: ${parsedBytes.cleanName}`,
          timestamp,
        },
      },
    },
  });

  await runAfterResponseSafely('tasks:attachmentAdd:postWrite', async () => {
    await Promise.all([
      NotificationDispatcherService.dispatch({
        workspaceId: user.workspaceId,
        recipientIds: [access.task.assigneeId, access.task.assignedById].filter(
          (id): id is string => Boolean(id)
        ),
        actorId: user.id,
        category: 'TASKS',
        eventType: 'TASK_ATTACHMENT_ADDED',
        severity: 'INFO',
        title: `Attachment added to ${updated.code}`,
        message: `${user.name} attached "${parsedBytes.cleanName}" to "${updated.title}".`,
        timestamp,
        link: '/dashboard/tasks',
        targetId: updated.id,
        targetType: 'task',
      }),
      recordAuditLog({
        actor: user,
        action: 'TASK_ATTACHMENT_ADDED',
        targetType: 'TASK',
        targetId: updated.id,
        targetLabel: `${updated.code} · ${parsedBytes.cleanName}`,
        metadata: { workspaceId: user.workspaceId },
      }),
    ]);
  });

  return { ok: true, data: serializeTask(updated) };
}

export async function deleteTaskAttachmentService(
  user: AuthUser,
  input: { taskId: string; attachmentId: string }
): Promise<ActionResult<Task>> {
  const [access, attachmentMeta] = await Promise.all([
    authorizeTaskAccess(user, input.taskId),
    findTaskAttachmentMetadataById(input.taskId, input.attachmentId),
  ]);

  if (!access.ok) {
    return { ok: false, error: access.error };
  }
  if (!canEditTaskDetails(user, access.taskTarget, access.projectTarget)) {
    return {
      ok: false,
      error:
        'Forbidden: tasks assigned by Admin or managers cannot be edited.',
    };
  }
  if (!attachmentMeta) {
    return { ok: false, error: 'Task attachment not found.' };
  }

  const timestamp = nowIsoLocal();
  const updated = await removeTaskAttachmentAndFetchTask({
    taskId: access.task.id,
    attachmentId: attachmentMeta.id,
    actorId: user.id,
    removedFileName: attachmentMeta.name,
    timestamp,
  });

  await runAfterResponseSafely('tasks:attachmentRemove:postWrite', () =>
    recordAuditLog({
      actor: user,
      action: 'TASK_ATTACHMENT_REMOVED',
      targetType: 'TASK',
      targetId: updated.id,
      targetLabel: `${updated.code} · ${attachmentMeta.name}`,
      metadata: {
        workspaceId: user.workspaceId,
        attachmentId: attachmentMeta.id,
      },
    })
  );

  return { ok: true, data: serializeTask(updated) };
}
