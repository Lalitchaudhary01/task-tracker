import { z } from 'zod';
import { DEFAULT_FINANCE_WORKSPACE_ID } from '../constants/navigation';
import { isoDateFieldSchema } from './payment-schedule.schema';

export const listInstallmentsQuerySchema = z.object({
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
      'UPCOMING',
      'DUE',
      'PARTIALLY_PAID',
      'PAID',
      'OVERDUE',
      'CANCELLED',
    ])
    .optional()
    .default('ALL'),
  clientId: z.string().trim().max(100).optional().default('ALL'),
  dueFrom: z.string().trim().max(20).optional().default(''),
  dueTo: z.string().trim().max(20).optional().default(''),
  sortBy: z.enum(['dueDate', 'amount', 'remainingAmount']).optional().default('dueDate'),
  sortDir: z.enum(['asc', 'desc']).optional().default('asc'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(12),
});

export const installmentIdQuerySchema = z.object({
  workspaceId: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .default(DEFAULT_FINANCE_WORKSPACE_ID),
  installmentId: z.string().trim().min(1, 'Installment ID is required.').max(100),
});

export const updateInstallmentDetailsSchema = z
  .object({
    workspaceId: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .default(DEFAULT_FINANCE_WORKSPACE_ID),
    installmentId: z.string().trim().min(1).max(100),
    name: z.string().trim().min(2).max(120),
    description: z.string().trim().max(500).optional().default(''),
    dueDate: isoDateFieldSchema,
    milestoneReference: z.string().trim().max(120).nullable().optional(),
  })
  .strict();

export type ListInstallmentsQueryInput = z.infer<typeof listInstallmentsQuerySchema>;
export type UpdateInstallmentDetailsInput = z.infer<
  typeof updateInstallmentDetailsSchema
>;
