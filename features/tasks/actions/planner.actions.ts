'use server';

import type { ActionResult, Task } from '@/types';
import type { MyDaySummaryDTO } from '../types/task.types';
import {
  carryForwardTasksAction as _carryForwardTasksAction,
  getMyDaySummaryAction as _getMyDaySummaryAction,
} from './task-dashboard.actions';

export type { DailyPlanHistoryRow, MyDaySummaryDTO } from '../types/task.types';

export async function carryForwardTasksAction(input: {
  taskIds: string[];
  targetDate: string;
}): Promise<ActionResult<{ carriedTasks: Task[]; skippedCount: number }>> {
  return _carryForwardTasksAction(input);
}

export async function getMyDaySummaryAction(input?: {
  date?: string;
  employeeId?: string;
}): Promise<ActionResult<MyDaySummaryDTO>> {
  return _getMyDaySummaryAction(input);
}
