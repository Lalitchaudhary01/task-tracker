import { z } from 'zod';
import { DEFAULT_FINANCE_WORKSPACE_ID } from '../constants/navigation';

export const financeRoleSchema = z.enum([
  'FINANCE_ADMIN',
  'FINANCE_EXECUTIVE',
  'FINANCE_VIEWER',
]);

export const financeAccessQuerySchema = z.object({
  workspaceId: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .default(DEFAULT_FINANCE_WORKSPACE_ID),
});

export const grantFinanceAccessSchema = z
  .object({
    workspaceId: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .default(DEFAULT_FINANCE_WORKSPACE_ID),
    userId: z.string().trim().min(1, 'User selection is required.').max(100),
    financeRole: financeRoleSchema,
    notes: z.string().trim().max(300).optional().default(''),
  })
  .strict();

export const updateFinanceAccessRoleSchema = z
  .object({
    workspaceId: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .default(DEFAULT_FINANCE_WORKSPACE_ID),
    userId: z.string().trim().min(1, 'User ID is required.').max(100),
    financeRole: financeRoleSchema,
    notes: z.string().trim().max(300).optional(),
  })
  .strict();

export const revokeFinanceAccessSchema = z
  .object({
    workspaceId: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .default(DEFAULT_FINANCE_WORKSPACE_ID),
    userId: z.string().trim().min(1, 'User ID is required.').max(100),
    reason: z.string().trim().max(300).optional().default(''),
  })
  .strict();

export type GrantFinanceAccessInput = z.infer<typeof grantFinanceAccessSchema>;
export type UpdateFinanceAccessRoleInput = z.infer<
  typeof updateFinanceAccessRoleSchema
>;
export type RevokeFinanceAccessInput = z.infer<typeof revokeFinanceAccessSchema>;
