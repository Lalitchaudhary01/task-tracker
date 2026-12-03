import { googleDriveFetchJson, type FetchLike } from './client';

export interface GoogleSharedDriveRaw {
  id: string;
  name: string;
  createdTime?: string;
  hidden?: boolean;
  restrictions?: {
    adminManagedRestrictions?: boolean;
    copyRequiresWriterPermission?: boolean;
    domainUsersOnly?: boolean;
    driveMembersOnly?: boolean;
  };
}

export async function listGoogleSharedDrives(input: {
  token: string;
  pageSize?: number;
  maxPages?: number;
  fetchImpl?: FetchLike;
}): Promise<GoogleSharedDriveRaw[]> {
  const drives: GoogleSharedDriveRaw[] = [];
  const pageSize = Math.min(100, Math.max(10, input.pageSize ?? 100));
  const maxPages = input.maxPages ?? 10;
  let pageToken: string | undefined;

  for (let page = 0; page < maxPages; page += 1) {
    const url = new URL('https://www.googleapis.com/drive/v3/drives');
    url.searchParams.set('pageSize', String(pageSize));
    url.searchParams.set(
      'fields',
      'nextPageToken,drives(id,name,createdTime,hidden,restrictions)'
    );
    if (pageToken) {
      url.searchParams.set('pageToken', pageToken);
    }

    const res = await googleDriveFetchJson<{
      drives?: GoogleSharedDriveRaw[];
      nextPageToken?: string;
    }>({
      token: input.token,
      url: url.toString(),
      fetchImpl: input.fetchImpl,
    });

    if (res.drives?.length) {
      drives.push(...res.drives);
    }
    if (!res.nextPageToken) break;
    pageToken = res.nextPageToken;
  }

  return drives;
}

export async function getGoogleSharedDriveDetails(input: {
  token: string;
  driveId: string;
  fetchImpl?: FetchLike;
}): Promise<GoogleSharedDriveRaw> {
  const url = new URL(
    `https://www.googleapis.com/drive/v3/drives/${encodeURIComponent(input.driveId)}`
  );
  url.searchParams.set('fields', 'id,name,createdTime,hidden,restrictions');
  return googleDriveFetchJson<GoogleSharedDriveRaw>({
    token: input.token,
    url: url.toString(),
    fetchImpl: input.fetchImpl,
  });
}
