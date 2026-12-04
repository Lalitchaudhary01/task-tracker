import { z } from 'zod';
import { DEFAULT_FINANCE_WORKSPACE_ID } from '../constants/navigation';
import { isoDateFieldSchema } from './payment-schedule.schema';

export const reportDatePresetSchema = z.enum([
  'TODAY',
  'LAST_7_DAYS',
  'LAST_30_DAYS',
  'THIS_MONTH',
  'PREVIOUS_MONTH',
  'THIS_QUARTER',
  'THIS_YEAR',
  'CUSTOM',
]);

export const reportPeriodGranularitySchema = z.enum([
  'DAILY',
  'WEEKLY',
  'MONTHLY',
  'QUARTERLY',
  'YEARLY',
]);

export const reportCategorySchema = z.enum([
  'OVERVIEW',
  'PERIODIC',
  'CLIENTS',
  'PROJECTS',
  'OPERATIONS',
  'OUTSTANDING',
]);

export const reportExportFormatSchema = z.enum([
  'CSV',
  'EXCEL_XLS',
  'PDF',
]);

export const reportExportDatasetSchema = z.enum([
  'SUMMARY',
  'CLIENT_STATEMENT',
  'PROJECT_STATEMENT',
  'PAYMENT_HISTORY',
  'OUTSTANDING_OVERDUE',
  'SENSITIVE_FULL_LEDGER',
]);

export const financeReportsQuerySchema = z
  .object({
    workspaceId: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .default(DEFAULT_FINANCE_WORKSPACE_ID),
    preset: reportDatePresetSchema.optional().default('THIS_MONTH'),
    fromDate: isoDateFieldSchema.optional(),
    toDate: isoDateFieldSchema.optional(),
    granularity: reportPeriodGranularitySchema.optional().default('MONTHLY'),
    category: reportCategorySchema.optional().default('OVERVIEW'),
    clientId: z.string().trim().max(100).optional().default('ALL'),
    projectId: z.string().trim().max(100).optional().default('ALL'),
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(15),
  })
  .superRefine((data, ctx) => {
    if (data.preset === 'CUSTOM') {
      if (!data.fromDate || !data.toDate) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['fromDate'],
          message: 'Custom date range requires both From and To dates.',
        });
      } else if (data.fromDate > data.toDate) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['toDate'],
          message: 'End date must be on or after start date.',
        });
      }
    }
  });

export const financeExportRequestSchema = z
  .object({
    workspaceId: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .default(DEFAULT_FINANCE_WORKSPACE_ID),
    format: reportExportFormatSchema,
    dataset: reportExportDatasetSchema,
    preset: reportDatePresetSchema.optional().default('THIS_MONTH'),
    fromDate: isoDateFieldSchema.optional(),
    toDate: isoDateFieldSchema.optional(),
    granularity: reportPeriodGranularitySchema.optional().default('MONTHLY'),
    clientId: z.string().trim().max(100).optional().default('ALL'),
    projectId: z.string().trim().max(100).optional().default('ALL'),
  })
  .strict();

export type FinanceReportsQueryInput = z.infer<typeof financeReportsQuerySchema>;
export type FinanceExportRequestInput = z.infer<typeof financeExportRequestSchema>;
