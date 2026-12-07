export type DriveIntegrationMode = 'NOT_CONNECTED' | 'SERVICE_ACCOUNT' | 'OAUTH';

export interface DriveIntegrationStatusDTO {
  connected: boolean;
  mode: DriveIntegrationMode;
  providerLabel: string;
  notice: string;
}

export interface DriveOverviewMetricsDTO {
  totalClients: number;
  totalFolders: number;
  totalDocuments: number;
  connectedSharedDrives: number;
  employeesWithAccess: number;
  pendingAccessRequests: number;
}

export interface DriveRecentActivityDTO {
  id: string;
  action: string;
  actorName: string;
  actorEmail: string;
  clientName: string | null;
  targetLabel: string;
  success: boolean;
  createdAt: string;
}

export interface DriveSecurityWarningDTO {
  id: string;
  findingType: string;
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  resourceLabel: string;
  description: string;
  recommendedAction: string;
  detectedAt: string;
  source: 'INTEGRATION' | 'AUDIT_FINDING';
}

export interface DriveFolderAccessSummaryDTO {
  folderId: string;
  folderName: string;
  path: string;
  clientName: string;
  isSensitive: boolean;
  assignedEmployeesCount: number;
  expiringSoonCount: number;
  documentCount: number;
}

export interface DriveOverviewDataDTO {
  workspaceId: string;
  generatedAt: string;
  integration: DriveIntegrationStatusDTO;
  metrics: DriveOverviewMetricsDTO;
  recentFileActivity: DriveRecentActivityDTO[];
  recentPermissionChanges: DriveRecentActivityDTO[];
  securityWarnings: DriveSecurityWarningDTO[];
  folderAccessSummary: DriveFolderAccessSummaryDTO[];
}

export type DrivePermissionKey =
  | 'drive.portal.view'
  | 'drive.clients.manage'
  | 'drive.access.manage'
  | 'drive.requests.review'
  | 'drive.shared_drives.manage'
  | 'drive.security.view';

export interface DrivePortalAccessContextDTO {
  userId: string;
  userName: string;
  userEmail: string;
  userInitials: string;
  avatarColor: string;
  systemRole: string;
  isMainAdmin: boolean;
  workspaceId: string;
  workspaceName: string;
  grantedPermissions: DrivePermissionKey[];
  canViewPortal: boolean;
  canManageClients: boolean;
  canManageAccess: boolean;
  canReviewRequests: boolean;
  canManageSharedDrives: boolean;
  canViewSecurity: boolean;
}
