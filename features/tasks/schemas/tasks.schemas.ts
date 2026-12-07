import { z } from 'zod';

export const entityIdSchema = z
  .string()
  .trim()
  .min(1, 'Valid identifier is required.')
  .max(80);

export const taskPrioritySchema = z.enum(['Low', 'Medium', 'High', 'Urgent']);
export const taskStatusSchema = z.enum([
  'Todo',
  'In Progress',
  'In Review',
  'Blocked',
  'Completed',
]);

export const taskAttachmentSchema = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(1).max(260),
  size: z.string().max(64),
  type: z.string().max(120),
  mimeType: z.string().max(160).optional(),
  hasFile: z.boolean().optional(),
  dataBase64: z.string().max(15_000_000).optional(),
  uploadedAt: z.string().max(32).optional(),
  uploadedBy: z.string().max(80).optional(),
});

export const createTaskSchema = z.object({
  title: z.string().trim().min(1, 'Task title is required.').max(240),
  description: z.string().max(10000),
  projectId: entityIdSchema,
  assigneeId: z.string().trim().max(80),
  priority: taskPrioritySchema,
  status: taskStatusSchema,
  startDate: z.string().trim().max(32),
  dueDate: z.string().trim().max(32),
  plannedDate: z.string().trim().max(32).nullable().optional(),
  estimatedMinutes: z.number().int().min(1).max(1440).nullable().optional(),
  plannerNotes: z.string().max(4000).optional(),
  attachments: z.array(taskAttachmentSchema).max(50),
});

export const updateTaskSchema = createTaskSchema.partial();

export const carryForwardTasksSchema = z.object({
  taskIds: z.array(entityIdSchema).min(1, 'Select at least one task to carry forward.').max(100),
  targetDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Target date must be in YYYY-MM-DD format.'),
});

export const myDaySummaryQuerySchema = z.object({
  date: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  employeeId: entityIdSchema.optional(),
});

export const updateTaskStatusSchema = z.object({
  taskId: entityIdSchema,
  status: taskStatusSchema,
});

export const addTaskCommentSchema = z.object({
  taskId: entityIdSchema,
  content: z.string().trim().min(1, 'Comment content cannot be empty.').max(5000),
  kind: z.enum(['comment', 'admin_note']).optional(),
  targetUserId: z.string().trim().max(80).optional(),
});

export const addTaskCommentReplySchema = z.object({
  taskId: entityIdSchema,
  commentId: entityIdSchema,
  content: z.string().trim().min(1, 'Reply cannot be empty.').max(5000),
});

export const addTaskAttachmentSchema = z.object({
  taskId: entityIdSchema,
  name: z.string().trim().min(1).max(260),
  size: z.string().max(64),
  type: z.string().max(120),
  mimeType: z.string().max(160).optional(),
  dataBase64: z.string().max(15_000_000).optional(),
});

export const createNoteSchema = z.object({
  title: z.string().max(200),
  content: z.string().max(10000),
  projectId: z.string().trim().max(80).nullable().optional(),
  taskId: z.string().trim().max(80).nullable().optional(),
  mentionedUserId: z.string().trim().max(80).nullable().optional(),
  pinned: z.boolean().optional(),
});

export const updateNoteSchema = createNoteSchema.partial();
