import { z } from 'zod';

export const notificationCategorySchema = z.enum([
  'GENERAL',
  'TASKS',
  'PROJECTS',
  'HR',
  'DRIVE',
  'ANALYTICS',
  'FINANCE',
  'SECURITY',
  'SYSTEM',
]);

export const notificationSeveritySchema = z.enum([
  'INFO',
  'SUCCESS',
  'WARNING',
  'URGENT',
]);

export const notificationChannelSchema = z.enum([
  'IN_APP',
  'EMAIL',
  'WHATSAPP',
]);

export const notificationPreferenceScopeSchema = z.enum([
  'GLOBAL',
  'CATEGORY',
  'EVENT',
]);

export const notificationIdSchema = z
  .string()
  .trim()
  .min(1, 'Notification ID is required.')
  .max(80, 'Notification ID is too long.');

const eventTypePattern = /^[A-Z0-9_.:-]{2,80}$/;

export const dispatchNotificationActionSchema = z.object({
  recipientIds: z
    .array(z.string().trim().min(1).max(80))
    .min(1, 'At least one recipient is required.')
    .max(500, 'Cannot target more than 500 recipients in a single request.'),
  category: notificationCategorySchema.default('SYSTEM'),
  eventType: z
    .string()
    .trim()
    .regex(eventTypePattern, 'Event type must be 2-80 uppercase characters.')
    .default('SYSTEM_ANNOUNCEMENT'),
  severity: notificationSeveritySchema.default('INFO'),
  title: z.string().trim().min(1, 'Title is required.').max(200),
  message: z.string().trim().min(1, 'Message is required.').max(2000),
  templateKey: z.string().trim().max(80).optional(),
  templateVariables: z
    .record(
      z.string().trim().min(1).max(64),
      z.union([z.string().max(400), z.number(), z.boolean(), z.null()])
    )
    .optional(),
  link: z.string().trim().max(300).optional(),
  targetId: z.string().trim().max(80).optional().nullable(),
  targetType: z.string().trim().max(80).optional().nullable(),
  deduplicate: z
    .enum(['NONE', 'UNREAD', 'UNREAD_OR_SAME_DAY'])
    .default('NONE'),
  channels: z.array(notificationChannelSchema).min(1).max(3).optional(),
  idempotencyKey: z.string().trim().min(1).max(120).optional(),
});

export const listNotificationsQuerySchema = z.object({
  page: z.number().int().min(1).max(1000).default(1),
  pageSize: z.number().int().min(1).max(100).default(20),
  unreadOnly: z.boolean().default(false),
  category: notificationCategorySchema.optional(),
  search: z.string().trim().max(120).optional(),
  includeArchived: z.boolean().default(false),
});

export const notificationFeedStatusSchema = z.enum([
  'ALL',
  'UNREAD',
  'READ',
  'ARCHIVED',
]);

export const notificationSortOrderSchema = z.enum(['newest', 'oldest']);

export const notificationFeedQuerySchema = z.object({
  cursor: z.string().trim().min(1).max(240).optional(),
  limit: z.number().int().min(1).max(100).default(20),
  status: notificationFeedStatusSchema.default('ALL'),
  category: notificationCategorySchema.optional(),
  severity: notificationSeveritySchema.optional(),
  search: z.string().trim().max(120).optional(),
  sort: notificationSortOrderSchema.default('newest'),
});

export const notificationDeltaSyncQuerySchema = z.object({
  sinceCursor: z.string().trim().min(1).max(240).optional(),
  trackedIds: z.array(notificationIdSchema).max(100).optional(),
  limit: z.number().int().min(1).max(50).default(20),
});

export const upsertUserNotificationPreferenceSchema = z
  .object({
    preferenceScope: notificationPreferenceScopeSchema,
    category: notificationCategorySchema.default('GENERAL'),
    eventType: z.string().trim().min(1).max(80).default('*'),
    enabled: z.boolean().default(true),
    inAppEnabled: z.boolean().default(true),
    emailEnabled: z.boolean().default(true),
    whatsAppEnabled: z.boolean().default(false),
  })
  .superRefine((val, ctx) => {
    if (val.preferenceScope === 'GLOBAL') {
      if (val.category !== 'GENERAL' || val.eventType !== '*') {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'GLOBAL preference scope must use GENERAL category and "*" eventType.',
        });
      }
      return;
    }
    if (val.preferenceScope === 'CATEGORY') {
      if (val.eventType !== '*') {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'CATEGORY preference scope must use "*" as eventType.',
        });
      }
      return;
    }
    if (!eventTypePattern.test(val.eventType)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'EVENT preference scope requires a valid uppercase eventType.',
      });
    }
  });

export const notificationTemplateUpsertSchema = z.object({
  key: z
    .string()
    .trim()
    .regex(
      /^[a-zA-Z0-9_.:-]{2,80}$/,
      'Template key must be 2-80 alphanumeric or ._:- characters.'
    ),
  name: z.string().trim().min(1, 'Template name is required.').max(120),
  category: notificationCategorySchema,
  eventType: z
    .string()
    .trim()
    .regex(eventTypePattern, 'Event type must be 2-80 uppercase characters.'),
  channel: notificationChannelSchema.default('IN_APP'),
  subjectTemplate: z
    .string()
    .trim()
    .min(1, 'Subject template is required.')
    .max(240),
  messageTemplate: z
    .string()
    .trim()
    .min(1, 'Message template is required.')
    .max(2000),
  defaultLink: z.string().trim().max(300).default(''),
  isActive: z.boolean().default(true),
});

export const toggleNotificationTemplateSchema = z.object({
  templateId: notificationIdSchema,
  isActive: z.boolean(),
});
