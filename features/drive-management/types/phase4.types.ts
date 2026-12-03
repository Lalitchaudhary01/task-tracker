import type {
  DriveEffectivePermissionDTO,
  DrivePermissionCapabilities,
  DrivePermissionSource,
  DrivePermissionStatus,
} from './phase3.types';

export type MatrixViewMode = 'employee' | 'client' | 'folder';

export type MatrixPermissionCapabilityKey =
  | 'VIEW'
  | 'UPLOAD'
  | 'EDIT'
  | 'DOWNLOAD'
  | 'DELETE'
  | 'SHARE';

export interface PermissionMatrixStatsDTO {
  totalEmployees: number;
  totalClientFolders: number;
  activePermissions: number;
  employeesWithAccess: number;
  expiringPermissions: number;
  restrictedFolders: number;
}

export interface PermissionMatrixEntryDTO {
  rowKey: string;
  assignmentId: string | null;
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
  directCapabilities: DrivePermissionCapabilities | null;
  inheritedCapabilities: DrivePermissionCapabilities | null;
  effectiveCapabilities: DrivePermissionCapabilities;
  source: DrivePermissionSource;
  status: DrivePermissionStatus | 'NONE';
  inheritedFromFolderId: string | null;
  inheritedFromPath: string | null;
  assignedByName: string | null;
  assignedAt: string | null;
  expiresAt: string | null;
  revokedAt: string | null;
  lastAccessedAt: string | null;
}

export interface PermissionMatrixFilterOptionsDTO {
  departments: Array<{ id: string; name: string }>;
  roles: string[];
  clients: Array<{ id: string; name: string; code: string }>;
  folders: Array<{ id: string; clientId: string; name: string; path: string; isSensitive: boolean }>;
  employees: Array<{
    id: string;
    name: string;
    email: string;
    departmentId: string;
    departmentName: string;
    systemRole: string;
  }>;
}

export interface PermissionMatrixResultDTO {
  stats: PermissionMatrixStatsDTO;
  entries: PermissionMatrixEntryDTO[];
  total: number;
  page: number;
  pageSize: number;
  filters: PermissionMatrixFilterOptionsDTO;
}

export interface PermissionDetailsDTO {
  entry: PermissionMatrixEntryDTO;
  clickedCapability: MatrixPermissionCapabilityKey | null;
  capabilityAllowed: boolean;
}

export interface TeamAccessStatsDTO {
  totalTeamMembers: number;
  membersWithAccess: number;
  membersWithoutAccess: number;
  activeAssignments: number;
  expiringSoon: number;
  recentlyRevoked: number;
}

export type TeamMemberAccessStatus =
  | 'ACTIVE'
  | 'EXPIRING_SOON'
  | 'NO_ACCESS'
  | 'REVOKED_ONLY';

export interface TeamAccessMemberRowDTO {
  userId: string;
  name: string;
  email: string;
  initials: string;
  avatarColor: string;
  roleTitle: string;
  systemRole: string;
  departmentId: string;
  departmentName: string;
  employeeStatus: 'ACTIVE' | 'INACTIVE';
  assignedClientsCount: number;
  assignedClientNames: string[];
  assignedFoldersCount: number;
  activePermissionsCount: number;
  expiringSoonCount: number;
  hasSensitiveAccess: boolean;
  hasBroadCapabilities: boolean;
  accessStatus: TeamMemberAccessStatus;
  lastActivityAt: string | null;
}

export interface TeamAccessAnalyticsDTO {
  topAssignedEmployees: Array<{
    userId: string;
    name: string;
    departmentName: string;
    assignedFoldersCount: number;
    label: string;
  }>;
  sensitiveFolderAccess: Array<{
    userId: string;
    name: string;
    departmentName: string;
    sensitiveFoldersCount: number;
  }>;
  expiringAccessEmployees: Array<{
    userId: string;
    name: string;
    expiringCount: number;
    earliestExpiry: string;
  }>;
  unassignedEmployees: Array<{
    userId: string;
    name: string;
    departmentName: string;
    systemRole: string;
  }>;
  broadFolders: Array<{
    folderId: string;
    clientId: string;
    clientName: string;
    folderPath: string;
    isSensitive: boolean;
    employeeCount: number;
    label: string;
  }>;
  broadCapabilityEmployees: Array<{
    userId: string;
    name: string;
    departmentName: string;
    canDeleteCount: number;
    canShareCount: number;
    label: string;
  }>;
}

export interface EmployeeAccessDetailsDTO {
  profile: {
    id: string;
    name: string;
    email: string;
    initials: string;
    avatarColor: string;
    departmentName: string;
    roleTitle: string;
    systemRole: string;
    status: 'ACTIVE' | 'INACTIVE';
  };
  assignedClients: Array<{
    clientId: string;
    clientName: string;
    clientCode: string;
    foldersCount: number;
    permissionsCount: number;
  }>;
  folderAccess: Array<{
    assignmentId: string | null;
    clientId: string;
    clientName: string;
    folderId: string;
    folderPath: string;
    isSensitive: boolean;
    directCapabilities: DrivePermissionCapabilities | null;
    inheritedCapabilities: DrivePermissionCapabilities | null;
    effective: DriveEffectivePermissionDTO;
    assignedByName: string | null;
    expiresAt: string | null;
    revokedAt: string | null;
    lastAccessedAt: string | null;
  }>;
  recentActivity: Array<{
    id: string;
    action: string;
    targetLabel: string;
    clientName: string | null;
    success: boolean;
    createdAt: string;
  }>;
}

export interface TeamAccessResultDTO {
  stats: TeamAccessStatsDTO;
  members: TeamAccessMemberRowDTO[];
  analytics: TeamAccessAnalyticsDTO;
  filterOptions: PermissionMatrixFilterOptionsDTO;
}

export type BulkOperationMode = 'SET' | 'GRANT' | 'REMOVE' | 'SET_EXPIRY' | 'REVOKE';

export interface BulkPreviewPairDTO {
  userId: string;
  userName: string;
  folderId: string;
  clientId: string;
  folderPath: string;
  currentCapabilities: DrivePermissionCapabilities | null;
  newCapabilities: DrivePermissionCapabilities | null;
  currentExpiry: string | null;
  newExpiry: string | null;
  changeSummary: 'EXPANDED' | 'REDUCED' | 'MODIFIED' | 'REVOKED' | 'UNCHANGED';
}

export interface BulkPermissionPreviewDTO {
  mode: BulkOperationMode;
  affectedEmployeesCount: number;
  affectedFoldersCount: number;
  totalPairs: number;
  expandCount: number;
  reduceCount: number;
  unchangedCount: number;
  pairs: BulkPreviewPairDTO[];
}

export interface BulkOperationPairResultDTO {
  userId: string;
  userName: string;
  folderId: string;
  folderPath: string;
  status: 'UPDATED' | 'REVOKED' | 'SKIPPED' | 'FAILED';
  message: string;
}

export interface BulkOperationExecutionResultDTO {
  mode: BulkOperationMode;
  succeededCount: number;
  skippedCount: number;
  failedCount: number;
  results: BulkOperationPairResultDTO[];
}
