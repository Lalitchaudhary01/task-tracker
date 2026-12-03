export type DriveStorageProvider = 'NOT_CONNECTED' | 'LOCAL_PRIVATE' | 'GOOGLE_DRIVE';

export interface DriveStorageStatusDTO {
  configured: boolean;
  provider: DriveStorageProvider;
  label: string;
  notice: string;
}

export interface DriveEmployeeOptionDTO {
  id: string;
  name: string;
  email: string;
  roleTitle: string;
  departmentName: string;
  status: 'ACTIVE' | 'INACTIVE';
}

export interface DriveClientDTO {
  id: string;
  workspaceId: string;
  name: string;
  code: string;
  contactPerson: string;
  contactEmail: string;
  phone: string;
  businessType: string;
  notes: string;
  status: 'ACTIVE' | 'ARCHIVED';
  rootFolderId: string | null;
  assignedEmployeeId: string | null;
  assignedEmployeeName: string | null;
  assignedEmployeeEmail: string | null;
  folderCount: number;
  documentCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface DriveClientListResultDTO {
  clients: DriveClientDTO[];
  total: number;
  page: number;
  pageSize: number;
  summary: {
    totalClients: number;
    activeClients: number;
    archivedClients: number;
    totalFolders: number;
    totalDocuments: number;
  };
  employees: DriveEmployeeOptionDTO[];
}

export interface DriveFolderDTO {
  id: string;
  workspaceId: string;
  clientId: string;
  parentId: string | null;
  name: string;
  serviceName: string;
  path: string;
  isSensitive: boolean;
  isArchived: boolean;
  ownerId: string | null;
  ownerName: string | null;
  documentCount: number;
  childCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface DriveDocumentDTO {
  id: string;
  workspaceId: string;
  clientId: string;
  clientName: string;
  folderId: string;
  folderPath: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  storageProvider: string;
  isArchived: boolean;
  previewable: boolean;
  ownerId: string | null;
  ownerName: string | null;
  uploaderId: string | null;
  uploaderName: string | null;
  accessUrl: string;
  currentVersion?: number;
  description?: string;
  syncStatus?: string;
  googleFileId?: string | null;
  createdAt: string;
  updatedAt: string;
}
