import type { GoogleConnectionDetailsDTO } from './phase5.types';

export interface DriveSecurityPolicyDTO {
  allowExternalSharing: boolean;
  maxPermissionDurationDays: number | null;
  requireExpiryForSensitive: boolean;
  restrictDeleteCapability: boolean;
  restrictShareCapability: boolean;
  alertUnusualAccess: boolean;
  repeatedDeniedThreshold: number;
  updatedAt: string | null;
}

export interface SecurityFindingExtendedDTO {
  id: string;
  findingType: string;
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  resourceType: string;
  resourceId: string | null;
  resourceLabel: string;
  clientId: string | null;
  clientName: string | null;
  folderId: string | null;
  folderPath: string | null;
  affectedUserId: string | null;
  affectedUserName: string | null;
  googleResourceId: string | null;
  assignedToId: string | null;
  assignedToName: string | null;
  description: string;
  recommendedAction: string;
  investigationNotes: string;
  dismissReason: string;
  status: 'OPEN' | 'RESOLVED' | 'DISMISSED';
  detectedAt: string;
  resolvedAt: string | null;
  resolvedByName: string | null;
}

export interface SecurityCenterDataDTO {
  connection: GoogleConnectionDetailsDTO;
  summary: {
    totalFindings: number;
    criticalOpen: number;
    highOpen: number;
    mediumOpen: number;
    lowOpen: number;
    openCount: number;
    resolvedCount: number;
    dismissedCount: number;
  };
  riskDistribution: Array<{ label: string; count: number; severity: string }>;
  trendBuckets: Array<{ dateLabel: string; openedCount: number; resolvedCount: number }>;
  findings: SecurityFindingExtendedDTO[];
  recentSecurityEvents: Array<{
    id: string;
    action: string;
    actorName: string;
    targetLabel: string;
    success: boolean;
    createdAt: string;
  }>;
  policy: DriveSecurityPolicyDTO;
  admins: Array<{ id: string; name: string }>;
}

export interface DriveDocumentVersionDTO {
  id: string;
  versionNumber: number;
  sizeBytes: number;
  mimeType: string;
  checksumSha256: string;
  modifiedByName: string;
  createdAt: string;
  source: 'LOCAL_PRIVATE' | 'GOOGLE_DRIVE';
  downloadUrl: string;
}

export interface BulkDocumentOperationResultDTO {
  operation: 'MOVE' | 'ARCHIVE' | 'RESTORE' | 'DELETE' | 'UPDATE_METADATA';
  succeededCount: number;
  deniedCount: number;
  failedCount: number;
  results: Array<{
    documentId: string;
    name: string;
    status: 'OK' | 'DENIED' | 'FAILED';
    message: string;
  }>;
}

export type DriveReportKind =
  | 'EMPLOYEE_ACCESS'
  | 'CLIENT_FOLDER_ACCESS'
  | 'DOCUMENT_ACTIVITY'
  | 'PERMISSION_CHANGES'
  | 'ACCESS_REQUESTS'
  | 'GOOGLE_SYNC'
  | 'SECURITY_FINDINGS'
  | 'STORAGE_USAGE';

export interface DriveAnalyticsOverviewDTO {
  totalClients: number;
  totalFolders: number;
  totalDocuments: number;
  totalActivePermissions: number;
  employeesWithAccess: number;
  pendingAccessRequests: number;
  totalDownloads: number;
  totalUploads: number;
  googleSyncTotal: number;
  googleSyncSuccessCount: number;
  googleSyncFailedCount: number;
  googleSyncSuccessRate: number;
  totalStorageBytes: number;
  openSecurityFindings: number;
  mostActiveEmployees: Array<{ userId: string; name: string; eventCount: number }>;
  mostAccessedClients: Array<{ clientId: string; clientName: string; eventCount: number; storageBytes: number }>;
}

export interface DriveReportTableResultDTO {
  reportKind: DriveReportKind;
  title: string;
  description: string;
  generatedAt: string;
  headers: string[];
  rows: Array<Array<string | number>>;
  totalCount: number;
}
