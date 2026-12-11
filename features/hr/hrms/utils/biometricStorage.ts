import { AuthError } from '@/lib/rbac';
import {
  deletePrivateDriveObject,
  getDriveStorageStatus,
  readPrivateDriveObject,
  writePrivateDriveObject,
} from '@/features/drive-management/lib/storage';

const MAX_SNAPSHOT_BYTES = 600_000;
const DATA_URL_RE = /^data:(image\/(?:jpeg|png));base64,([A-Za-z0-9+/=]+)$/;

export function isBiometricSnapshotStorageConfigured(
  env: Record<string, string | undefined> = process.env
): boolean {
  const status = getDriveStorageStatus(env);
  return status.provider === 'LOCAL_PRIVATE' && status.configured;
}

/**
 * Parses and validates JPEG/PNG magic bytes and size bounds from a data URL.
 */
export function parseAndValidateSnapshotDataUrl(dataUrl: string): {
  mimeType: 'image/jpeg' | 'image/png';
  buffer: Buffer;
} {
  const match = DATA_URL_RE.exec(dataUrl.trim());
  if (!match) {
    throw new AuthError(
      'Invalid biometric reference snapshot format. Expected base64 JPEG or PNG.',
      400
    );
  }

  const mimeType = match[1] as 'image/jpeg' | 'image/png';
  const buffer = Buffer.from(match[2], 'base64');

  if (buffer.byteLength === 0 || buffer.byteLength > MAX_SNAPSHOT_BYTES) {
    throw new AuthError(
      `Biometric snapshot size must be between 1 byte and ${MAX_SNAPSHOT_BYTES} bytes.`,
      400
    );
  }

  const isJpeg =
    buffer.byteLength >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff;
  const isPng =
    buffer.byteLength >= 4 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47;

  if ((mimeType === 'image/jpeg' && !isJpeg) || (mimeType === 'image/png' && !isPng)) {
    throw new AuthError(
      'Biometric snapshot binary signature does not match declared image MIME type.',
      400
    );
  }

  return { mimeType, buffer };
}

/**
 * Stores biometric reference snapshots inside `DRIVE_PRIVATE_STORAGE_DIR` (never in `public/` or PostgreSQL).
 */
export async function storeBiometricSnapshotPrivate(params: {
  workspaceId: string;
  userId: string;
  dataUrl: string;
  env?: Record<string, string | undefined>;
}): Promise<{
  storageKey: string;
  storageProvider: string;
  checksumSha256: string;
  mimeType: string;
  sizeBytes: number;
}> {
  if (!isBiometricSnapshotStorageConfigured(params.env)) {
    throw new AuthError(
      'Private biometric snapshot storage is not configured. Set DRIVE_PRIVATE_STORAGE_DIR on the server before storing face snapshots.',
      503
    );
  }

  const { mimeType, buffer } = parseAndValidateSnapshotDataUrl(params.dataUrl);
  const stored = await writePrivateDriveObject({
    workspaceId: params.workspaceId,
    clientId: `biometrics_${params.userId}`,
    buffer,
    env: params.env,
  });

  return {
    storageKey: stored.storageKey,
    storageProvider: stored.provider,
    checksumSha256: stored.checksumSha256,
    mimeType,
    sizeBytes: buffer.byteLength,
  };
}

export async function readBiometricSnapshotPrivate(
  storageKey: string,
  env?: Record<string, string | undefined>
): Promise<Buffer> {
  if (!storageKey) {
    throw new AuthError('Biometric snapshot reference not found.', 404);
  }
  return readPrivateDriveObject(storageKey, env);
}

export async function removeBiometricSnapshotPrivate(
  storageKey?: string | null,
  env?: Record<string, string | undefined>
): Promise<void> {
  if (!storageKey) return;
  await deletePrivateDriveObject(storageKey, env);
}
