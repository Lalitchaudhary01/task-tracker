import { googleDriveFetchJson, type FetchLike } from './client';

export const GOOGLE_FOLDER_MIME = 'application/vnd.google-apps.folder';

export interface GoogleDriveItemRaw {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  parents?: string[];
  driveId?: string;
  md5Checksum?: string;
  modifiedTime?: string;
  createdTime?: string;
  trashed?: boolean;
  capabilities?: {
    canEdit?: boolean;
    canDelete?: boolean;
    canShare?: boolean;
    canDownload?: boolean;
  };
}

function escapeDriveQueryLiteral(value: string): string {
  return value.replaceAll('\\', '\\\\').replaceAll("'", "\\'");
}

export async function listGoogleDriveItems(input: {
  token: string;
  driveId?: string;
  parentId?: string;
  search?: string;
  mimeCategory?: 'ALL' | 'FOLDER' | 'DOCUMENT' | 'IMAGE' | 'SPREADSHEET';
  includeTrashed?: boolean;
  pageSize?: number;
  maxPages?: number;
  fetchImpl?: FetchLike;
}): Promise<GoogleDriveItemRaw[]> {
  const items: GoogleDriveItemRaw[] = [];
  const pageSize = Math.min(200, Math.max(20, input.pageSize ?? 100));
  const maxPages = input.maxPages ?? 5;
  let pageToken: string | undefined;

  const queryClauses: string[] = [];
  if (!input.includeTrashed) {
    queryClauses.push('trashed = false');
  }
  if (input.parentId) {
    queryClauses.push(`'${escapeDriveQueryLiteral(input.parentId)}' in parents`);
  }
  if (input.search?.trim()) {
    queryClauses.push(`name contains '${escapeDriveQueryLiteral(input.search.trim())}'`);
  }
  if (input.mimeCategory === 'FOLDER') {
    queryClauses.push(`mimeType = '${GOOGLE_FOLDER_MIME}'`);
  } else if (input.mimeCategory === 'IMAGE') {
    queryClauses.push("mimeType contains 'image/'");
  } else if (input.mimeCategory === 'SPREADSHEET') {
    queryClauses.push(
      "(mimeType contains 'spreadsheet' or mimeType contains 'excel' or mimeType = 'text/csv')"
    );
  } else if (input.mimeCategory === 'DOCUMENT') {
    queryClauses.push(`mimeType != '${GOOGLE_FOLDER_MIME}'`);
  }

  for (let page = 0; page < maxPages; page += 1) {
    const url = new URL('https://www.googleapis.com/drive/v3/files');
    url.searchParams.set('supportsAllDrives', 'true');
    url.searchParams.set('includeItemsFromAllDrives', 'true');
    url.searchParams.set('pageSize', String(pageSize));
    url.searchParams.set(
      'fields',
      'nextPageToken,files(id,name,mimeType,size,parents,driveId,md5Checksum,modifiedTime,createdTime,trashed,capabilities)'
    );
    url.searchParams.set('orderBy', 'folder,name');

    if (input.driveId) {
      url.searchParams.set('corpora', 'drive');
      url.searchParams.set('driveId', input.driveId);
    }
    if (queryClauses.length > 0) {
      url.searchParams.set('q', queryClauses.join(' and '));
    }
    if (pageToken) {
      url.searchParams.set('pageToken', pageToken);
    }

    const res = await googleDriveFetchJson<{
      files?: GoogleDriveItemRaw[];
      nextPageToken?: string;
    }>({
      token: input.token,
      url: url.toString(),
      fetchImpl: input.fetchImpl,
    });

    if (res.files?.length) {
      items.push(...res.files);
    }
    if (!res.nextPageToken) break;
    pageToken = res.nextPageToken;
  }

  return items;
}

export async function getGoogleDriveFileMetadata(input: {
  token: string;
  fileId: string;
  fetchImpl?: FetchLike;
}): Promise<GoogleDriveItemRaw> {
  const url = new URL(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(input.fileId)}`
  );
  url.searchParams.set('supportsAllDrives', 'true');
  url.searchParams.set(
    'fields',
    'id,name,mimeType,size,parents,driveId,md5Checksum,modifiedTime,createdTime,trashed,capabilities'
  );
  return googleDriveFetchJson<GoogleDriveItemRaw>({
    token: input.token,
    url: url.toString(),
    fetchImpl: input.fetchImpl,
  });
}

export async function createGoogleDriveFolder(input: {
  token: string;
  name: string;
  parentId?: string;
  fetchImpl?: FetchLike;
}): Promise<GoogleDriveItemRaw> {
  const url = new URL('https://www.googleapis.com/drive/v3/files');
  url.searchParams.set('supportsAllDrives', 'true');
  url.searchParams.set(
    'fields',
    'id,name,mimeType,parents,driveId,modifiedTime,createdTime,trashed'
  );

  return googleDriveFetchJson<GoogleDriveItemRaw>({
    token: input.token,
    url: url.toString(),
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: input.name,
      mimeType: GOOGLE_FOLDER_MIME,
      ...(input.parentId ? { parents: [input.parentId] } : {}),
    }),
    fetchImpl: input.fetchImpl,
  });
}

export async function renameOrMoveGoogleDriveItem(input: {
  token: string;
  fileId: string;
  name?: string;
  addParents?: string[];
  removeParents?: string[];
  fetchImpl?: FetchLike;
}): Promise<GoogleDriveItemRaw> {
  const url = new URL(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(input.fileId)}`
  );
  url.searchParams.set('supportsAllDrives', 'true');
  url.searchParams.set(
    'fields',
    'id,name,mimeType,parents,driveId,modifiedTime,createdTime,trashed'
  );
  if (input.addParents?.length) {
    url.searchParams.set('addParents', input.addParents.join(','));
  }
  if (input.removeParents?.length) {
    url.searchParams.set('removeParents', input.removeParents.join(','));
  }

  return googleDriveFetchJson<GoogleDriveItemRaw>({
    token: input.token,
    url: url.toString(),
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input.name ? { name: input.name } : {}),
    fetchImpl: input.fetchImpl,
  });
}
