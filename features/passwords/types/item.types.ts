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

export type VaultItem = DecryptedVaultItem;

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
