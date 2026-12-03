import { prisma } from '@/lib/prisma';

const FORBIDDEN_METADATA_KEYS = new Set([
  'password',
  'masterpassword',
  'secretkey',
  'secret',
  'token',
  'passphrase',
  'authproof',
  'recoverykey',
  'recoveryproof',
  'rawkey',
  'rawkeyb64',
  'privatekeypkcs8b64',
  'dek',
  'encryptedpayload',
  'wrappedkey',
  'wrappeditemkey',
  'totpsecret',
  'apisecret',
  'privatekey',
  'cvv',
  'cardnumber',
]);

function sanitizeValue(value: unknown, depth = 0): unknown {
  if (depth > 4) return undefined;
  if (Array.isArray(value)) {
    return value.slice(0, 50).map((entry) => sanitizeValue(entry, depth + 1));
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (FORBIDDEN_METADATA_KEYS.has(k.toLowerCase())) continue;
      const sanitized = sanitizeValue(v, depth + 1);
      if (sanitized !== undefined) {
        out[k] = sanitized;
      }
    }
    return out;
  }
  return value;
}

export function sanitizeAuditMetadata(
  input?: Record<string, unknown>
): Record<string, unknown> {
  if (!input) return {};
  return (sanitizeValue(input, 0) as Record<string, unknown>) ?? {};
}

export type VaultAuditEventType =
  | 'VAULT_INITIALIZED'
  | 'KEYPAIR_REGISTERED'
  | 'VAULT_CREATED'
  | 'SHARED_VAULT_CREATED'
  | 'VAULT_UPDATED'
  | 'VAULT_ARCHIVED'
  | 'VAULT_UNARCHIVED'
  | 'VAULT_DELETED'
  | 'VAULT_UNLOCKED'
  | 'VAULT_UNLOCK_FAILED'
  | 'VAULT_LOCKED'
  | 'MEMBER_ADDED'
  | 'MEMBER_UPDATED'
  | 'MEMBER_REMOVED'
  | 'ITEM_CREATED'
  | 'ITEM_UPDATED'
  | 'ITEM_DELETED'
  | 'ITEM_RESTORED'
  | 'ITEM_PERMANENTLY_DELETED'
  | 'ITEM_VERSION_RESTORED'
  | 'ITEM_SHARED'
  | 'SHARE_REVOKED'
  | 'EXPORT_INITIATED'
  | 'IMPORT_COMPLETED'
  | 'RECOVERY_KEY_CREATED'
  | 'RECOVERY_KEY_REVOKED'
  | 'RECOVERY_INITIATED'
  | 'RECOVERY_COMPLETED'
  | 'DEVICE_REVOKED'
  | 'MIGRATION_STARTED'
  | 'MIGRATION_COMPLETED'
  | 'MIGRATION_FAILED'
  | 'SETTINGS_UPDATED';

export async function recordVaultAuditEvent(input: {
  workspaceId?: string;
  vaultId?: string | null;
  actorId?: string | null;
  eventType: VaultAuditEventType;
  targetId?: string | null;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  try {
    await prisma.vaultAuditEvent.create({
      data: {
        workspaceId: input.workspaceId ?? 'default',
        vaultId: input.vaultId ?? null,
        actorId: input.actorId ?? null,
        eventType: input.eventType,
        targetId: input.targetId ?? null,
        metadata: JSON.stringify(sanitizeAuditMetadata(input.metadata)),
      },
    });
  } catch (err) {
    console.error('[VaultAudit] Failed to record event:', err);
  }
}
