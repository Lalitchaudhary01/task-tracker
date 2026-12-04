import { z } from 'zod';
import { DEFAULT_FINANCE_WORKSPACE_ID } from '../constants/navigation';

export const financeWorkspaceQuerySchema = z.object({
  workspaceId: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .default(DEFAULT_FINANCE_WORKSPACE_ID),
});

export const financeCurrencySchema = z.enum(['INR', 'USD', 'EUR', 'GBP', 'AED']);

export const financeCurrencyFormatSchema = z.enum(['en-IN', 'en-US']);

export const financeDateFormatSchema = z.enum([
  'DD MMM YYYY',
  'DD/MM/YYYY',
  'YYYY-MM-DD',
  'MMM D, YYYY',
]);

export const financePaymentMethodSchema = z.enum([
  'UPI',
  'BANK_TRANSFER',
  'CARD',
  'RAZORPAY_LINK',
  'CHEQUE',
]);

export const updateFinanceProfileSchema = z
  .object({
    workspaceId: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .default(DEFAULT_FINANCE_WORKSPACE_ID),
    legalBusinessName: z
      .string()
      .trim()
      .min(2, 'Legal business name must be at least 2 characters.')
      .max(120, 'Legal business name must be under 120 characters.'),
    defaultCurrency: financeCurrencySchema.default('INR'),
    currencyFormat: financeCurrencyFormatSchema.default('en-IN'),
    timezone: z
      .string()
      .trim()
      .min(2, 'Timezone is required.')
      .max(80, 'Timezone must be under 80 characters.'),
    dateFormat: financeDateFormatSchema.default('DD MMM YYYY'),
    fiscalYearStartMonth: z.coerce
      .number()
      .int()
      .min(1, 'Fiscal month must be between 1 and 12.')
      .max(12, 'Fiscal month must be between 1 and 12.'),
    supportedMethods: z
      .array(financePaymentMethodSchema)
      .min(1, 'Select at least one supported payment method placeholder.')
      .max(5),
    remindersEnabled: z.boolean(),
    defaultPaymentTerms: z
      .string()
      .trim()
      .min(2, 'Default payment terms are required.')
      .max(80, 'Payment terms must be under 80 characters.'),
  })
  .strict();

export type UpdateFinanceProfileInput = z.infer<typeof updateFinanceProfileSchema>;
