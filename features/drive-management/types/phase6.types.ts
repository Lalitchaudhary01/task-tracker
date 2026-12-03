import type { DrivePermissionCapabilities } from './phase3.types';

export type DriveRequestStatus =
  | 'PENDING'
  | 'APPROVED'
  | 'REJECTED'
  | 'CANCELLED'
  | 'EXPIRED';

export type DriveActivityCategory =
  | 'ALL'
  | 'FILE_OPERATIONS'
  | 'PERMISSIONS'
  | 'ACCESS_REQUESTS'
  | 'GOOGLE_SYNC'
  | 'SECURITY';

export interface AccessRequestStatsDTO {
  totalRequests: number;
  pendingRequests: number;
  approvedRequests: number;
  rejectedRequests: number;
  cancelledRequests: number;
}

export interface AccessRequestItemDTO {
  id: string;
  requesterId: string;
  requesterName: string;
  requesterEmail: string;
  departmentId: string;
  departmentName: string;
  clientId: string;
  clientName: string;
  clientCode: string;
  folderId: string;
  folderPath: string;
  folderMappedToGoogle: boolean;
  requestedPermissions: DrivePermissionCapabilities;
  approvedPermissions: DrivePermissionCapabilities | null;
  requestedDurationDays: number | null;
  reason: string;
  status: DriveRequestStatus;
  reviewedByName: string | null;
  internalNote: string;
  googleSyncStatus: 'NOT_APPLICABLE' | 'SYNCED' | 'FAILED';
  googleSyncError: string;
  expiresAt: string | null;
  reviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
  existingPermissionSummary: DrivePermissionCapabilities | null;
}

export interface EmployeeRequestsPageDataDTO {
  requests: AccessRequestItemDTO[];
  clients: Array<{ id: string; name: string; code: string }>;
  folders: Array<{
    id: string;
    clientId: string;
    name: string;
    path: string;
    isSensitive: boolean;
  }>;
}

export interface AdminAccessRequestsDataDTO {
  stats: AccessRequestStatsDTO;
  requests: AccessRequestItemDTO[];
  filters: {
    employees: Array<{ id: string; name: string; departmentId: string }>;
    departments: Array<{ id: string; name: string }>;
    clients: Array<{ id: string; name: string; code: string }>;
    folders: Array<{ id: string; clientId: string; path: string }>;
  };
  googleConnected: boolean;
}

export interface DriveActivityLogStatsDTO {
  totalEvents: number;
  successfulActions: number;
  failedActions: number;
  accessDeniedEvents: number;
  permissionChanges: number;
}

export interface DriveActivityLogRowDTO {
  id: string;
  actorId: string | null;
  actorName: string;
  actorEmail: string;
  affectedUserName: string | null;
  action: string;
  category: Exclude<DriveActivityCategory, 'ALL'>;
  clientId: string | null;
  clientName: string | null;
  folderId: string | null;
  folderPath: string | null;
  documentId: string | null;
  documentName: string | null;
  targetLabel: string;
  ipAddress: string;
  userAgent: string;
  success: boolean;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface DriveActivityLogsPageDataDTO {
  stats: DriveActivityLogStatsDTO;
  logs: DriveActivityLogRowDTO[];
  total: number;
  page: number;
  pageSize: number;
  filters: {
    employees: Array<{ id: string; name: string }>;
    clients: Array<{ id: string; name: string; code: string }>;
    folders: Array<{ id: string; clientId: string; path: string }>;
    actions: string[];
  };
}
