import { googleDriveFetchJson, googleDriveFetchRaw, type FetchLike } from './client';
import type { GoogleDriveItemRaw } from './folders';

export interface GoogleDriveChangeItemRaw {
  type?: string;
  changeType?: string;
  time?: string;
  removed?: boolean;
  fileId?: string;
  driveId?: string;
  file?: GoogleDriveItemRaw;
}

/**
 * Initiates a resumable Google Drive upload session and uploads bytes reliably
 * to either My Drive or Shared Drives (`supportsAllDrives=true`).
 */
export async function uploadGoogleDriveFile(input: {
  token: string;
  name: string;
  mimeType: string;
  bytes: Buffer;
  parentId?: string;
  fetchImpl?: FetchLike;
}): Promise<GoogleDriveItemRaw> {
  const initUrl = new URL('https://www.googleapis.com/upload/drive/v3/files');
  initUrl.searchParams.set('uploadType', 'resumable');
  initUrl.searchParams.set('supportsAllDrives', 'true');
  initUrl.searchParams.set(
    'fields',
    'id,name,mimeType,size,parents,driveId,md5Checksum,modifiedTime,createdTime,trashed'
  );

  const initRes = await googleDriveFetchRaw({
    token: input.token,
    url: initUrl.toString(),
    method: 'POST',
    headers: {
      'Content-Type': 'application/json; charset=UTF-8',
      'X-Upload-Content-Type': input.mimeType,
      'X-Upload-Content-Length': String(input.bytes.length),
    },
    body: JSON.stringify({
      name: input.name,
      ...(input.parentId ? { parents: [input.parentId] } : {}),
    }),
    fetchImpl: input.fetchImpl,
  });

  const sessionUri = initRes.headers.get('location');
  if (!sessionUri) {
    throw new Error('Google Drive resumable upload session did not return a Location URI.');
  }

  return googleDriveFetchJson<GoogleDriveItemRaw>({
    token: input.token,
    url: sessionUri,
    method: 'PUT',
    headers: {
      'Content-Type': input.mimeType,
      'Content-Length': String(input.bytes.length),
    },
    body: new Uint8Array(input.bytes),
    fetchImpl: input.fetchImpl,
  });
}

export async function downloadGoogleDriveFile(input: {
  token: string;
  fileId: string;
  fetchImpl?: FetchLike;
}): Promise<Buffer> {
  const url = new URL(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(input.fileId)}`
  );
  url.searchParams.set('alt', 'media');
  url.searchParams.set('supportsAllDrives', 'true');

  const res = await googleDriveFetchRaw({
    token: input.token,
    url: url.toString(),
    fetchImpl: input.fetchImpl,
  });

  const arrBuf = await res.arrayBuffer();
  return Buffer.from(arrBuf);
}

export async function deleteGoogleDriveFile(input: {
  token: string;
  fileId: string;
  fetchImpl?: FetchLike;
}): Promise<void> {
  const url = new URL(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(input.fileId)}`
  );
  url.searchParams.set('supportsAllDrives', 'true');

  await googleDriveFetchRaw({
    token: input.token,
    url: url.toString(),
    method: 'DELETE',
    fetchImpl: input.fetchImpl,
  });
}

export async function fetchGoogleDriveStartPageToken(input: {
  token: string;
  driveId?: string;
  fetchImpl?: FetchLike;
}): Promise<string> {
  const url = new URL('https://www.googleapis.com/drive/v3/changes/startPageToken');
  url.searchParams.set('supportsAllDrives', 'true');
  if (input.driveId) {
    url.searchParams.set('driveId', input.driveId);
  }
  const res = await googleDriveFetchJson<{ startPageToken: string }>({
    token: input.token,
    url: url.toString(),
    fetchImpl: input.fetchImpl,
  });
  return res.startPageToken;
}

export async function listGoogleDriveChanges(input: {
  token: string;
  pageToken: string;
  driveId?: string;
  maxPages?: number;
  fetchImpl?: FetchLike;
}): Promise<{ changes: GoogleDriveChangeItemRaw[]; newStartPageToken: string }> {
  const changes: GoogleDriveChangeItemRaw[] = [];
  let cursor = input.pageToken;
  let newStartPageToken = input.pageToken;
  const maxPages = input.maxPages ?? 10;

  for (let i = 0; i < maxPages; i += 1) {
    const url = new URL('https://www.googleapis.com/drive/v3/changes');
    url.searchParams.set('pageToken', cursor);
    url.searchParams.set('supportsAllDrives', 'true');
    url.searchParams.set('includeItemsFromAllDrives', 'true');
    url.searchParams.set('includeRemoved', 'true');
    url.searchParams.set(
      'fields',
      'nextPageToken,newStartPageToken,changes(type,changeType,time,removed,fileId,driveId,file(id,name,mimeType,size,parents,driveId,md5Checksum,modifiedTime,createdTime,trashed))'
    );
    if (input.driveId) {
      url.searchParams.set('driveId', input.driveId);
    }

    const res = await googleDriveFetchJson<{
      changes?: GoogleDriveChangeItemRaw[];
      nextPageToken?: string;
      newStartPageToken?: string;
    }>({
      token: input.token,
      url: url.toString(),
      fetchImpl: input.fetchImpl,
    });

    if (res.changes?.length) {
      changes.push(...res.changes);
    }
    if (res.newStartPageToken) {
      newStartPageToken = res.newStartPageToken;
      break;
    }
    if (!res.nextPageToken) break;
    cursor = res.nextPageToken;
  }

  return { changes, newStartPageToken };
}
