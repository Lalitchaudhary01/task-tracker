import { recordAuditLog } from '@/lib/audit';
import { nowIsoLocal } from '@/lib/domain-helpers';
import { measurePerf } from '@/lib/perf';
import { runAfterResponseSafely } from '@/lib/server-after';
import { NotificationDispatcherService } from '@/features/notifications/services';
import type { AuthUser } from '@/lib/rbac';
import { serializeTask } from '@/lib/serializers';
import type { ActionResult, Task, TaskStatus } from '@/types';
import { updateTaskWithOptionalAttachments } from '../repositories/task.repository';
import { authorizeTaskAccess } from './task-validation.service';

export async function updateTaskStatusService(
  user: AuthUser,
  input: { taskId: string; status: TaskStatus }
): Promise<ActionResult<Task>> {
  return measurePerf(
    'tasks:updateStatus',
    async () => {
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
        taskId: input.taskId,
        data: {
          status: input.status,
          completedAt: input.status === 'Completed' ? new Date() : null,
          history: {
            create: {
              actorId: user.id,
              action: `Status moved to ${input.status}`,
              timestamp,
            },
          },
        },
      });

      const isCompleted = input.status === 'Completed';
      const isReopened = access.task.status === 'Completed' && !isCompleted;
      const statusEvent = isCompleted
        ? 'TASK_COMPLETED'
        : isReopened
          ? 'TASK_REOPENED'
          : 'TASK_STATUS_CHANGED';

      await runAfterResponseSafely('tasks:updateStatus:postWrite', async () => {
        await Promise.all([
          NotificationDispatcherService.dispatch({
            workspaceId: user.workspaceId,
            recipientIds: [access.task.assignedById, access.task.assigneeId].filter(
              (id): id is string => Boolean(id)
            ),
            actorId: user.id,
            category: 'TASKS',
            eventType: statusEvent,
            severity: isCompleted ? 'SUCCESS' : isReopened ? 'WARNING' : 'INFO',
            title: isCompleted
              ? `Task completed: ${updated.code}`
              : isReopened
                ? `Task reopened: ${updated.code}`
                : `Task status updated: ${updated.code}`,
            message: `${user.name} moved "${updated.title}" from ${access.task.status} to ${input.status}.`,
            timestamp,
            link: '/dashboard/tasks',
            targetId: updated.id,
            targetType: 'task',
            metadata: { from: access.task.status, to: input.status },
          }),
          recordAuditLog({
            actor: user,
            action: 'TASK_STATUS_CHANGED',
            targetType: 'TASK',
            targetId: updated.id,
            targetLabel: `${updated.code} · ${updated.title}`,
            metadata: {
              workspaceId: user.workspaceId,
              from: access.task.status,
              to: input.status,
            },
          }),
        ]);
      });

      return { ok: true, data: serializeTask(updated) };
    },
    'action'
  );
}
