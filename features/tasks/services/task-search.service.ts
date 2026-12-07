import { measurePerf } from '@/lib/perf';
import type { AuthUser } from '@/lib/rbac';
import type { ActionResult } from '@/types';
import type { TaskSearchInput, TaskSearchResult } from '../types/task.types';
import { listTasksService } from './task.service';

export async function searchTasksService(
  user: AuthUser,
  filters: TaskSearchInput
): Promise<ActionResult<TaskSearchResult>> {
  return measurePerf(
    'tasks:search',
    async () => {
      const result = await listTasksService(user, filters);
      return { ok: true, data: result };
    },
    'action'
  );
}
