import { z } from 'zod';
import { base64String, vaultIconSchema } from './common.schema';

export const initialRecoveryKeySchema = z.object({
  label: z.string().trim().min(2).max(64).default('Initial Emergency Recovery Key'),
  recoverySalt: base64String(16, 64),
  recoveryProof: base64String(32, 128),
  encryptedBundle: base64String(32, 262144),
  bundleIv: base64String(12, 32),
  bundleTag: base64String(16, 40),
});

export const initializeVaultSchema = z.object({
  personalVaultId: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9_-]{12,64}$/, 'Invalid personal vault identifier.')
    .optional(),
  kdfSalt: base64String(16, 64),
  kdfMemoryKiB: z.number().int().min(32768).max(262144),
  kdfIterations: z.number().int().min(2).max(12),
  kdfParallelism: z.number().int().min(1).max(4),
  authProof: base64String(32, 128),
  wrappedKey: base64String(32, 512),
  keyIv: base64String(12, 32),
  keyTag: base64String(16, 40),
  inactivityMinutes: z.number().int().min(1).max(120).optional(),
  publicKey: base64String(64, 2048).optional(),
  encryptedPrivateKey: base64String(64, 8192).optional(),
  privateKeyIv: base64String(12, 32).optional(),
  privateKeyTag: base64String(16, 40).optional(),
  initialRecoveryKey: initialRecoveryKeySchema.optional(),
});

export const unlockVaultSchema = z.object({
  authProof: base64String(32, 128),
});

export const createVaultSchema = z.object({
  name: z.string().trim().min(2, 'Vault name must be at least 2 characters.').max(64),
  icon: vaultIconSchema.default('folder'),
  wrappedKey: base64String(32, 512),
  keyIv: base64String(12, 32),
  keyTag: base64String(16, 40),
  wrappingAlg: z.enum(['A256GCM', 'A256GCM-V2']).default('A256GCM-V2'),
});

export const updateVaultSchema = z.object({
  vaultId: z.string().min(1).max(128),
  name: z.string().trim().min(2, 'Vault name must be at least 2 characters.').max(64),
  icon: vaultIconSchema,
});

export const archiveVaultSchema = z.object({
  vaultId: z.string().min(1).max(128),
  archived: z.boolean(),
});

export const deleteVaultSchema = z.object({
  vaultId: z.string().min(1).max(128),
});

export const updateVaultSettingsSchema = z.object({
  inactivityMinutes: z.number().int().min(1).max(120),
});

export const registerPublicKeySchema = z.object({
  publicKey: base64String(64, 2048),
  encryptedPrivateKey: base64String(64, 8192),
  privateKeyIv: base64String(12, 32),
  privateKeyTag: base64String(16, 40),
});
