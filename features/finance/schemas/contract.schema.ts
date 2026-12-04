import { z } from 'zod';
import { DEFAULT_FINANCE_WORKSPACE_ID } from '../constants/navigation';
import { isoDateFieldSchema, moneyStringSchema } from './payment-schedule.schema';

export const contractTypeSchema = z.enum([
  'SERVICE_AGREEMENT',
  'RETAINER',
  'FIXED_MILESTONE',
  'MSA',
  'SOW',
  'NDA',
  'CUSTOM',
]);

export const contractStatusFilterSchema = z.enum([
  'ALL',
  'DRAFT',
  'PENDING_REVIEW',
  'APPROVED',
  'ACTIVE',
  'EXPIRED',
  'TERMINATED',
  'ARCHIVED',
]);

export const listContractsQuerySchema = z.object({
  workspaceId: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .default(DEFAULT_FINANCE_WORKSPACE_ID),
  search: z.string().trim().max(120).optional().default(''),
  status: contractStatusFilterSchema.optional().default('ALL'),
  clientId: z.string().trim().max(100).optional().default('ALL'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(12),
});

export const contractIdQuerySchema = z.object({
  workspaceId: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .default(DEFAULT_FINANCE_WORKSPACE_ID),
  contractId: z.string().trim().min(1).max(100),
});

export const createContractSchema = z
  .object({
    workspaceId: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .default(DEFAULT_FINANCE_WORKSPACE_ID),
    title: z
      .string()
      .trim()
      .min(3, 'Contract title must be at least 3 characters.')
      .max(160),
    contractType: contractTypeSchema.default('SERVICE_AGREEMENT'),
    clientId: z.string().trim().min(1, 'Client selection is required.').max(100),
    projectId: z.string().trim().max(100).nullable().optional(),
    paymentScheduleId: z.string().trim().max(100).nullable().optional(),
    templateId: z.string().trim().max(100).nullable().optional(),
    contractValue: moneyStringSchema,
    currency: z.enum(['INR', 'USD', 'EUR', 'GBP', 'AED']).default('INR'),
    effectiveDate: isoDateFieldSchema.nullable().optional(),
    expiryDate: isoDateFieldSchema.nullable().optional(),
    description: z.string().trim().max(1000).optional().default(''),
    termsText: z.string().trim().max(25000).optional().default(''),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (
      data.effectiveDate &&
      data.expiryDate &&
      data.effectiveDate > data.expiryDate
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['expiryDate'],
        message: 'Expiry date must be on or after effective date.',
      });
    }
  });

export const updateContractSchema = z
  .object({
    workspaceId: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .default(DEFAULT_FINANCE_WORKSPACE_ID),
    contractId: z.string().trim().min(1).max(100),
    title: z.string().trim().min(3).max(160),
    contractType: contractTypeSchema,
    projectId: z.string().trim().max(100).nullable().optional(),
    paymentScheduleId: z.string().trim().max(100).nullable().optional(),
    contractValue: moneyStringSchema,
    currency: z.enum(['INR', 'USD', 'EUR', 'GBP', 'AED']).default('INR'),
    effectiveDate: isoDateFieldSchema.nullable().optional(),
    expiryDate: isoDateFieldSchema.nullable().optional(),
    description: z.string().trim().max(1000).optional().default(''),
    termsText: z.string().trim().max(25000).optional().default(''),
    changeSummary: z.string().trim().max(400).optional().default('Updated contract draft terms'),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (
      data.effectiveDate &&
      data.expiryDate &&
      data.effectiveDate > data.expiryDate
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['expiryDate'],
        message: 'Expiry date must be on or after effective date.',
      });
    }
  });

export const contractWorkflowActionSchema = z
  .object({
    workspaceId: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .default(DEFAULT_FINANCE_WORKSPACE_ID),
    contractId: z.string().trim().min(1).max(100),
    action: z.enum(['SUBMIT', 'APPROVE', 'REJECT', 'ACTIVATE', 'TERMINATE', 'ARCHIVE']),
    reason: z.string().trim().max(800).optional().default(''),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (
      (data.action === 'REJECT' || data.action === 'TERMINATE') &&
      data.reason.trim().length < 5
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['reason'],
        message: `A clear reason of at least 5 characters is required for ${data.action}.`,
      });
    }
  });

export const resolveContractMismatchSchema = z
  .object({
    workspaceId: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .default(DEFAULT_FINANCE_WORKSPACE_ID),
    contractId: z.string().trim().min(1).max(100),
    resolutionNotes: z
      .string()
      .trim()
      .min(5, 'Provide mismatch reconciliation notes (at least 5 characters).')
      .max(800),
  })
  .strict();

export type ListContractsQueryInput = z.infer<typeof listContractsQuerySchema>;
export type CreateContractInput = z.infer<typeof createContractSchema>;
export type UpdateContractInput = z.infer<typeof updateContractSchema>;
export type ContractWorkflowActionInput = z.infer<typeof contractWorkflowActionSchema>;
export type ResolveContractMismatchInput = z.infer<typeof resolveContractMismatchSchema>;
