import { z } from 'zod';
import { DEFAULT_FINANCE_WORKSPACE_ID } from '../constants/navigation';
import { isoDateFieldSchema, moneyStringSchema } from './payment-schedule.schema';

export const manualPaymentMethodSchema = z.enum([
  'BANK_TRANSFER',
  'UPI',
  'CASH',
  'CHEQUE',
  'OTHER',
]);

export const recordManualPaymentSchema = z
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
      .min(1, 'Installment is required.')
      .max(100),
    amount: moneyStringSchema,
    paymentMethod: manualPaymentMethodSchema,
    referenceNumber: z.string().trim().max(120).optional().default(''),
    paymentDate: isoDateFieldSchema,
    proofDocumentId: z.string().trim().max(100).nullable().optional(),
    proofLabel: z.string().trim().max(200).optional().default(''),
    notes: z.string().trim().max(1000).optional().default(''),
  })
  .strict()
  .superRefine((data, ctx) => {
    const refLen = data.referenceNumber.trim().length;
    const notesLen = data.notes.trim().length;

    if (
      (data.paymentMethod === 'BANK_TRANSFER' ||
        data.paymentMethod === 'UPI' ||
        data.paymentMethod === 'CHEQUE') &&
      refLen < 3
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['referenceNumber'],
        message: `A transaction/cheque reference number is required for ${data.paymentMethod.replace('_', ' ')}.`,
      });
    }

    if (data.paymentMethod === 'OTHER' && refLen < 3 && notesLen < 5) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['notes'],
        message:
          'Provide a reference number or an explanation note for Other payment methods.',
      });
    }

    if (data.paymentMethod === 'CASH' && refLen === 0 && notesLen < 3) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['notes'],
        message:
          'Provide a cash voucher reference number or short explanation note.',
      });
    }
  });

export const verifyManualPaymentSchema = z
  .object({
    workspaceId: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .default(DEFAULT_FINANCE_WORKSPACE_ID),
    manualPaymentId: z
      .string()
      .trim()
      .min(1, 'Manual payment ID is required.')
      .max(100),
    verificationNote: z.string().trim().max(500).optional().default(''),
  })
  .strict();

export const rejectManualPaymentSchema = z
  .object({
    workspaceId: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .default(DEFAULT_FINANCE_WORKSPACE_ID),
    manualPaymentId: z
      .string()
      .trim()
      .min(1, 'Manual payment ID is required.')
      .max(100),
    reason: z
      .string()
      .trim()
      .min(5, 'Provide a rejection reason of at least 5 characters.')
      .max(500),
  })
  .strict();

export type RecordManualPaymentInput = z.infer<typeof recordManualPaymentSchema>;
export type VerifyManualPaymentInput = z.infer<typeof verifyManualPaymentSchema>;
export type RejectManualPaymentInput = z.infer<typeof rejectManualPaymentSchema>;
