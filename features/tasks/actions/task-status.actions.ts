'use server';

import { getActionErrorMessage, requirePermission } from '@/lib/rbac';
import type { ActionResult, Task, TaskStatus } from '@/types';
import { updateTaskStatusSchema } from '../schemas';
import { updateTaskStatusService } from '../services/task-status.service';

export async function updateTaskStatusAction(
  taskId: string,
  status: TaskStatus
): Promise<ActionResult<Task>> {
  try {
    const user = await requirePermission('tasks.update_status');

    const parsedStatus = updateTaskStatusSchema.safeParse({ taskId, status });
    if (!parsedStatus.success) {
      return {
        ok: false,
        error:
          parsedStatus.error.issues[0]?.message ?? 'Invalid task status update.',
      };
    }

    return await updateTaskStatusService(user, parsedStatus.data);
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to update task status.'),
    };
  }
}
