import { z } from 'zod';
import { DEFAULT_FINANCE_WORKSPACE_ID } from '../constants/navigation';
import { collectionChannelSchema } from './reminder.schema';

const HHMM_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;

export const updateReminderSettingsSchema = z
  .object({
    workspaceId: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .default(DEFAULT_FINANCE_WORKSPACE_ID),
    isEnabled: z.boolean(),
    timezone: z.string().trim().min(2).max(80).default('Asia/Kolkata'),
    quietHoursEnabled: z.boolean(),
    quietHoursStart: z
      .string()
      .trim()
      .regex(HHMM_PATTERN, 'Quiet hours start must use HH:MM (24-hour).'),
    quietHoursEnd: z
      .string()
      .trim()
      .regex(HHMM_PATTERN, 'Quiet hours end must use HH:MM (24-hour).'),
    defaultChannels: z.array(collectionChannelSchema).min(1).max(2),
    maxAttemptsPerJob: z.coerce.number().int().min(1).max(10),
    retryIntervalMinutes: z.coerce.number().int().min(5).max(1440),
    attachPaymentLink: z.boolean(),
    defaultWhatsappTemplateName: z.string().trim().max(120).optional().default(''),
    defaultWhatsappTemplateLanguage: z
      .string()
      .trim()
      .min(2)
      .max(20)
      .default('en'),
    whatsappTemplateApprovalStatus: z
      .enum(['APPROVED', 'PENDING', 'REJECTED', 'UNVERIFIED'])
      .default('UNVERIFIED'),
    financeSupportEmail: z
      .string()
      .trim()
      .email('Enter a valid support email address.')
      .or(z.literal(''))
      .optional()
      .default(''),
    financeSupportPhone: z.string().trim().max(40).optional().default(''),
    schedulerBatchSize: z.coerce.number().int().min(1).max(200).default(25),
  })
  .strict();

export const updateClientCommunicationPrefSchema = z
  .object({
    workspaceId: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .default(DEFAULT_FINANCE_WORKSPACE_ID),
    clientId: z.string().trim().min(1).max(100),
    whatsappEnabled: z.boolean(),
    emailEnabled: z.boolean(),
    preferredChannel: z.enum(['EMAIL', 'WHATSAPP', 'BOTH']),
    contactValidationStatus: z.enum([
      'UNVERIFIED',
      'VALID',
      'INVALID_PHONE',
      'INVALID_EMAIL',
      'INVALID_BOTH',
    ]),
    optedOut: z.boolean(),
    optOutReason: z.string().trim().max(400).optional().default(''),
    communicationRestrictionReason: z
      .string()
      .trim()
      .max(400)
      .optional()
      .default(''),
  })
  .strict();

export type UpdateReminderSettingsInput = z.infer<
  typeof updateReminderSettingsSchema
>;
export type UpdateClientCommunicationPrefInput = z.infer<
  typeof updateClientCommunicationPrefSchema
>;
