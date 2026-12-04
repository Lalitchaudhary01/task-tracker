import { z } from 'zod';
import { DEFAULT_FINANCE_WORKSPACE_ID } from '../constants/navigation';
import { isoDateFieldSchema } from './payment-schedule.schema';

export const collectionBucketFilterSchema = z.enum([
  'ALL',
  'OVERDUE',
  'DUE_TODAY',
  'NEXT_7_DAYS',
  'PARTIALLY_PAID',
  'PENDING_VERIFICATION',
]);

export const listCollectionsQuerySchema = z.object({
  workspaceId: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .default(DEFAULT_FINANCE_WORKSPACE_ID),
  search: z.string().trim().max(120).optional().default(''),
  bucket: collectionBucketFilterSchema.optional().default('ALL'),
  paymentStatus: z
    .enum(['ALL', 'UPCOMING', 'DUE', 'PARTIALLY_PAID', 'OVERDUE'])
    .optional()
    .default('ALL'),
  clientId: z.string().trim().max(100).optional().default('ALL'),
  assignedEmployeeId: z.string().trim().max(100).optional().default('ALL'),
  dueFrom: isoDateFieldSchema.optional(),
  dueTo: isoDateFieldSchema.optional(),
  sortBy: z
    .enum(['DUE_DATE_ASC', 'OVERDUE_DAYS_DESC', 'OUTSTANDING_DESC', 'CLIENT_ASC'])
    .optional()
    .default('OVERDUE_DAYS_DESC'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(15),
});

export const assignCollectionEmployeeSchema = z
  .object({
    workspaceId: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .default(DEFAULT_FINANCE_WORKSPACE_ID),
    installmentId: z.string().trim().min(1).max(100),
    employeeId: z.string().trim().max(100).nullable(),
    notes: z.string().trim().max(500).optional().default(''),
  })
  .strict();

export const toggleInstallmentDisputeSchema = z
  .object({
    workspaceId: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .default(DEFAULT_FINANCE_WORKSPACE_ID),
    installmentId: z.string().trim().min(1).max(100),
    activeDispute: z.boolean(),
    disputeNotes: z.string().trim().max(600).optional().default(''),
  })
  .strict();

export const listCollectionActivityQuerySchema = z.object({
  workspaceId: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .default(DEFAULT_FINANCE_WORKSPACE_ID),
  search: z.string().trim().max(120).optional().default(''),
  clientId: z.string().trim().max(100).optional().default('ALL'),
  installmentId: z.string().trim().max(100).optional().default('ALL'),
  activityType: z.string().trim().max(60).optional().default('ALL'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const addCollectionFollowUpNoteSchema = z
  .object({
    workspaceId: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .default(DEFAULT_FINANCE_WORKSPACE_ID),
    clientId: z.string().trim().min(1).max(100),
    paymentScheduleId: z.string().trim().max(100).nullable().optional(),
    paymentInstallmentId: z.string().trim().max(100).nullable().optional(),
    activityType: z
      .enum(['MANUAL_FOLLOWUP', 'CLIENT_RESPONSE'])
      .default('MANUAL_FOLLOWUP'),
    notes: z
      .string()
      .trim()
      .min(3, 'Follow-up note must be at least 3 characters.')
      .max(1500),
  })
  .strict();

export type ListCollectionsQueryInput = z.infer<typeof listCollectionsQuerySchema>;
export type AssignCollectionEmployeeInput = z.infer<
  typeof assignCollectionEmployeeSchema
>;
export type ToggleInstallmentDisputeInput = z.infer<
  typeof toggleInstallmentDisputeSchema
>;
export type ListCollectionActivityQueryInput = z.infer<
  typeof listCollectionActivityQuerySchema
>;
export type AddCollectionFollowUpNoteInput = z.infer<
  typeof addCollectionFollowUpNoteSchema
>;
