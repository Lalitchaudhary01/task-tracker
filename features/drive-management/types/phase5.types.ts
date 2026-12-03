export type GoogleConnectionStatus =
  | 'NOT_CONNECTED'
  | 'CONNECTED'
  | 'SYNCING'
  | 'SYNC_FAILED'
  | 'TOKEN_EXPIRED'
  | 'CONFIGURATION_REQUIRED';

export type GoogleAuthMethod = 'NONE' | 'OAUTH' | 'SERVICE_ACCOUNT';

export type DocumentSyncStatus =
  | 'SYNCED'
  | 'PENDING'
  | 'SYNCING'
  | 'CONFLICT'
  | 'FAILED'
  | 'REMOTE_DELETED'
  | 'LOCAL_ONLY';

export type FolderMappingStatus = 'UNMAPPED' | 'MAPPED' | 'CONFLICT' | 'REMOTE_DELETED';

export type GooglePermissionRole =
  | 'reader'
  | 'commenter'
  | 'writer'
  | 'fileOrganizer'
  | 'organizer';

export type PermissionGoogleSyncStatus = 'NOT_SYNCED' | 'SYNCED' | 'FAILED' | 'PENDING';

export interface GoogleConnectionDetailsDTO {
  status: GoogleConnectionStatus;
  authMethod: GoogleAuthMethod;
  connected: boolean;
  configured: boolean;
  oauthConfigured: boolean;
  serviceAccountConfigured: boolean;
  missingEnvVars: string[];
  setupInstructions: string[];
  connectedEmail: string;
  connectedDisplayName: string;
  connectedAt: string | null;
  lastSyncedAt: string | null;
  lastHealthCheckAt: string | null;
  connectedSharedDrivesCount: number;
  lastError: string;
}

export interface GoogleSharedDriveItemDTO {
  id: string;
  name: string;
  googleDriveId: string | null;
  ownerName: string | null;
  memberCount: number;
  externalMemberCount: number;
  folderCount: number;
  fileCount: number;
  syncStatus: string;
  syncError: string;
  remoteCreatedAt: string | null;
  lastSyncedAt: string | null;
}

export interface GoogleDriveBrowserNodeDTO {
  id: string;
  name: string;
  mimeType: string;
  isFolder: boolean;
  sizeBytes: number;
  modifiedTime: string | null;
  createdTime: string | null;
  parents: string[];
  md5Checksum: string | null;
  driveId: string | null;
  mappedLocalFolderId: string | null;
  mappedLocalFolderPath: string | null;
  mappedLocalDocumentId: string | null;
  syncStatus: DocumentSyncStatus | null;
}

export interface GoogleDrivePermissionMemberDTO {
  permissionId: string;
  emailAddress: string | null;
  displayName: string | null;
  role: GooglePermissionRole;
  type: 'user' | 'group' | 'domain' | 'anyone';
  domain: string | null;
  isExternal: boolean;
  inherited: boolean;
  inheritedFrom: string | null;
  deleted: boolean;
  mappedUserId: string | null;
  mappedUserName: string | null;
}

export interface FolderMappingRowDTO {
  folderId: string;
  clientId: string;
  clientName: string;
  folderName: string;
  folderPath: string;
  googleFolderId: string | null;
  googleDriveId: string | null;
  mappingStatus: FolderMappingStatus;
  syncStatus: DocumentSyncStatus;
  lastSyncedAt: string | null;
  syncError: string;
}

export interface DocumentSyncRowDTO {
  documentId: string;
  clientId: string;
  clientName: string;
  folderId: string;
  folderPath: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  googleFileId: string | null;
  syncStatus: DocumentSyncStatus;
  syncError: string;
  localModifiedAt: string | null;
  remoteModifiedAt: string | null;
  lastSyncedAt: string | null;
}

export interface SyncDashboardSummaryDTO {
  mappedFoldersCount: number;
  mappedDocumentsCount: number;
  syncedCount: number;
  pendingCount: number;
  failedCount: number;
  conflictCount: number;
  remoteDeletedCount: number;
  lastSyncAt: string | null;
}

export interface SyncJobHistoryItemDTO {
  id: string;
  resourceType: string;
  resourceLabel: string;
  clientId: string | null;
  clientName: string | null;
  operation: string;
  direction: string;
  status: string;
  errorDetails: string;
  startedAt: string;
  finishedAt: string | null;
}

export interface PermissionDriftFindingDTO {
  id: string;
  findingType: string;
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  resourceType: string;
  resourceId: string | null;
  resourceLabel: string;
  description: string;
  recommendedAction: string;
  status: 'OPEN' | 'RESOLVED' | 'DISMISSED';
  detectedAt: string;
  resolvedAt: string | null;
}

export interface SharedDrivesDashboardDTO {
  connection: GoogleConnectionDetailsDTO;
  sharedDrives: GoogleSharedDriveItemDTO[];
  syncSummary: SyncDashboardSummaryDTO;
  syncHistory: SyncJobHistoryItemDTO[];
  folderMappings: FolderMappingRowDTO[];
  documentSyncRows: DocumentSyncRowDTO[];
  clients: Array<{
    id: string;
    name: string;
    code: string;
    googleSharedDriveId: string | null;
    googleRootFolderId: string | null;
    syncStatus: string;
  }>;
  openDriftCount: number;
}
