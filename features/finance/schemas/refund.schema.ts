import { z } from 'zod';
import { DEFAULT_FINANCE_WORKSPACE_ID } from '../constants/navigation';
import { moneyStringSchema } from './payment-schedule.schema';

export const listRefundsQuerySchema = z.object({
  workspaceId: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .default(DEFAULT_FINANCE_WORKSPACE_ID),
  status: z
    .enum([
      'ALL',
      'REQUESTED',
      'APPROVED',
      'REJECTED',
      'PROCESSING',
      'PROCESSED',
      'FAILED',
      'CANCELLED',
    ])
    .optional()
    .default('ALL'),
  search: z.string().trim().max(120).optional().default(''),
});

export const requestRefundSchema = z
  .object({
    workspaceId: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .default(DEFAULT_FINANCE_WORKSPACE_ID),
    paymentTransactionId: z
      .string()
      .trim()
      .min(1, 'Captured payment transaction is required.')
      .max(100),
    amount: moneyStringSchema,
    reason: z
      .string()
      .trim()
      .min(5, 'Refund reason must be at least 5 characters.')
      .max(500),
  })
  .strict();

export const moderateRefundSchema = z
  .object({
    workspaceId: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .default(DEFAULT_FINANCE_WORKSPACE_ID),
    refundId: z.string().trim().min(1).max(100),
    action: z.enum(['APPROVE', 'REJECT']),
    reason: z.string().trim().max(500).optional().default(''),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.action === 'REJECT' && data.reason.trim().length < 5) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['reason'],
        message: 'A rejection reason of at least 5 characters is required.',
      });
    }
  });

export const initiateRefundSchema = z
  .object({
    workspaceId: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .default(DEFAULT_FINANCE_WORKSPACE_ID),
    refundId: z.string().trim().min(1).max(100),
  })
  .strict();

export type ListRefundsQueryInput = z.infer<typeof listRefundsQuerySchema>;
export type RequestRefundInput = z.infer<typeof requestRefundSchema>;
export type ModerateRefundInput = z.infer<typeof moderateRefundSchema>;
export type InitiateRefundInput = z.infer<typeof initiateRefundSchema>;
