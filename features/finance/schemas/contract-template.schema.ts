import { z } from 'zod';
import { DEFAULT_FINANCE_WORKSPACE_ID } from '../constants/navigation';
import { contractTypeSchema } from './contract.schema';

export const saveContractTemplateSchema = z
  .object({
    workspaceId: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .default(DEFAULT_FINANCE_WORKSPACE_ID),
    templateId: z.string().trim().max(100).optional(),
    name: z
      .string()
      .trim()
      .min(3, 'Template name must be at least 3 characters.')
      .max(120),
    contractType: contractTypeSchema.default('SERVICE_AGREEMENT'),
    description: z.string().trim().max(500).optional().default(''),
    bodyTemplate: z
      .string()
      .trim()
      .min(20, 'Template body must be at least 20 characters.')
      .max(25000),
    isActive: z.boolean().default(true),
  })
  .strict();

export const generateContractPdfSchema = z
  .object({
    workspaceId: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .default(DEFAULT_FINANCE_WORKSPACE_ID),
    contractId: z.string().trim().min(1).max(100),
    changeSummary: z
      .string()
      .trim()
      .max(400)
      .optional()
      .default('Generated PDF version snapshot'),
  })
  .strict();

export type SaveContractTemplateInput = z.infer<typeof saveContractTemplateSchema>;
export type GenerateContractPdfInput = z.infer<typeof generateContractPdfSchema>;
