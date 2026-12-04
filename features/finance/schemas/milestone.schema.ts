import { z } from 'zod';
import { DEFAULT_FINANCE_WORKSPACE_ID } from '../constants/navigation';
import {
  isoDateFieldSchema,
  moneyStringSchema,
  percentStringSchema,
} from './payment-schedule.schema';

export const milestoneStatusSchema = z.enum([
  'NOT_STARTED',
  'IN_PROGRESS',
  'PAYMENT_PENDING',
  'PAYMENT_CLEARED',
  'READY_FOR_RELEASE',
  'COMPLETED',
  'ON_HOLD',
  'CANCELLED',
]);

export const milestoneReleaseStateSchema = z.enum([
  'BLOCKED',
  'READY',
  'RELEASED',
  'OVERRIDDEN',
]);

export const milestoneClearanceRuleSchema = z.enum([
  'FULL_MAPPED_INSTALLMENTS',
  'MIN_PERCENTAGE',
  'MIN_AMOUNT',
  'NO_PAYMENT_REQUIRED',
]);

export const listMilestonesQuerySchema = z.object({
  workspaceId: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .default(DEFAULT_FINANCE_WORKSPACE_ID),
  search: z.string().trim().max(120).optional().default(''),
  projectId: z.string().trim().max(100).optional().default('ALL'),
  status: z
    .enum([
      'ALL',
      'NOT_STARTED',
      'IN_PROGRESS',
      'PAYMENT_PENDING',
      'PAYMENT_CLEARED',
      'READY_FOR_RELEASE',
      'COMPLETED',
      'ON_HOLD',
      'CANCELLED',
    ])
    .optional()
    .default('ALL'),
  releaseState: z
    .enum(['ALL', 'BLOCKED', 'READY', 'RELEASED', 'OVERRIDDEN'])
    .optional()
    .default('ALL'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(12),
});

export const milestoneIdQuerySchema = z.object({
  workspaceId: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .default(DEFAULT_FINANCE_WORKSPACE_ID),
  milestoneId: z.string().trim().min(1).max(100),
});

export const createMilestoneSchema = z
  .object({
    workspaceId: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .default(DEFAULT_FINANCE_WORKSPACE_ID),
    projectId: z
      .string()
      .trim()
      .min(1, 'Project selection is required.')
      .max(100),
    paymentScheduleId: z.string().trim().max(100).nullable().optional(),
    sequenceNumber: z.coerce.number().int().min(1).max(200),
    name: z
      .string()
      .trim()
      .min(2, 'Milestone name must be at least 2 characters.')
      .max(140),
    description: z.string().trim().max(1000).optional().default(''),
    plannedStartDate: isoDateFieldSchema.nullable().optional(),
    plannedCompletionDate: isoDateFieldSchema.nullable().optional(),
    clearanceRule: milestoneClearanceRuleSchema.default(
      'FULL_MAPPED_INSTALLMENTS'
    ),
    expectedAmount: moneyStringSchema.optional().default('0.00'),
    expectedPercentage: percentStringSchema.nullable().optional(),
    requiredMinPercent: percentStringSchema.nullable().optional(),
    requiredMinAmount: moneyStringSchema.nullable().optional(),
    currency: z
      .enum(['INR', 'USD', 'EUR', 'GBP', 'AED'])
      .optional()
      .default('INR'),
    mappedInstallmentIds: z.array(z.string().trim().min(1)).max(50).default([]),
    completionNotes: z.string().trim().max(1000).optional().default(''),
    evidenceSummary: z.string().trim().max(500).optional().default(''),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (
      data.plannedStartDate &&
      data.plannedCompletionDate &&
      data.plannedStartDate > data.plannedCompletionDate
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['plannedCompletionDate'],
        message: 'Planned completion date must be on or after start date.',
      });
    }
    if (
      data.clearanceRule === 'MIN_PERCENTAGE' &&
      (!data.requiredMinPercent || Number(data.requiredMinPercent) <= 0)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['requiredMinPercent'],
        message:
          'Minimum percentage threshold is required for MIN_PERCENTAGE clearance.',
      });
    }
    if (
      data.clearanceRule === 'MIN_AMOUNT' &&
      (!data.requiredMinAmount || Number(data.requiredMinAmount) <= 0)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['requiredMinAmount'],
        message:
          'Minimum amount threshold is required for MIN_AMOUNT clearance.',
      });
    }
  });

export const updateMilestoneSchema = z
  .object({
    workspaceId: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .default(DEFAULT_FINANCE_WORKSPACE_ID),
    milestoneId: z.string().trim().min(1).max(100),
    paymentScheduleId: z.string().trim().max(100).nullable().optional(),
    name: z.string().trim().min(2).max(140),
    description: z.string().trim().max(1000).optional().default(''),
    plannedStartDate: isoDateFieldSchema.nullable().optional(),
    plannedCompletionDate: isoDateFieldSchema.nullable().optional(),
    clearanceRule: milestoneClearanceRuleSchema,
    expectedAmount: moneyStringSchema.optional().default('0.00'),
    requiredMinPercent: percentStringSchema.nullable().optional(),
    requiredMinAmount: moneyStringSchema.nullable().optional(),
    workCompleted: z.boolean().optional(),
    completionNotes: z.string().trim().max(1000).optional().default(''),
    evidenceSummary: z.string().trim().max(500).optional().default(''),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (
      data.plannedStartDate &&
      data.plannedCompletionDate &&
      data.plannedStartDate > data.plannedCompletionDate
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['plannedCompletionDate'],
        message: 'Planned completion date must be on or after start date.',
      });
    }
    if (
      data.clearanceRule === 'MIN_PERCENTAGE' &&
      (!data.requiredMinPercent || Number(data.requiredMinPercent) <= 0)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['requiredMinPercent'],
        message: 'Minimum percentage threshold is required.',
      });
    }
    if (
      data.clearanceRule === 'MIN_AMOUNT' &&
      (!data.requiredMinAmount || Number(data.requiredMinAmount) <= 0)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['requiredMinAmount'],
        message: 'Minimum amount threshold is required.',
      });
    }
  });

export const mapMilestoneInstallmentsSchema = z
  .object({
    workspaceId: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .default(DEFAULT_FINANCE_WORKSPACE_ID),
    milestoneId: z.string().trim().min(1).max(100),
    installmentIds: z.array(z.string().trim().min(1)).max(50),
  })
  .strict();

export const milestoneReleaseActionSchema = z
  .object({
    workspaceId: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .default(DEFAULT_FINANCE_WORKSPACE_ID),
    milestoneId: z.string().trim().min(1).max(100),
    action: z.enum([
      'RELEASE',
      'OVERRIDE',
      'HOLD',
      'REVOKE',
      'COMPLETE',
      'CANCEL',
    ]),
    reason: z.string().trim().max(600).optional().default(''),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (
      (data.action === 'OVERRIDE' ||
        data.action === 'HOLD' ||
        data.action === 'REVOKE' ||
        data.action === 'CANCEL') &&
      data.reason.trim().length < 5
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['reason'],
        message: `A reason of at least 5 characters is required for ${data.action}.`,
      });
    }
  });

export type ListMilestonesQueryInput = z.infer<
  typeof listMilestonesQuerySchema
>;
export type CreateMilestoneInput = z.infer<typeof createMilestoneSchema>;
export type UpdateMilestoneInput = z.infer<typeof updateMilestoneSchema>;
export type MapMilestoneInstallmentsInput = z.infer<
  typeof mapMilestoneInstallmentsSchema
>;
export type MilestoneReleaseActionInput = z.infer<
  typeof milestoneReleaseActionSchema
>;
