import { z } from 'zod';
import { base64String } from './common.schema';
import { vaultItemEnvelopeSchema } from './item.schema';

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

export const resetLockedOutVaultSchema = z.object({
  confirmPhrase: z
    .string()
    .trim()
    .refine((v) => v === 'RESET MY VAULT', {
      message: 'Type RESET MY VAULT exactly to confirm resetting your vault.',
    }),
});

export const revokeDeviceSchema = z.object({
  deviceId: z.string().min(1).max(128),
});

export const auditQuerySchema = z.object({
  vaultId: z.string().min(1).max(128).optional(),
  eventType: z.string().min(1).max(64).optional(),
});

export const totpCodeSchema = z
  .string()
  .trim()
  .regex(/^\d{6}$/, 'Enter a 6-digit authenticator code.');

export const totpRecoveryCodeStringSchema = z
  .string()
  .trim()
  .min(8, 'Enter a valid recovery code.')
  .max(32, 'Recovery code is too long.');

export const totpVerifyCodeSchema = z.object({
  code: totpCodeSchema,
});

export const totpRecoveryChallengeSchema = z.object({
  recoveryCode: totpRecoveryCodeStringSchema,
});

export const totpBeginEnrollmentSchema = z
  .object({
    authProof: base64String(32, 128).optional(),
    code: totpCodeSchema.optional(),
    recoveryCode: totpRecoveryCodeStringSchema.optional(),
  })
  .optional();

export const totpRegenerateRecoverySchema = z.object({
  authProof: base64String(32, 128),
  code: totpCodeSchema,
});

export const totpDisableSchema = z
  .object({
    authProof: base64String(32, 128),
    code: totpCodeSchema.optional(),
    recoveryCode: totpRecoveryCodeStringSchema.optional(),
  })
  .refine((val) => Boolean(val.code || val.recoveryCode), {
    message: 'Enter your current 6-digit authenticator code or a valid recovery code.',
  });
