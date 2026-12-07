'use server';

import { getActionErrorMessage, requireAuth } from '@/lib/rbac';
import type { ActionResult, Task } from '@/types';
import {
  carryForwardTasksSchema,
  myDaySummaryQuerySchema,
} from '../schemas';
import {
  carryForwardTasksService,
  getMyDaySummaryService,
  getTaskDashboardSummaryService,
} from '../services/task-dashboard.service';
import type {
  MyDaySummaryDTO,
  TaskDashboardSummary,
} from '../types/task.types';

export type { DailyPlanHistoryRow, MyDaySummaryDTO } from '../types/task.types';

export async function carryForwardTasksAction(input: {
  taskIds: string[];
  targetDate: string;
}): Promise<ActionResult<{ carriedTasks: Task[]; skippedCount: number }>> {
  try {
    const user = await requireAuth();
    if (user.roleName === 'VIEWER') {
      return { ok: false, error: 'Forbidden: viewers have read-only access.' };
    }

    const parsed = carryForwardTasksSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid carry-forward request.',
      };
    }

    return await carryForwardTasksService(user, parsed.data);
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to carry forward tasks.'),
    };
  }
}

export async function getMyDaySummaryAction(input?: {
  date?: string;
  employeeId?: string;
}): Promise<ActionResult<MyDaySummaryDTO>> {
  try {
    const actor = await requireAuth();
    const parsed = myDaySummaryQuerySchema.safeParse(input ?? {});
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid planner query.',
      };
    }

    return await getMyDaySummaryService(actor, parsed.data);
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(
        err,
        'Failed to load daily planner summary.'
      ),
    };
  }
}

export async function getTaskDashboardSummaryAction(): Promise<
  ActionResult<TaskDashboardSummary>
> {
  try {
    const user = await requireAuth();
    return await getTaskDashboardSummaryService(user);
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(
        err,
        'Failed to load task dashboard summary.'
      ),
    };
  }
}
