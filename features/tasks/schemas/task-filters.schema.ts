import { z } from 'zod';
import {
  entityIdSchema,
  taskPrioritySchema,
  taskStatusSchema,
} from './tasks.schemas';

export const taskSearchSchema = z.object({
  query: z.string().trim().max(120).optional(),
  status: z.union([taskStatusSchema, z.literal('all')]).optional(),
  priority: z.union([taskPrioritySchema, z.literal('all')]).optional(),
  projectId: z.string().trim().max(80).optional(),
  assigneeId: z.string().trim().max(80).optional(),
  taskSource: z.enum(['ADMIN_ASSIGNED', 'SELF_ASSIGNED', 'all']).optional(),
  page: z.number().int().min(1).max(500).default(1),
  pageSize: z.number().int().min(1).max(100).default(25),
  sortBy: z
    .enum(['createdAt', 'dueDate', 'priority', 'status', 'title'])
    .default('createdAt'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});

export const reassignTaskSchema = z.object({
  taskId: entityIdSchema,
  assigneeId: z.string().trim().min(1, 'Assignee is required.').max(80),
  projectId: entityIdSchema.optional(),
});

export const deleteTaskAttachmentSchema = z.object({
  taskId: entityIdSchema,
  attachmentId: entityIdSchema,
});
