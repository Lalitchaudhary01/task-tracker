import { z } from 'zod';

const base64String = (minLen: number, maxLen: number) =>
  z
    .string()
    .min(minLen)
    .max(maxLen)
    .regex(/^[A-Za-z0-9+/=_-]+$/, 'Invalid Base64 encoding.');

export const vaultItemTypeSchema = z.enum([
  'login',
  'note',
  'card',
  'identity',
  'api_key',
  'ssh_key',
  'database',
  'wifi',
  'custom',
]);

export const vaultIconSchema = z.enum([
  'shield',
  'briefcase',
  'code',
  'landmark',
  'folder',
  'globe',
  'server',
  'lock',
]);

export const initializeVaultSchema = z.object({
  kdfSalt: base64String(16, 64),
  kdfMemoryKiB: z.number().int().min(32768).max(262144),
  kdfIterations: z.number().int().min(2).max(12),
  kdfParallelism: z.number().int().min(1).max(4),
  authProof: base64String(32, 128),
  wrappedKey: base64String(32, 512),
  keyIv: base64String(12, 32),
  keyTag: base64String(16, 40),
  inactivityMinutes: z.number().int().min(1).max(120).optional(),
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

export const fetchLegacyMigrationSchema = z.object({
  loginPassword: z.string().min(1).max(256),
});

export const commitLegacyMigrationSchema = z.object({
  vaultId: z.string().min(1).max(128),
  items: z
    .array(vaultItemEnvelopeSchema.extend({ legacySourceId: z.string().min(1).max(128) }))
    .min(1)
    .max(500),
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

export const logBackupActivitySchema = z.object({
  kind: z.enum(['EXPORT_ENCRYPTED', 'EXPORT_PLAINTEXT', 'IMPORT_ENCRYPTED']),
  itemCount: z.number().int().min(0).max(10000),
});

export const createRecoveryKeySchema = z.object({
  authProof: base64String(32, 128),
  label: z.string().trim().min(2).max(64).default('Primary Recovery Key'),
  recoverySalt: base64String(16, 64),
  recoveryProof: base64String(32, 128),
  encryptedBundle: base64String(32, 262144),
  bundleIv: base64String(12, 32),
  bundleTag: base64String(16, 40),
});

export const revokeRecoveryKeySchema = z.object({
  recoveryKeyId: z.string().min(1).max(128),
});

export const fetchRecoveryBundleSchema = z.object({
  recoveryKeyId: z.string().min(1).max(128).optional(),
  recoveryProof: base64String(32, 128),
});

export const completeRecoverySchema = z.object({
  recoveryKeyId: z.string().min(1).max(128),
  recoveryProof: base64String(32, 128),
  newKdfSalt: base64String(16, 64),
  newKdfMemoryKiB: z.number().int().min(32768).max(262144),
  newKdfIterations: z.number().int().min(2).max(12),
  newKdfParallelism: z.number().int().min(1).max(4),
  newAuthProof: base64String(32, 128),
  newPublicKey: base64String(64, 2048),
  newEncryptedPrivateKey: base64String(64, 8192),
  newPrivateKeyIv: base64String(12, 32),
  newPrivateKeyTag: base64String(16, 40),
  rewrappedVaultEnvelopes: z
    .array(
      z.object({
        vaultId: z.string().min(1).max(128),
        wrappedKey: base64String(32, 2048),
        keyIv: z.string().max(32),
        keyTag: z.string().max(40),
        wrappingAlg: z.enum(['A256GCM', 'A256GCM-V2', 'RSA-OAEP-256']),
      })
    )
    .min(1)
    .max(200),
});

export const revokeDeviceSchema = z.object({
  deviceId: z.string().min(1).max(128),
});

export const auditQuerySchema = z.object({
  vaultId: z.string().min(1).max(128).optional(),
  eventType: z.string().min(1).max(64).optional(),
});
