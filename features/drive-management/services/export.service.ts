import { buildCsvDocument } from '../utils/csv-export';
import type { PermissionMatrixEntryDTO, TeamAccessMemberRowDTO } from '../types';

export function buildPermissionMatrixCsv(entries: PermissionMatrixEntryDTO[]): string {
  const headers = [
    'Employee Name',
    'Email',
    'Department',
    'Role',
    'Client Name',
    'Client Code',
    'Folder Path',
    'Sensitive Folder',
    'View',
    'Upload',
    'Edit',
    'Download',
    'Delete',
    'Share',
    'Permission Source',
    'Status',
    'Inherited From Path',
    'Assigned By',
    'Expires At',
    'Last Accessed At',
  ];

  const rows = entries.map((entry) => [
    entry.userName,
    entry.userEmail,
    entry.departmentName,
    entry.userSystemRole,
    entry.clientName,
    entry.clientCode,
    entry.folderPath,
    entry.isSensitiveFolder ? 'Yes' : 'No',
    entry.effectiveCapabilities.canView ? 'Yes' : 'No',
    entry.effectiveCapabilities.canUpload ? 'Yes' : 'No',
    entry.effectiveCapabilities.canEdit ? 'Yes' : 'No',
    entry.effectiveCapabilities.canDownload ? 'Yes' : 'No',
    entry.effectiveCapabilities.canDelete ? 'Yes' : 'No',
    entry.effectiveCapabilities.canShare ? 'Yes' : 'No',
    entry.source,
    entry.status,
    entry.inheritedFromPath ?? '',
    entry.assignedByName ?? '',
    entry.expiresAt ?? '',
    entry.lastAccessedAt ?? '',
  ]);

  return buildCsvDocument(headers, rows);
}

export function buildTeamAccessCsv(members: TeamAccessMemberRowDTO[]): string {
  const headers = [
    'Employee Name',
    'Email',
    'Department',
    'Role Title',
    'System Role',
    'Employee Status',
    'Access Status',
    'Assigned Clients Count',
    'Assigned Clients',
    'Assigned Folders Count',
    'Active Grants Count',
    'Expiring Soon Count',
    'Has Sensitive Access',
    'Has Broad Capabilities',
    'Last Activity At',
  ];

  const rows = members.map((member) => [
    member.name,
    member.email,
    member.departmentName,
    member.roleTitle,
    member.systemRole,
    member.employeeStatus,
    member.accessStatus,
    member.assignedClientsCount,
    member.assignedClientNames.join('; '),
    member.assignedFoldersCount,
    member.activePermissionsCount,
    member.expiringSoonCount,
    member.hasSensitiveAccess ? 'Yes' : 'No',
    member.hasBroadCapabilities ? 'Yes' : 'No',
    member.lastActivityAt ?? '',
  ]);

  return buildCsvDocument(headers, rows);
}
