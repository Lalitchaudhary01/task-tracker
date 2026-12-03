import type { DriveClientDTO, DriveDocumentDTO, DriveFolderDTO } from './phase2.types';

export type DrivePermissionStatus = 'ACTIVE' | 'EXPIRED' | 'REVOKED';

export type DrivePermissionSource = 'NONE' | 'DIRECT' | 'EXPLICIT_OVERRIDE' | 'INHERITED';

export interface DrivePermissionCapabilities {
  canView: boolean;
  canUpload: boolean;
  canEdit: boolean;
  canDownload: boolean;
  canDelete: boolean;
  canShare: boolean;
}

export interface DriveEffectivePermissionDTO extends DrivePermissionCapabilities {
  folderId: string;
  source: DrivePermissionSource;
  status: DrivePermissionStatus | 'NONE';
  inheritedFromFolderId: string | null;
  inheritedFromPath: string | null;
  isOverride: boolean;
  inheritChildren: boolean;
  expiresAt: string | null;
}

export interface DriveAccessAssignmentDTO {
  id: string;
  workspaceId: string;
  userId: string;
  userName: string;
  userEmail: string;
  userRoleTitle: string;
  userSystemRole: string;
  departmentId: string;
  departmentName: string;
  clientId: string;
  clientName: string;
  clientCode: string;
  folderId: string;
  folderName: string;
  folderPath: string;
  isSensitiveFolder: boolean;
  capabilities: DrivePermissionCapabilities;
  inheritChildren: boolean;
  isOverride: boolean;
  status: DrivePermissionStatus;
  assignedById: string | null;
  assignedByName: string | null;
  expiresAt: string | null;
  revokedAt: string | null;
  lastAccessedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DriveAccessEmployeeDTO {
  id: string;
  name: string;
  email: string;
  roleTitle: string;
  systemRole: string;
  departmentId: string;
  departmentName: string;
  status: 'ACTIVE' | 'INACTIVE';
}

export interface DrivePermissionHistoryItemDTO {
  id: string;
  action: string;
  actorName: string;
  clientName: string | null;
  targetLabel: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface DriveAccessManagementMetricsDTO {
  totalEmployees: number;
  employeesWithAccess: number;
  totalActivePermissions: number;
  pendingAccessAssignments: number;
  expiringPermissions: number;
  revokedPermissions: number;
}

export interface DriveAccessManagementDataDTO {
  metrics: DriveAccessManagementMetricsDTO;
  assignments: DriveAccessAssignmentDTO[];
  employees: DriveAccessEmployeeDTO[];
  clients: Array<Pick<DriveClientDTO, 'id' | 'name' | 'code' | 'status' | 'rootFolderId'>>;
  folders: DriveFolderDTO[];
  departments: Array<{ id: string; name: string }>;
  roles: string[];
  recentHistory: DrivePermissionHistoryItemDTO[];
}

export interface DrivePermissionMatrixRowDTO {
  assignmentId: string | null;
  userId: string;
  userName: string;
  userEmail: string;
  departmentName: string;
  userSystemRole: string;
  clientId: string;
  clientName: string;
  folderId: string;
  folderName: string;
  folderPath: string;
  isSensitiveFolder: boolean;
  directCapabilities: DrivePermissionCapabilities | null;
  inheritedCapabilities: DrivePermissionCapabilities | null;
  effectiveCapabilities: DrivePermissionCapabilities;
  source: DrivePermissionSource;
  assignedByName: string | null;
  expiresAt: string | null;
  status: DrivePermissionStatus;
}

export interface MyDriveFolderNodeDTO extends DriveFolderDTO {
  effectivePermission: DriveEffectivePermissionDTO;
}

export interface MyDriveWorkspaceDataDTO {
  clients: Array<{
    id: string;
    name: string;
    code: string;
    businessType: string;
    folderCount: number;
  }>;
  folders: MyDriveFolderNodeDTO[];
  documents: DriveDocumentDTO[];
}
