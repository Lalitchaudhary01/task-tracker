import { z } from 'zod';
import { base64String, vaultItemTypeSchema } from './common.schema';

export const vaultItemEnvelopeSchema = z.object({
  vaultId: z.string().min(1).max(128),
  itemType: vaultItemTypeSchema.default('login'),
  favorite: z.boolean().default(false),
  encryptedPayload: base64String(16, 262144),
  payloadIv: base64String(12, 32),
  payloadTag: base64String(16, 40),
  wrappedItemKey: base64String(32, 512),
  keyIv: base64String(12, 32),
  keyTag: base64String(16, 40),
  aad: z.string().min(1).max(256),
  keyVersion: z.number().int().min(1).max(100).default(1),
  legacySourceId: z.string().min(1).max(128).optional(),
});

export const updateVaultItemSchema = z.object({
  itemId: z.string().min(1).max(128),
  vaultId: z.string().min(1).max(128),
  itemType: vaultItemTypeSchema.default('login'),
  favorite: z.boolean().default(false),
  encryptedPayload: base64String(16, 262144),
  payloadIv: base64String(12, 32),
  payloadTag: base64String(16, 40),
  wrappedItemKey: base64String(32, 512),
  keyIv: base64String(12, 32),
  keyTag: base64String(16, 40),
  aad: z.string().min(1).max(256),
  keyVersion: z.number().int().min(1).max(100).default(1),
});

export const toggleFavoriteItemSchema = z.object({
  itemId: z.string().min(1).max(128),
  vaultId: z.string().min(1).max(128),
  favorite: z.boolean(),
});

export const deleteVaultItemSchema = z.object({
  itemId: z.string().min(1).max(128),
  vaultId: z.string().min(1).max(128),
});

export const fetchVaultItemsSchema = z.object({
  vaultId: z.string().min(1).max(128),
  cursor: z.string().min(1).max(128).optional(),
  limit: z.number().int().min(1).max(100).default(50),
});

export const itemVersionQuerySchema = z.object({
  vaultId: z.string().min(1).max(128),
  itemId: z.string().min(1).max(128),
});

export const restoreItemVersionSchema = z.object({
  vaultId: z.string().min(1).max(128),
  itemId: z.string().min(1).max(128),
  versionId: z.string().min(1).max(128),
});

export const trashItemActionSchema = z.object({
  vaultId: z.string().min(1).max(128),
  itemId: z.string().min(1).max(128),
});
