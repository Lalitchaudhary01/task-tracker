export type VaultItemType =
  | 'login'
  | 'note'
  | 'card'
  | 'identity'
  | 'api_key'
  | 'ssh_key'
  | 'database'
  | 'wifi'
  | 'custom';

export type VaultCategoryFilter =
  | 'all'
  | 'Work'
  | 'Cloud & Dev'
  | 'Finance'
  | 'Social'
  | 'Personal'
  | 'Other';

export type VaultRole = 'VIEWER' | 'EDITOR' | 'MANAGER';

export type VaultIconName =
  | 'shield'
  | 'briefcase'
  | 'code'
  | 'landmark'
  | 'folder'
  | 'globe'
  | 'server'
  | 'lock';

export type VaultCustomFieldType =
  | 'text'
  | 'password'
  | 'url'
  | 'email'
  | 'date'
  | 'boolean';

export interface VaultCustomField {
  id: string;
  label: string;
  type: VaultCustomFieldType;
  value: string;
}

export interface DecryptedVaultPayload {
  version: 1;
  type: VaultItemType;
  title: string;
  category: string;
  notes?: string;
  customFields?: VaultCustomField[];

  // Login & 2FA Authenticator
  username?: string;
  password?: string;
  url?: string;
  email?: string;
  totpSecret?: string;
  totpIssuer?: string;
  totpAccount?: string;
  totpAlgorithm?: 'SHA1' | 'SHA256' | 'SHA512';
  totpDigits?: 6 | 8;
  totpPeriod?: number;

  // Secure Note
  content?: string;
  tags?: string[];

  // Credit Card
  cardholderName?: string;
  cardNumber?: string;
  expiryDate?: string;
  cvv?: string;
  billingAddress?: string;

  // Identity
  fullName?: string;
  phone?: string;
  address?: string;
  dateOfBirth?: string;

  // API Key & Developer Secret
  apiKey?: string;
  apiSecret?: string;
  environment?: string;
  serviceProvider?: string;
  expirationDate?: string;

  // SSH Key
  publicKey?: string;
  privateKey?: string;
  passphrase?: string;
  fingerprint?: string;

  // Database Credentials
  databaseName?: string;
  host?: string;
  port?: string;
  databaseType?: string;
  connectionInfo?: string;

  // Wi-Fi Credentials
  networkName?: string;
  securityType?: string;
}

export interface EncryptedVaultItemInput {
  vaultId: string;
  itemType: VaultItemType;
  favorite: boolean;
  encryptedPayload: string;
  payloadIv: string;
  payloadTag: string;
  wrappedItemKey: string;
  keyIv: string;
  keyTag: string;
  aad: string;
  keyVersion: number;
  legacySourceId?: string;
}

export interface VaultItemDTO {
  id: string;
  vaultId: string;
  itemType: VaultItemType;
  favorite: boolean;
  encryptedPayload: string;
  payloadIv: string;
  payloadTag: string;
  wrappedItemKey: string;
  keyIv: string;
  keyTag: string;
  aad: string;
  keyVersion: number;
  legacySourceId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DecryptedVaultItem {
  id: string;
  vaultId: string;
  favorite: boolean;
  createdAt: string;
  updatedAt: string;
  payload: DecryptedVaultPayload;
}

export interface VaultKeyEnvelopeDTO {
  vaultId: string;
  wrappedKey: string;
  keyIv: string;
  keyTag: string;
  wrappingAlg: string;
  keyVersion: number;
}

export interface VaultSummaryDTO {
  id: string;
  name: string;
  icon: VaultIconName;
  type: 'PERSONAL' | 'SHARED';
  isPersonal: boolean;
  isArchived: boolean;
  role: VaultRole;
  canCopySecrets: boolean;
  canDeleteItems: boolean;
  itemCount?: number;
  envelope: VaultKeyEnvelopeDTO;
}

export interface VaultKdfParams {
  algorithm: 'argon2id';
  salt: string;
  memoryKiB: number;
  iterations: number;
  parallelism: number;
  keyVersion: number;
}

export interface VaultBootstrapInfo {
  initialized: boolean;
  kdfParams: VaultKdfParams | null;
  hasKeyPair: boolean;
  encryptedPrivateKey: string;
  privateKeyIv: string;
  privateKeyTag: string;
  failedAttempts: number;
  lockedUntil: string | null;
  inactivityMinutes: number;
  legacyUnmigratedCount: number;
  legacyTotalCount: number;
  migrationStatus: 'NONE' | 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'FAILED';
  migrationCompletedAt: string | null;
}

export interface WorkspaceMemberKeyDTO {
  userId: string;
  name: string;
  email: string;
  roleTitle: string;
  department: string;
  teamId: string | null;
  teamName: string | null;
  publicKey: string;
  hasVaultInitialized: boolean;
}

export interface SharedVaultMemberDTO {
  id: string;
  vaultId: string;
  userId: string;
  name: string;
  email: string;
  roleTitle: string;
  role: VaultRole;
  canCopySecrets: boolean;
  canDeleteItems: boolean;
  createdAt: string;
}

export type SharePermission = 'VIEW' | 'COPY' | 'EDIT';

export interface VaultShareDTO {
  id: string;
  kind: 'INTERNAL' | 'EXTERNAL';
  vaultId: string;
  sourceItemId: string | null;
  permission: SharePermission;
  recipientEmailRestriction: string | null;
  oneTimeAccess: boolean;
  accessCount: number;
  expiresAt: string | null;
  revokedAt: string | null;
  createdAt: string;
  recipients: Array<{
    userId: string;
    name: string;
    email: string;
    teamId: string | null;
  }>;
}

export interface SharedWithMeItemDTO {
  shareId: string;
  permission: SharePermission;
  expiresAt: string | null;
  sharedByName: string;
  sharedByEmail: string;
  wrappedItemKey: string;
  wrappingAlg: string;
  item: VaultItemDTO;
}

export interface DecryptedSharedItem {
  shareId: string;
  permission: SharePermission;
  expiresAt: string | null;
  sharedByName: string;
  sharedByEmail: string;
  wrappedItemKey: string;
  item: DecryptedVaultItem;
  rawDto: VaultItemDTO;
}

export interface ExternalSharePayloadResponse {
  encryptedSnapshot: string;
  snapshotIv: string;
  snapshotTag: string;
  expiresAt: string | null;
  oneTimeAccess: boolean;
  requiresEmail: boolean;
}

export interface VaultItemVersionDTO {
  id: string;
  itemId: string;
  vaultId: string;
  versionNumber: number;
  itemType: VaultItemType;
  encryptedPayload: string;
  payloadIv: string;
  payloadTag: string;
  wrappedItemKey: string;
  keyIv: string;
  keyTag: string;
  aad: string;
  keyVersion: number;
  createdAt: string;
}

export interface DeletedVaultItemDTO extends VaultItemDTO {
  deletedAt: string;
}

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

export interface LegacyDecryptedRecord {
  id: string;
  title: string;
  username: string;
  url: string;
  category: string;
  password: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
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
