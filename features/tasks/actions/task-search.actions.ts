'use server';

import { getActionErrorMessage, requireAuth } from '@/lib/rbac';
import type { ActionResult } from '@/types';
import { taskSearchSchema } from '../schemas';
import { searchTasksService } from '../services/task-search.service';
import type { TaskSearchInput, TaskSearchResult } from '../types/task.types';

export async function searchTasksAction(
  input: TaskSearchInput = {}
): Promise<ActionResult<TaskSearchResult>> {
  try {
    const user = await requireAuth();

    const parsed = taskSearchSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid task search filters.',
      };
    }

    return await searchTasksService(user, parsed.data);
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to search tasks.'),
    };
  }
}
