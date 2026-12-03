import { headers } from 'next/headers';
import { prisma } from '@/lib/prisma';

export type DriveAuditAction =
  | 'DRIVE_OVERVIEW_VIEWED'
  | 'CLIENT_CREATED'
  | 'CLIENT_UPDATED'
  | 'CLIENT_ARCHIVED'
  | 'FOLDER_CREATED'
  | 'FOLDER_RENAMED'
  | 'FOLDER_MOVED'
  | 'FOLDER_VIEWED'
  | 'FOLDER_ACCESSED'
  | 'DOCUMENT_UPLOADED'
  | 'DOCUMENT_PREVIEWED'
  | 'DOCUMENT_DOWNLOADED'
  | 'DOCUMENT_RENAMED'
  | 'DOCUMENT_MOVED'
  | 'DOCUMENT_ARCHIVED'
  | 'DOCUMENT_DELETED'
  | 'PERMISSION_GRANTED'
  | 'PERMISSION_UPDATED'
  | 'PERMISSION_REVOKED'
  | 'PERMISSION_EXPIRED'
  | 'BULK_PERMISSION_ASSIGNED'
  | 'BULK_PERMISSION_UPDATED'
  | 'BULK_PERMISSION_REVOKED'
  | 'PERMISSION_EXPORTED'
  | 'ACCESS_DENIED'
  | 'UNAUTHORIZED_ACCESS_ATTEMPT'
  | 'ACCESS_REQUEST_SUBMITTED'
  | 'ACCESS_REQUEST_APPROVED'
  | 'ACCESS_REQUEST_REJECTED'
  | 'ACCESS_REQUEST_CANCELLED'
  | 'ACCESS_REQUEST_EXPIRED'
  | 'EXTERNAL_SHARING_CHANGED'
  | 'SHARED_DRIVE_UPDATED'
  | 'GOOGLE_SYNC_STARTED'
  | 'GOOGLE_SYNC_COMPLETED'
  | 'GOOGLE_SYNC_FAILED'
  | 'ACTIVITY_LOGS_EXPORTED'
  | 'SECURITY_SCAN_RUN'
  | 'SECURITY_REMEDIATED';

const FORBIDDEN_KEY_FRAGMENTS = [
  'token',
  'secret',
  'password',
  'privatekey',
  'private_key',
  'apikey',
  'api_key',
  'authorization',
  'cookie',
  'filebytes',
  'documentcontent',
  'rawcontent',
  'encryptionkey',
];

function isForbiddenKey(key: string): boolean {
  const normalized = key.toLowerCase().replace(/[-_]/g, '');
  return FORBIDDEN_KEY_FRAGMENTS.some((frag) =>
    normalized.includes(frag.replace(/[-_]/g, ''))
  );
}

function sanitizeStringValue(val: string): string {
  return val
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/=]+/gi, 'Bearer [REDACTED]')
    .replace(/ya29\.[A-Za-z0-9\-._~+/=]+/g, '[REDACTED_ACCESS_TOKEN]')
    .replace(/1\/\/[A-Za-z0-9\-._~+/=]+/g, '[REDACTED_REFRESH_TOKEN]')
    .replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, '[REDACTED_PRIVATE_KEY]');
}

function sanitizeValue(value: unknown, depth = 0): unknown {
  if (depth > 5) return '[TRUNCATED]';
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') return sanitizeStringValue(value);
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) {
    return value.slice(0, 50).map((item) => sanitizeValue(item, depth + 1));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (isForbiddenKey(k)) continue;
      out[k] = sanitizeValue(v, depth + 1);
    }
    return out;
  }
  return String(value);
}

export function sanitizeDriveMetadata(input?: Record<string, unknown>): Record<string, unknown> {
  if (!input) return {};
  return sanitizeValue(input, 0) as Record<string, unknown>;
}

/**
 * Append-only server audit event writer for Drive Management.
 * Automatically captures HTTP IP/User-Agent when available and strips secrets recursively.
 */
export async function recordDriveActivityLog(input: {
  workspaceId?: string;
  actorId?: string | null;
  action: DriveAuditAction;
  clientId?: string | null;
  folderId?: string | null;
  documentId?: string | null;
  targetLabel: string;
  success?: boolean;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  try {
    const hdrs = await headers().catch(() => null);
    const forwardedFor = hdrs?.get('x-forwarded-for') ?? '';
    const ipAddress = forwardedFor.split(',')[0]?.trim() || hdrs?.get('x-real-ip') || '';
    const userAgent = hdrs?.get('user-agent') ?? '';

    await prisma.driveActivityLog.create({
      data: {
        workspaceId: input.workspaceId ?? 'default',
        actorId: input.actorId ?? null,
        action: input.action,
        clientId: input.clientId ?? null,
        folderId: input.folderId ?? null,
        documentId: input.documentId ?? null,
        targetLabel: sanitizeStringValue(input.targetLabel),
        ipAddress: ipAddress.slice(0, 128),
        userAgent: userAgent.slice(0, 256),
        success: input.success ?? true,
        metadata: JSON.stringify(sanitizeDriveMetadata(input.metadata)),
      },
    });
  } catch (err) {
    console.error('[DriveAudit] Failed to record activity log:', err);
  }
}
