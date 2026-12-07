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

export interface TotpSecurityStatusDTO {
  encryptionConfigured: boolean;
  configurationError: string | null;
  isEnabled: boolean;
  enrolledAt: string | null;
  lastVerifiedAt: string | null;
  remainingRecoveryCodes: number;
  totalRecoveryCodes: number;
  hasPendingEnrollment: boolean;
  pendingExpiresAt: string | null;
  lockedUntil: string | null;
}

export interface TotpEnrollmentSetupDTO {
  manualSecret: string;
  otpAuthUri: string;
  qrCodeDataUrl: string;
  issuer: string;
  accountEmail: string;
  algorithm: 'SHA1';
  digits: 6;
  period: 30;
  pendingExpiresAt: string;
  isReenrollment: boolean;
}

export interface TotpEnableConfirmDTO {
  enabled: boolean;
  enrolledAt: string;
  recoveryCodes: string[];
}

export interface TotpMandatoryConfirmDTO extends TotpEnableConfirmDTO {
  challengeExpiresAt: number;
}
