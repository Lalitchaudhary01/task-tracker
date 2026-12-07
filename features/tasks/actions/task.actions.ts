'use server';

import {
  canCreateSelfAssignedTask,
  getActionErrorMessage,
  requireAuth,
} from '@/lib/rbac';
import type { ActionResult, Task } from '@/types';
import {
  createTaskSchema,
  entityIdSchema,
  taskSearchSchema,
  updateTaskSchema,
} from '../schemas';
import {
  createTaskService,
  deleteTaskService,
  getTaskByIdService,
  listTasksService,
  updateTaskService,
} from '../services/task.service';
import type {
  CreateTaskInputAction,
  TaskByIdResult,
  TaskSearchInput,
  TaskSearchResult,
  UpdateTaskInputAction,
} from '../types/task.types';

export type { CreateTaskInputAction } from '../types/task.types';

export async function createTaskAction(
  input: CreateTaskInputAction
): Promise<ActionResult<Task>> {
  try {
    const user = await requireAuth();
    if (!canCreateSelfAssignedTask(user)) {
      return {
        ok: false,
        error: 'Forbidden: you do not have permission to create tasks.',
      };
    }

    const parsed = createTaskSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Task title is required.',
      };
    }

    return await createTaskService(user, parsed.data);
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to create task.'),
    };
  }
}

export async function updateTaskAction(
  taskId: string,
  updates: UpdateTaskInputAction
): Promise<ActionResult<Task>> {
  try {
    const user = await requireAuth();

    const parsedId = entityIdSchema.safeParse(taskId);
    const parsedUpdates = updateTaskSchema.safeParse(updates);
    if (!parsedId.success || !parsedUpdates.success) {
      return {
        ok: false,
        error:
          parsedId.error?.issues[0]?.message ??
          parsedUpdates.error?.issues[0]?.message ??
          'Invalid task update payload.',
      };
    }

    return await updateTaskService(user, parsedId.data, parsedUpdates.data);
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to update task.'),
    };
  }
}

export async function deleteTaskAction(taskId: string): Promise<ActionResult> {
  try {
    const user = await requireAuth();

    const parsedId = entityIdSchema.safeParse(taskId);
    if (!parsedId.success) {
      return {
        ok: false,
        error: parsedId.error.issues[0]?.message ?? 'Invalid task ID.',
      };
    }

    return await deleteTaskService(user, parsedId.data);
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to delete task.'),
    };
  }
}

export async function getTaskByIdAction(
  taskId: string
): Promise<TaskByIdResult> {
  try {
    const user = await requireAuth();

    const parsedId = entityIdSchema.safeParse(taskId);
    if (!parsedId.success) {
      return {
        ok: false,
        status: 400,
        error: parsedId.error.issues[0]?.message ?? 'Invalid task ID.',
      };
    }

    return await getTaskByIdService(user, parsedId.data);
  } catch (err) {
    return {
      ok: false,
      status: 403,
      error: getActionErrorMessage(err, 'Task access denied.'),
    };
  }
}

export async function listTasksAction(
  input: TaskSearchInput = {}
): Promise<ActionResult<TaskSearchResult>> {
  try {
    const user = await requireAuth();

    const parsed = taskSearchSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid task list parameters.',
      };
    }

    const result = await listTasksService(user, parsed.data);
    return { ok: true, data: result };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to load tasks.'),
    };
  }
}
