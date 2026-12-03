export interface VaultRecoveryKeyDTO {
  id: string;
  label: string;
  usedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

export interface RecoveryBundlePayload {
  version: 1;
  privateKeyPkcs8B64: string;
  vaultKeys: Array<{
    vaultId: string;
    rawKeyB64: string;
  }>;
}

export interface VaultDeviceDTO {
  id: string;
  deviceLabel: string;
  userAgent: string;
  lastActiveAt: string;
  revokedAt: string | null;
  createdAt: string;
  isCurrent: boolean;
}

export interface EncryptedBackupEnvelope {
  format: 'arthovista-encrypted-backup-v1';
  exportedAt: string;
  kdf: {
    algorithm: 'argon2id';
    salt: string;
    memoryKiB: number;
    iterations: number;
    parallelism: number;
  };
  ciphertext: string;
  iv: string;
  tag: string;
}

export interface VaultAuditEventDTO {
  id: string;
  vaultId: string | null;
  vaultName: string | null;
  actorName: string | null;
  eventType: string;
  targetId: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
}
