import { recordAuditLog } from '@/lib/audit';
import { nowIsoLocal } from '@/lib/domain-helpers';
import { runAfterResponseSafely } from '@/lib/server-after';
import { NotificationDispatcherService } from '@/features/notifications/services';
import {
  canAccessProject,
  canEditTaskDetails,
  invalidateAuthCacheForUsers,
  isUserAssignable,
  type AuthUser,
} from '@/lib/rbac';
import { serializeTask } from '@/lib/serializers';
import type { ActionResult, Task } from '@/types';
import {
  findAssignableUserInWorkspace,
  findProjectForTaskAccess,
  updateTaskWithOptionalAttachments,
} from '../repositories/task.repository';
import type { ReassignTaskInput } from '../types/task.types';
import { buildTaskProjectScopeTarget } from '../utils/task.utils';
import { authorizeTaskAccess } from './task-validation.service';

export async function reassignTaskService(
  user: AuthUser,
  input: ReassignTaskInput
): Promise<ActionResult<Task>> {
  const [access, nextAssignee, targetProj] = await Promise.all([
    authorizeTaskAccess(user, input.taskId),
    findAssignableUserInWorkspace(input.assigneeId, user.workspaceId),
    input.projectId
      ? findProjectForTaskAccess(input.projectId, user.workspaceId)
      : Promise.resolve(null),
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

  const effectiveProject =
    input.projectId && input.projectId !== access.task.projectId
      ? targetProj
      : access.task.project;

  if (!effectiveProject) {
    return { ok: false, error: 'Selected project not found.' };
  }

  if (
    input.projectId &&
    input.projectId !== access.task.projectId &&
    !canAccessProject(user, buildTaskProjectScopeTarget(effectiveProject))
  ) {
    return {
      ok: false,
      error: 'Forbidden: target project outside your scope.',
    };
  }

  const memberSet = new Set<string>([
    effectiveProject.ownerId,
    ...effectiveProject.members.map((m) => m.userId),
  ]);
  if (!memberSet.has(input.assigneeId)) {
    return {
      ok: false,
      error: 'Assignee must be an assigned member of the selected project.',
    };
  }

  if (!isUserAssignable(nextAssignee)) {
    return {
      ok: false,
      error: 'Inactive or deleted employees cannot be assigned tasks.',
    };
  }

  const timestamp = nowIsoLocal();
  const updated = await updateTaskWithOptionalAttachments({
    taskId: access.task.id,
    data: {
      assigneeId: input.assigneeId,
      ...(input.projectId && { projectId: effectiveProject.id }),
      history: {
        create: {
          actorId: user.id,
          action: `Reassigned task to ${nextAssignee?.name ?? 'member'}`,
          timestamp,
        },
      },
    },
  });

  invalidateAuthCacheForUsers([access.task.assigneeId, input.assigneeId]);

  await runAfterResponseSafely('tasks:reassign:postWrite', async () => {
    await Promise.all([
      input.assigneeId !== user.id &&
      input.assigneeId !== access.task.assigneeId
        ? NotificationDispatcherService.dispatch({
            workspaceId: user.workspaceId,
            recipientIds: [input.assigneeId],
            actorId: user.id,
            category: 'TASKS',
            eventType: 'TASK_REASSIGNED',
            severity: 'INFO',
            title: `Task reassigned: ${updated.code}`,
            message: `${user.name} assigned "${updated.title}" to you.`,
            timestamp,
            link: '/dashboard/tasks',
            targetId: updated.id,
            targetType: 'task',
            skipRecipientUserValidation: true,
          })
        : Promise.resolve(),
      recordAuditLog({
        actor: user,
        action: 'TASK_REASSIGNED',
        targetType: 'TASK',
        targetId: updated.id,
        targetLabel: `${updated.code} · ${updated.title}`,
        metadata: {
          workspaceId: user.workspaceId,
          fromAssigneeId: access.task.assigneeId,
          toAssigneeId: input.assigneeId,
          projectId: effectiveProject.id,
        },
      }),
    ]);
  });

  return { ok: true, data: serializeTask(updated) };
}
