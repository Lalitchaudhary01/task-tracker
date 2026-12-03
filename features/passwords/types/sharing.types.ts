import type { VaultItemDTO, DecryptedVaultItem } from './item.types';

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
