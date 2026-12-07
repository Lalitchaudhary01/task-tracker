import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { measurePerf } from '@/lib/perf';
import { runAfterResponseSafely } from '@/lib/server-after';
import { AuthError, requireAuth } from '@/lib/rbac';
import { PREVIEWABLE_DOCUMENT_MIMES } from '@/features/drive-management/constants';
import { recordDriveActivityLog } from '@/features/drive-management/lib/audit';
import { getValidWorkspaceGoogleToken } from '@/features/drive-management/lib/google-drive/auth';
import { downloadGoogleDriveFile } from '@/features/drive-management/lib/google-drive/files';
import { readPrivateDriveObject } from '@/features/drive-management/lib/storage';
import {
  assertDriveFolderAccess,
  touchFolderPermissionAccess,
} from '@/features/drive-management/services/authorization.service';

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    const { id } = await context.params;
    const mode = request.nextUrl.searchParams.get('mode') === 'preview' ? 'preview' : 'download';
    const versionId = request.nextUrl.searchParams.get('versionId')?.trim() || null;

    const doc = await prisma.driveDocument.findUnique({
      where: { id },
      select: {
        id: true,
        workspaceId: true,
        clientId: true,
        folderId: true,
        name: true,
        mimeType: true,
        storageKey: true,
        storageProvider: true,
        googleFileId: true,
      },
    });

    if (!doc || doc.workspaceId !== user.workspaceId) {
      return NextResponse.json({ error: 'Document not found.' }, { status: 404 });
    }

    const effectivePerm = await assertDriveFolderAccess(
      user,
      doc.folderId,
      mode === 'download' ? 'DOWNLOAD' : 'VIEW',
      user.workspaceId
    );

    await runAfterResponseSafely('api:driveDocDownload:audit', async () => {
      if (!user.isAdmin && user.roleName !== 'ADMIN') {
        await touchFolderPermissionAccess(user.id, effectivePerm, user.workspaceId);
      }
    });

    let resolvedStorageKey = doc.storageKey;
    let resolvedMime = doc.mimeType;

    if (versionId) {
      const version = await prisma.driveDocumentVersion.findUnique({
        where: { id: versionId },
      });
      if (!version || version.documentId !== doc.id || version.workspaceId !== user.workspaceId) {
        return NextResponse.json({ error: 'Document version not found.' }, { status: 404 });
      }
      resolvedStorageKey = version.storageKey;
      resolvedMime = version.mimeType;
    }

    let fileBytes: Buffer;
    if (doc.storageProvider === 'GOOGLE_DRIVE' && doc.googleFileId && !versionId) {
      fileBytes = await measurePerf(
        'api:driveGoogleDownload',
        async () => {
          const { accessToken } = await getValidWorkspaceGoogleToken(user.workspaceId);
          return downloadGoogleDriveFile({
            token: accessToken,
            fileId: doc.googleFileId!,
          });
        },
        'api',
        { route: '/api/drive/documents/[id]' }
      );
    } else if (doc.storageProvider === 'LOCAL_PRIVATE' && resolvedStorageKey) {
      fileBytes = await measurePerf(
        'api:driveLocalDownload',
        () => readPrivateDriveObject(resolvedStorageKey!),
        'api',
        { route: '/api/drive/documents/[id]' }
      );
    } else {
      return NextResponse.json(
        { error: 'Document file binary is not stored in an active private provider.' },
        { status: 422 }
      );
    }

    const safeName = doc.name.replace(/["\r\n]/g, '_');
    const disposition =
      mode === 'preview' && PREVIEWABLE_DOCUMENT_MIMES.has(resolvedMime)
        ? 'inline'
        : 'attachment';

    await runAfterResponseSafely('api:driveDocDownload:log', () =>
      recordDriveActivityLog({
        workspaceId: user.workspaceId,
        actorId: user.id,
        action: mode === 'download' ? 'DOCUMENT_DOWNLOADED' : 'DOCUMENT_PREVIEWED',
        clientId: doc.clientId,
        folderId: doc.folderId,
        documentId: doc.id,
        targetLabel: versionId ? `${doc.name} (version)` : doc.name,
      })
    );

    return new NextResponse(new Uint8Array(fileBytes), {
      status: 200,
      headers: {
        'Content-Type': resolvedMime,
        'Content-Disposition': `${disposition}; filename="${safeName}"`,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, no-store, max-age=0',
      },
    });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: 'Unable to retrieve document.' }, { status: 500 });
  }
}
