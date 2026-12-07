'use server';

import type { ActionResult, Task, TaskStatus } from '@/types';
import type {
  CreateTaskInputAction,
  UpdateTaskInputAction,
} from '../types/task.types';
import {
  createTaskAction as _createTaskAction,
  deleteTaskAction as _deleteTaskAction,
  updateTaskAction as _updateTaskAction,
} from './task.actions';
import { addTaskAttachmentAction as _addTaskAttachmentAction } from './task-attachments.actions';
import {
  addTaskCommentAction as _addTaskCommentAction,
  addTaskCommentReplyAction as _addTaskCommentReplyAction,
} from './task-comments.actions';
import { updateTaskStatusAction as _updateTaskStatusAction } from './task-status.actions';

export type { CreateTaskInputAction } from '../types/task.types';

export async function createTaskAction(
  input: CreateTaskInputAction
): Promise<ActionResult<Task>> {
  return _createTaskAction(input);
}

export async function updateTaskAction(
  taskId: string,
  updates: UpdateTaskInputAction
): Promise<ActionResult<Task>> {
  return _updateTaskAction(taskId, updates);
}

export async function updateTaskStatusAction(
  taskId: string,
  status: TaskStatus
): Promise<ActionResult<Task>> {
  return _updateTaskStatusAction(taskId, status);
}

export async function deleteTaskAction(taskId: string): Promise<ActionResult> {
  return _deleteTaskAction(taskId);
}

export async function addTaskCommentAction(input: {
  taskId: string;
  content: string;
  kind?: 'comment' | 'admin_note';
  targetUserId?: string;
}): Promise<ActionResult<Task>> {
  return _addTaskCommentAction(input);
}

export async function addTaskCommentReplyAction(input: {
  taskId: string;
  commentId: string;
  content: string;
}): Promise<ActionResult<Task>> {
  return _addTaskCommentReplyAction(input);
}

export async function addTaskAttachmentAction(input: {
  taskId: string;
  name: string;
  size: string;
  type: string;
  mimeType?: string;
  dataBase64?: string;
}): Promise<ActionResult<Task>> {
  return _addTaskAttachmentAction(input);
}
