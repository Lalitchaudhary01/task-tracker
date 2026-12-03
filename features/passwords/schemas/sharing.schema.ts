import { z } from 'zod';
import { base64String } from './common.schema';

export const createInternalShareSchema = z.object({
  vaultId: z.string().min(1).max(128),
  itemId: z.string().min(1).max(128),
  permission: z.enum(['VIEW', 'COPY', 'EDIT']),
  expiresInHours: z.number().int().min(1).max(24 * 365).nullable().optional(),
  recipients: z
    .array(
      z.object({
        userId: z.string().min(1).max(128),
        teamId: z.string().min(1).max(128).nullable().optional(),
        wrappedKey: base64String(64, 2048),
      })
    )
    .min(1)
    .max(100),
});

export const createExternalShareSchema = z.object({
  vaultId: z.string().min(1).max(128),
  itemId: z.string().min(1).max(128),
  shareTokenHash: z.string().regex(/^[a-f0-9]{64}$/i, 'Invalid token hash.'),
  encryptedSnapshot: base64String(16, 262144),
  snapshotIv: base64String(12, 32),
  snapshotTag: base64String(16, 40),
  recipientEmailRestriction: z.string().trim().email().nullable().optional(),
  expiresInHours: z.union([z.literal(1), z.literal(24), z.literal(168), z.literal(720)]),
  oneTimeAccess: z.boolean().default(false),
});

export const revokeShareSchema = z.object({
  shareId: z.string().min(1).max(128),
});

export const accessExternalShareSchema = z.object({
  token: z.string().min(16).max(256),
  recipientEmail: z.string().trim().email().optional(),
});

export const updateSharedItemPayloadSchema = z.object({
  shareId: z.string().min(1).max(128),
  itemId: z.string().min(1).max(128),
  vaultId: z.string().min(1).max(128),
  encryptedPayload: base64String(16, 262144),
  payloadIv: base64String(12, 32),
  payloadTag: base64String(16, 40),
});
