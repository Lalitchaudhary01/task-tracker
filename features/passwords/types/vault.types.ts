import type { TotpEnrollmentSetupDTO } from './security.types';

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

export type PasswordVault = VaultSummaryDTO;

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
  totpEnabled: boolean;
  totpConfigured: boolean;
}

export type UnlockVaultResultDTO =
  | {
      totpRequired: true;
      enrollmentRequired: false;
      challengeExpiresAt: number;
    }
  | {
      totpRequired: false;
      enrollmentRequired: true;
      challengeExpiresAt: number;
      setup: TotpEnrollmentSetupDTO;
    };

export interface InitializeVaultResultDTO {
  vault: VaultSummaryDTO;
  enrollmentRequired: true;
  challengeExpiresAt: number;
  setup: TotpEnrollmentSetupDTO;
}

export interface CompleteVaultUnlockDTO {
  vaults: VaultSummaryDTO[];
  archivedVaults: VaultSummaryDTO[];
  expiresAt: number;
  inactivityMinutes: number;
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
