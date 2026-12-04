import { z } from 'zod';
import { DEFAULT_FINANCE_WORKSPACE_ID } from '../constants/navigation';
import { isValidIsoDateString } from '../services/payment-calculation.service';

export const paymentTemplateSchema = z.enum([
  'FULL_PAYMENT',
  'TWO_INSTALLMENTS',
  'THREE_INSTALLMENTS',
  'CUSTOM',
]);

export const paymentScheduleStatusSchema = z.enum([
  'DRAFT',
  'ACTIVE',
  'PARTIALLY_PAID',
  'COMPLETED',
  'CANCELLED',
]);

export const moneyStringSchema = z
  .union([z.string(), z.number()])
  .transform((v) => String(v).trim())
  .refine((v) => /^\d{1,12}(?:\.\d{1,2})?$/.test(v), {
    message:
      'Amount must be a non-negative decimal with at most 2 decimal places.',
  });

export const percentStringSchema = z
  .union([z.string(), z.number()])
  .transform((v) => String(v).trim())
  .refine((v) => /^\d{1,3}(?:\.\d{1,2})?$/.test(v), {
    message: 'Percentage must be a valid decimal with at most 2 decimal places.',
  });

export const isoDateFieldSchema = z
  .string()
  .trim()
  .refine((v) => isValidIsoDateString(v), {
    message: 'Date must be a valid YYYY-MM-DD calendar date.',
  });

export const installmentPlanInputItemSchema = z
  .object({
    sequenceNumber: z.coerce.number().int().min(1).max(100),
    name: z.string().trim().min(2, 'Installment name is required.').max(120),
    description: z.string().trim().max(500).optional().default(''),
    percentage: percentStringSchema.optional(),
    amount: moneyStringSchema.optional(),
    dueDate: isoDateFieldSchema,
    milestoneReference: z.string().trim().max(120).nullable().optional(),
  })
  .strict();

export const listSchedulesQuerySchema = z.object({
  workspaceId: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .default(DEFAULT_FINANCE_WORKSPACE_ID),
  search: z.string().trim().max(120).optional().default(''),
  status: z.enum(['ALL', 'DRAFT', 'ACTIVE', 'PARTIALLY_PAID', 'COMPLETED', 'CANCELLED']).optional().default('ALL'),
  service: z.string().trim().max(120).optional().default('ALL'),
  assignedEmployeeId: z.string().trim().max(100).optional().default('ALL'),
  dateFrom: z.string().trim().max(20).optional().default(''),
  dateTo: z.string().trim().max(20).optional().default(''),
  sortBy: z.enum(['createdAt', 'totalAmount', 'nextDueDate']).optional().default('createdAt'),
  sortDir: z.enum(['asc', 'desc']).optional().default('desc'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(10),
});

export const scheduleIdQuerySchema = z.object({
  workspaceId: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .default(DEFAULT_FINANCE_WORKSPACE_ID),
  scheduleId: z.string().trim().min(1, 'Schedule ID is required.').max(100),
});

export const createPaymentScheduleSchema = z
  .object({
    workspaceId: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .default(DEFAULT_FINANCE_WORKSPACE_ID),
    clientId: z.string().trim().min(1, 'Client selection is required.').max(100),
    projectId: z.string().trim().max(100).nullable().optional(),
    dealReference: z.string().trim().max(120).nullable().optional(),
    serviceName: z.string().trim().min(2, 'Service name is required.').max(120),
    totalAmount: moneyStringSchema,
    currency: z.enum(['INR', 'USD', 'EUR', 'GBP', 'AED']).optional().default('INR'),
    templateType: paymentTemplateSchema,
    entryMode: z.enum(['PERCENTAGE', 'AMOUNT']).default('PERCENTAGE'),
    saveMode: z.enum(['DRAFT', 'ACTIVE']).default('ACTIVE'),
    assignedEmployeeId: z.string().trim().max(100).nullable().optional(),
    notes: z.string().trim().max(1000).optional().default(''),
    installments: z.array(installmentPlanInputItemSchema).min(1).max(60),
  })
  .strict();

export const updatePaymentScheduleSchema = z
  .object({
    workspaceId: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .default(DEFAULT_FINANCE_WORKSPACE_ID),
    scheduleId: z.string().trim().min(1).max(100),
    projectId: z.string().trim().max(100).nullable().optional(),
    dealReference: z.string().trim().max(120).nullable().optional(),
    serviceName: z.string().trim().min(2).max(120),
    assignedEmployeeId: z.string().trim().max(100).nullable().optional(),
    notes: z.string().trim().max(1000).optional().default(''),
    // Only permitted when schedule is DRAFT and user updates amounts/dates/template:
    totalAmount: moneyStringSchema.optional(),
    templateType: paymentTemplateSchema.optional(),
    entryMode: z.enum(['PERCENTAGE', 'AMOUNT']).optional(),
    installments: z.array(installmentPlanInputItemSchema).min(1).max(60).optional(),
  })
  .strict();

export const cancelPaymentScheduleSchema = z
  .object({
    workspaceId: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .default(DEFAULT_FINANCE_WORKSPACE_ID),
    scheduleId: z.string().trim().min(1).max(100),
    reason: z
      .string()
      .trim()
      .min(5, 'A cancellation reason of at least 5 characters is required.')
      .max(500),
  })
  .strict();

export type ListSchedulesQueryInput = z.infer<typeof listSchedulesQuerySchema>;
export type CreatePaymentScheduleInput = z.infer<typeof createPaymentScheduleSchema>;
export type UpdatePaymentScheduleInput = z.infer<typeof updatePaymentScheduleSchema>;
export type CancelPaymentScheduleInput = z.infer<typeof cancelPaymentScheduleSchema>;
