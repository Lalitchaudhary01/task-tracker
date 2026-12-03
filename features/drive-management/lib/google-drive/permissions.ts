import { googleDriveFetchJson, googleDriveFetchRaw, type FetchLike } from './client';
import type { DrivePermissionCapabilities, GooglePermissionRole } from '../../types';

export interface GoogleDrivePermissionRaw {
  id: string;
  type: 'user' | 'group' | 'domain' | 'anyone';
  role: GooglePermissionRole;
  emailAddress?: string;
  displayName?: string;
  domain?: string;
  deleted?: boolean;
  permissionDetails?: Array<{
    permissionType?: string;
    role?: GooglePermissionRole;
    inheritedFrom?: string;
    inherited?: boolean;
  }>;
}

export interface GooglePermissionMappingResult {
  role: GooglePermissionRole | null;
  requiresDownloadRestriction: boolean;
  requiresLocalDeleteEnforcement: boolean;
  requiresLocalShareEnforcement: boolean;
  notes: string[];
}

/**
 * Explicitly documents and translates ArthoVista 6-capability folder permissions
 * into Google Drive API permission roles without silently broadening privileges.
 * Never assigns `organizer` (Shared Drive Manager) automatically.
 */
export function deriveGooglePermissionMapping(
  capabilities: DrivePermissionCapabilities
): GooglePermissionMappingResult {
  if (!capabilities.canView) {
    return {
      role: null,
      requiresDownloadRestriction: false,
      requiresLocalDeleteEnforcement: false,
      requiresLocalShareEnforcement: false,
      notes: ['No VIEW capability; Google Drive access must be removed.'],
    };
  }

  const notes: string[] = [];
  let role: GooglePermissionRole = 'reader';

  // UPLOAD or EDIT requires writer access on Google Drive
  if (capabilities.canUpload || capabilities.canEdit) {
    role = 'writer';
  }

  // Folder/subtree reorganization/trash on Shared Drives requires fileOrganizer when authorized
  if (capabilities.canDelete && (capabilities.canUpload || capabilities.canEdit)) {
    role = 'fileOrganizer';
    notes.push(
      'Mapped DELETE + WRITE to Shared Drive `fileOrganizer` (never `organizer` manager).'
    );
  } else if (capabilities.canDelete) {
    notes.push(
      'DELETE without WRITE/UPLOAD stays `reader` remotely to prevent accidental privilege broadening.'
    );
  }

  const requiresDownloadRestriction = !capabilities.canDownload;
  if (requiresDownloadRestriction) {
    notes.push(
      'ArthoVista denies DOWNLOAD; Google `copyRequiresWriterPermission` protects viewers while writer/fileOrganizer edit grants remain gated via ArthoVista.'
    );
  }

  const requiresLocalDeleteEnforcement = !capabilities.canDelete && role !== 'reader';
  const requiresLocalShareEnforcement = !capabilities.canShare;
  if (requiresLocalShareEnforcement && role !== 'reader') {
    notes.push(
      'ArthoVista denies SHARE; enforce Workspace `writersCanShare=false` or Shared Drive sharing restrictions.'
    );
  }

  return {
    role,
    requiresDownloadRestriction,
    requiresLocalDeleteEnforcement,
    requiresLocalShareEnforcement,
    notes,
  };
}

export function classifyGoogleMemberDomain(
  emailAddress: string | null | undefined,
  internalDomains: string[]
): boolean {
  if (!emailAddress) return true;
  const domain = emailAddress.split('@')[1]?.toLowerCase() ?? '';
  if (!domain) return true;
  if (internalDomains.length === 0) return false;
  return !internalDomains.some((d) => d.toLowerCase() === domain);
}

export async function listGoogleDrivePermissions(input: {
  token: string;
  fileId: string;
  fetchImpl?: FetchLike;
}): Promise<GoogleDrivePermissionRaw[]> {
  const url = new URL(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(input.fileId)}/permissions`
  );
  url.searchParams.set('supportsAllDrives', 'true');
  url.searchParams.set(
    'fields',
    'permissions(id,type,role,emailAddress,displayName,domain,deleted,permissionDetails(permissionType,role,inheritedFrom,inherited))'
  );

  const res = await googleDriveFetchJson<{ permissions?: GoogleDrivePermissionRaw[] }>({
    token: input.token,
    url: url.toString(),
    fetchImpl: input.fetchImpl,
  });

  return res.permissions ?? [];
}

export async function createGoogleDrivePermission(input: {
  token: string;
  fileId: string;
  emailAddress: string;
  role: GooglePermissionRole;
  sendNotificationEmail?: boolean;
  fetchImpl?: FetchLike;
}): Promise<GoogleDrivePermissionRaw> {
  const url = new URL(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(input.fileId)}/permissions`
  );
  url.searchParams.set('supportsAllDrives', 'true');
  url.searchParams.set(
    'sendNotificationEmail',
    input.sendNotificationEmail ? 'true' : 'false'
  );
  url.searchParams.set(
    'fields',
    'id,type,role,emailAddress,displayName,domain,deleted,permissionDetails'
  );

  return googleDriveFetchJson<GoogleDrivePermissionRaw>({
    token: input.token,
    url: url.toString(),
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      type: 'user',
      role: input.role,
      emailAddress: input.emailAddress,
    }),
    fetchImpl: input.fetchImpl,
  });
}

export async function updateGoogleDrivePermission(input: {
  token: string;
  fileId: string;
  permissionId: string;
  role: GooglePermissionRole;
  fetchImpl?: FetchLike;
}): Promise<GoogleDrivePermissionRaw> {
  const url = new URL(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
      input.fileId
    )}/permissions/${encodeURIComponent(input.permissionId)}`
  );
  url.searchParams.set('supportsAllDrives', 'true');
  url.searchParams.set(
    'fields',
    'id,type,role,emailAddress,displayName,domain,deleted,permissionDetails'
  );

  return googleDriveFetchJson<GoogleDrivePermissionRaw>({
    token: input.token,
    url: url.toString(),
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ role: input.role }),
    fetchImpl: input.fetchImpl,
  });
}

export async function deleteGoogleDrivePermission(input: {
  token: string;
  fileId: string;
  permissionId: string;
  fetchImpl?: FetchLike;
}): Promise<void> {
  const url = new URL(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
      input.fileId
    )}/permissions/${encodeURIComponent(input.permissionId)}`
  );
  url.searchParams.set('supportsAllDrives', 'true');

  await googleDriveFetchRaw({
    token: input.token,
    url: url.toString(),
    method: 'DELETE',
    fetchImpl: input.fetchImpl,
  });
}
