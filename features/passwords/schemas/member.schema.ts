import { z } from 'zod';
import { base64String, vaultIconSchema } from './common.schema';

export const createSharedVaultSchema = z.object({
  name: z.string().trim().min(2, 'Vault name must be at least 2 characters.').max(64),
  icon: vaultIconSchema.default('briefcase'),
  creatorWrappedKey: base64String(64, 2048),
  wrappingAlg: z.enum(['RSA-OAEP-256', 'A256GCM-V2']).default('RSA-OAEP-256'),
  members: z
    .array(
      z.object({
        userId: z.string().min(1).max(128),
        role: z.enum(['VIEWER', 'EDITOR', 'MANAGER']),
        canCopySecrets: z.boolean().default(true),
        canDeleteItems: z.boolean().default(false),
        wrappedKey: base64String(64, 2048),
      })
    )
    .max(100)
    .default([]),
});

export const addVaultMemberSchema = z.object({
  vaultId: z.string().min(1).max(128),
  targetUserId: z.string().min(1).max(128),
  role: z.enum(['VIEWER', 'EDITOR', 'MANAGER']),
  canCopySecrets: z.boolean().default(true),
  canDeleteItems: z.boolean().default(false),
  wrappedKey: base64String(64, 2048),
});

export const updateVaultMemberSchema = z.object({
  vaultId: z.string().min(1).max(128),
  targetUserId: z.string().min(1).max(128),
  role: z.enum(['VIEWER', 'EDITOR', 'MANAGER']),
  canCopySecrets: z.boolean(),
  canDeleteItems: z.boolean(),
});

export const removeVaultMemberSchema = z.object({
  vaultId: z.string().min(1).max(128),
  targetUserId: z.string().min(1).max(128),
});
