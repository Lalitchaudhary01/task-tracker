import { z } from 'zod';
import { DEFAULT_FINANCE_WORKSPACE_ID } from '../constants/navigation';

export const collectionChannelSchema = z.enum(['EMAIL', 'WHATSAPP']);

export const reminderRuleTriggerSchema = z.enum([
  'BEFORE_DUE',
  'ON_DUE',
  'AFTER_DUE',
  'RECURRING_OVERDUE',
]);

export const reminderRuleSchema = z
  .object({
    workspaceId: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .default(DEFAULT_FINANCE_WORKSPACE_ID),
    ruleId: z.string().trim().max(100).optional(),
    name: z
      .string()
      .trim()
      .min(2, 'Rule name must be at least 2 characters.')
      .max(120),
    triggerType: reminderRuleTriggerSchema,
    dayOffset: z.coerce.number().int().min(0).max(365),
    repeatIntervalDays: z.coerce.number().int().min(1).max(90).nullable().optional(),
    maxOccurrences: z.coerce.number().int().min(1).max(20).default(1),
    channels: z
      .array(collectionChannelSchema)
      .min(1, 'Select at least one reminder channel.')
      .max(2),
    isEnabled: z.boolean().default(true),
    whatsappTemplateName: z.string().trim().max(120).optional().default(''),
    whatsappTemplateLanguage: z.string().trim().min(2).max(20).default('en'),
    whatsappTemplateApproved: z.boolean().default(false),
    emailSubjectTemplate: z
      .string()
      .trim()
      .min(3)
      .max(200)
      .default('Payment Reminder: {{installmentReference}} due {{dueDate}}'),
    priorityOrder: z.coerce.number().int().min(1).max(100).default(1),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.triggerType === 'ON_DUE' && data.dayOffset !== 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['dayOffset'],
        message: 'Day offset must be 0 when trigger type is ON_DUE.',
      });
    }
    if (
      (data.triggerType === 'BEFORE_DUE' || data.triggerType === 'AFTER_DUE') &&
      data.dayOffset < 1
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['dayOffset'],
        message: 'Day offset must be at least 1 day for before/after due rules.',
      });
    }
    if (
      data.triggerType === 'RECURRING_OVERDUE' &&
      (!data.repeatIntervalDays || data.repeatIntervalDays < 1)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['repeatIntervalDays'],
        message: 'Repeat interval (days) is required for recurring overdue rules.',
      });
    }
  });

export const toggleReminderRuleSchema = z
  .object({
    workspaceId: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .default(DEFAULT_FINANCE_WORKSPACE_ID),
    ruleId: z.string().trim().min(1).max(100),
    isEnabled: z.boolean(),
  })
  .strict();

export const listRemindersQuerySchema = z.object({
  workspaceId: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .default(DEFAULT_FINANCE_WORKSPACE_ID),
  search: z.string().trim().max(120).optional().default(''),
  status: z
    .enum([
      'ALL',
      'SCHEDULED',
      'PROCESSING',
      'SENT',
      'ACCEPTED',
      'DELIVERED',
      'READ',
      'FAILED',
      'CANCELLED',
      'SKIPPED',
    ])
    .optional()
    .default('ALL'),
  channel: z.enum(['ALL', 'EMAIL', 'WHATSAPP']).optional().default('ALL'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(15),
});

export const sendManualReminderSchema = z
  .object({
    workspaceId: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .default(DEFAULT_FINANCE_WORKSPACE_ID),
    installmentId: z.string().trim().min(1).max(100),
    channels: z
      .array(collectionChannelSchema)
      .min(1, 'Select at least one dispatch channel.')
      .max(2),
    attachPaymentLink: z.boolean().default(true),
    customNote: z.string().trim().max(500).optional().default(''),
    whatsappTemplateName: z.string().trim().max(120).optional(),
  })
  .strict();

export const reminderJobActionSchema = z
  .object({
    workspaceId: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .default(DEFAULT_FINANCE_WORKSPACE_ID),
    jobId: z.string().trim().min(1).max(100),
    action: z.enum(['RETRY', 'CANCEL']),
    reason: z.string().trim().max(400).optional().default(''),
  })
  .strict();

export const runReminderBatchSchema = z
  .object({
    workspaceId: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .default(DEFAULT_FINANCE_WORKSPACE_ID),
    dryRun: z.boolean().optional().default(false),
  })
  .strict();

export type ReminderRuleInput = z.infer<typeof reminderRuleSchema>;
export type ToggleReminderRuleInput = z.infer<typeof toggleReminderRuleSchema>;
export type ListRemindersQueryInput = z.infer<typeof listRemindersQuerySchema>;
export type SendManualReminderInput = z.infer<typeof sendManualReminderSchema>;
export type ReminderJobActionInput = z.infer<typeof reminderJobActionSchema>;
export type RunReminderBatchInput = z.infer<typeof runReminderBatchSchema>;
