'use server';

import { getActionErrorMessage, requirePermission } from '@/lib/rbac';
import type { ActionResult, Task } from '@/types';
import { reassignTaskSchema } from '../schemas';
import { reassignTaskService } from '../services/task-assignment.service';
import type { ReassignTaskInput } from '../types/task.types';

export async function reassignTaskAction(
  input: ReassignTaskInput
): Promise<ActionResult<Task>> {
  try {
    const user = await requirePermission('tasks.assign');

    const parsed = reassignTaskSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid reassignment payload.',
      };
    }

    return await reassignTaskService(user, parsed.data);
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to reassign task.'),
    };
  }
}
