import { z } from 'zod';
import { DEFAULT_FINANCE_WORKSPACE_ID } from '../constants/navigation';

export const listTransactionsQuerySchema = z.object({
  workspaceId: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .default(DEFAULT_FINANCE_WORKSPACE_ID),
  search: z.string().trim().max(120).optional().default(''),
  entryType: z
    .enum(['ALL', 'MANUAL', 'RAZORPAY', 'REFUND'])
    .optional()
    .default('ALL'),
  status: z.string().trim().max(40).optional().default('ALL'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(15),
});

export const reconciliationQuerySchema = z.object({
  workspaceId: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .default(DEFAULT_FINANCE_WORKSPACE_ID),
  status: z
    .enum(['ALL', 'OPEN', 'INVESTIGATING', 'RESOLVED', 'DISMISSED'])
    .optional()
    .default('ALL'),
});

export const resolveReconciliationIssueSchema = z
  .object({
    workspaceId: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .default(DEFAULT_FINANCE_WORKSPACE_ID),
    issueId: z.string().trim().min(1).max(100),
    status: z.enum(['INVESTIGATING', 'RESOLVED', 'DISMISSED']),
    resolutionNotes: z
      .string()
      .trim()
      .min(5, 'Resolution notes must be at least 5 characters.')
      .max(1000),
  })
  .strict();

export type ListTransactionsQueryInput = z.infer<
  typeof listTransactionsQuerySchema
>;
export type ReconciliationQueryInput = z.infer<
  typeof reconciliationQuerySchema
>;
export type ResolveReconciliationIssueInput = z.infer<
  typeof resolveReconciliationIssueSchema
>;
