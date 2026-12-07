import { prisma } from '@/lib/prisma';
import { runAfterResponseSafely } from '@/lib/server-after';
import { sanitizeSharedAuditMetadata } from '@/lib/audit-sanitize';

export function sanitizeAuditMetadata(
  input?: Record<string, unknown>
): Record<string, unknown> {
  return sanitizeSharedAuditMetadata(input, {
    maxDepth: 4,
    truncatedMarker: undefined,
  });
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
  | 'SETTINGS_UPDATED'
  | 'TOTP_ENROLLMENT_STARTED'
  | 'TOTP_ENABLED'
  | 'TOTP_VERIFIED_SUCCESS'
  | 'TOTP_VERIFIED_FAILED'
  | 'TOTP_RECOVERY_CODE_USED'
  | 'TOTP_RECOVERY_CODES_REGENERATED'
  | 'TOTP_DISABLED'
  | 'TOTP_REENROLLED';

export async function recordVaultAuditEvent(input: {
  workspaceId?: string;
  vaultId?: string | null;
  actorId?: string | null;
  eventType: VaultAuditEventType;
  targetId?: string | null;
  metadata?: Record<string, unknown>;
  db?: { vaultAuditEvent: { create: typeof prisma.vaultAuditEvent.create } };
}): Promise<void> {
  const payload = {
    workspaceId: input.workspaceId ?? 'default',
    vaultId: input.vaultId ?? null,
    actorId: input.actorId ?? null,
    eventType: input.eventType,
    targetId: input.targetId ?? null,
    metadata: JSON.stringify(sanitizeAuditMetadata(input.metadata)),
  };

  if (input.db) {
    try {
      await input.db.vaultAuditEvent.create({ data: payload });
    } catch (err) {
      console.error('[VaultAudit] Failed to record event:', err);
    }
    return;
  }

  await runAfterResponseSafely(`vault:audit:${input.eventType}`, async () => {
    try {
      await prisma.vaultAuditEvent.create({ data: payload });
    } catch (err) {
      console.error('[VaultAudit] Failed to record event:', err);
    }
  });
}
