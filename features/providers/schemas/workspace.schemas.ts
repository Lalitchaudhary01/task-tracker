import { z } from 'zod';

export const notificationIdSchema = z
  .string()
  .trim()
  .min(1, 'Notification ID is required.')
  .max(80);

export const updateWorkspaceSettingsSchema = z.object({
  workspaceName: z.string().trim().min(1).max(120).optional(),
  workspaceSlug: z.string().trim().min(1).max(80).optional(),
  workspacePlan: z.string().trim().min(1).max(60).optional(),
  timezone: z.string().trim().min(1).max(100).optional(),
  dateFormat: z.string().trim().min(1).max(40).optional(),
  workingDays: z.string().trim().min(1).max(80).optional(),
  defaultTaskView: z.enum(['list', 'kanban']).optional(),
  density: z.enum(['comfortable', 'compact']).optional(),
  emailNotifications: z.boolean().optional(),
  deadlineReminders: z.boolean().optional(),
  commentMentions: z.boolean().optional(),
});

export const updateMyProfileSchema = z.object({
  name: z.string().trim().min(1, 'Name cannot be empty.').max(120).optional(),
  roleTitle: z.string().trim().min(1, 'Job title cannot be empty.').max(120).optional(),
  availability: z
    .enum(['Available', 'In Focus', 'Focus Mode', 'In Meeting', 'On Leave'])
    .optional(),
  location: z.string().trim().max(120).optional(),
  bio: z.string().trim().max(500).optional(),
  currentPassword: z.string().max(500).optional(),
  newPassword: z
    .string()
    .max(500)
    .refine((v) => v.length === 0 || v.length >= 6, {
      message: 'New password must be at least 6 characters.',
    })
    .optional(),
});

export const auditLogFilterSchema = z.object({
  search: z.string().trim().max(160).optional(),
  targetType: z.string().trim().max(60).optional(),
});
