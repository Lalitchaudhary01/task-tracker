import { z } from 'zod';
import { DEFAULT_FINANCE_WORKSPACE_ID } from '../constants/navigation';
import { moneyStringSchema } from './payment-schedule.schema';

export const listPaymentLinksQuerySchema = z.object({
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
      'CREATED',
      'PARTIALLY_PAID',
      'PAID',
      'EXPIRED',
      'CANCELLED',
      'FAILED',
    ])
    .optional()
    .default('ALL'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(12),
});

export const createPaymentLinkSchema = z
  .object({
    workspaceId: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .default(DEFAULT_FINANCE_WORKSPACE_ID),
    paymentInstallmentId: z
      .string()
      .trim()
      .min(1, 'Installment selection is required.')
      .max(100),
    acceptPartial: z.boolean().default(false),
    firstMinPartialAmount: moneyStringSchema.optional(),
    expiresInDays: z.coerce.number().int().min(1).max(90).default(7),
    sendEmail: z.boolean().default(false),
    sendSms: z.boolean().default(false),
    customerName: z.string().trim().max(120).optional().default(''),
    customerEmail: z
      .string()
      .trim()
      .max(160)
      .optional()
      .default('')
      .refine((v) => !v || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), {
        message: 'Enter a valid customer email address.',
      }),
    customerContact: z.string().trim().max(24).optional().default(''),
    description: z.string().trim().max(500).optional().default(''),
    idempotencyKey: z.string().trim().max(120).optional(),
  })
  .strict();

export const cancelPaymentLinkSchema = z
  .object({
    workspaceId: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .default(DEFAULT_FINANCE_WORKSPACE_ID),
    paymentLinkId: z.string().trim().min(1).max(100),
    reason: z
      .string()
      .trim()
      .min(3, 'Provide a reason to cancel the payment link.')
      .max(300)
      .optional()
      .default('Cancelled by authorized Finance operator'),
  })
  .strict();

export const sharePaymentLinkSchema = z
  .object({
    workspaceId: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .default(DEFAULT_FINANCE_WORKSPACE_ID),
    paymentLinkId: z.string().trim().min(1).max(100),
    channel: z.enum(['COPY_LINK', 'WHATSAPP', 'EMAIL', 'SMS']),
    note: z.string().trim().max(300).optional().default(''),
  })
  .strict();

export type ListPaymentLinksQueryInput = z.infer<
  typeof listPaymentLinksQuerySchema
>;
export type CreatePaymentLinkInput = z.infer<typeof createPaymentLinkSchema>;
export type CancelPaymentLinkInput = z.infer<typeof cancelPaymentLinkSchema>;
export type SharePaymentLinkInput = z.infer<typeof sharePaymentLinkSchema>;
