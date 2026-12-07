import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { recordAuditLog } from '@/lib/audit';
import { measurePerf } from '@/lib/perf';
import { runAfterResponseSafely } from '@/lib/server-after';
import { AuthError, requireAuth } from '@/lib/rbac';
import { PREVIEWABLE_DOCUMENT_MIMES } from '@/features/drive-management/constants';
import { canUserReadEmployeeDocument } from '@/features/hr/lib/authorization';
import { readVerifiedEmployeeDocumentBytes } from '@/features/hr/services/employee-document.service';

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    const { id } = await context.params;
    const mode =
      request.nextUrl.searchParams.get('mode') === 'preview'
        ? 'preview'
        : 'download';
    const versionId = request.nextUrl.searchParams.get('versionId')?.trim() || null;

    const doc = await prisma.employeeDocument.findUnique({
      where: { id },
      select: {
        id: true,
        workspaceId: true,
        employeeId: true,
        category: true,
        title: true,
        originalFileName: true,
        mimeType: true,
        storageKey: true,
        storageProvider: true,
        checksum: true,
        currentVersion: true,
        visibility: true,
      },
    });

    if (!doc || doc.workspaceId !== user.workspaceId) {
      return NextResponse.json(
        { error: 'Employee document not found.' },
        { status: 404 }
      );
    }

    if (!canUserReadEmployeeDocument(user, doc)) {
      return NextResponse.json(
        { error: 'Forbidden: you are not authorized to access this employee document.' },
        { status: 403 }
      );
    }

    let resolvedStorageKey = doc.storageKey;
    let resolvedChecksum = doc.checksum;
    let resolvedMime = doc.mimeType;
    let resolvedFileName = doc.originalFileName;
    let resolvedVersionNumber = doc.currentVersion;

    if (versionId) {
      const version = await prisma.employeeDocumentVersion.findUnique({
        where: { id: versionId },
        select: {
          id: true,
          workspaceId: true,
          documentId: true,
          versionNumber: true,
          originalFileName: true,
          mimeType: true,
          storageKey: true,
          storageProvider: true,
          checksum: true,
        },
      });
      if (
        !version ||
        version.documentId !== doc.id ||
        version.workspaceId !== user.workspaceId
      ) {
        return NextResponse.json(
          { error: 'Employee document version not found.' },
          { status: 404 }
        );
      }
      resolvedStorageKey = version.storageKey;
      resolvedChecksum = version.checksum;
      resolvedMime = version.mimeType;
      resolvedFileName = version.originalFileName;
      resolvedVersionNumber = version.versionNumber;
    }

    if (doc.storageProvider !== 'LOCAL_PRIVATE' || !resolvedStorageKey) {
      return NextResponse.json(
        { error: 'Document is not stored in private server storage.' },
        { status: 422 }
      );
    }

    const fileBytes = await measurePerf(
      'api:hrDocumentDownload',
      () =>
        readVerifiedEmployeeDocumentBytes({
          storageKey: resolvedStorageKey,
          expectedChecksum: resolvedChecksum,
        }),
      'api',
      { route: '/api/hr/documents/[id]' }
    );

    const safeFileName = resolvedFileName.replace(/["\r\n]/g, '_');
    const disposition =
      mode === 'preview' && PREVIEWABLE_DOCUMENT_MIMES.has(resolvedMime)
        ? 'inline'
        : 'attachment';

    await runAfterResponseSafely('api:hrDocumentDownload:audit', () =>
      recordAuditLog({
        actor: user,
        action:
          mode === 'preview'
            ? 'EMPLOYEE_DOC_PREVIEWED'
            : 'EMPLOYEE_DOC_DOWNLOADED',
        targetType: 'EMPLOYEE_DOCUMENT',
        targetId: doc.id,
        targetLabel: `${doc.title} (v${resolvedVersionNumber})`,
        metadata: {
          employeeId: doc.employeeId,
          category: doc.category,
          versionNumber: resolvedVersionNumber,
          mode,
        },
      })
    );

    return new NextResponse(new Uint8Array(fileBytes), {
      status: 200,
      headers: {
        'Content-Type': resolvedMime,
        'Content-Disposition': `${disposition}; filename="${safeFileName}"`,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, no-store, max-age=0',
      },
    });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: 'Unable to retrieve employee document.' },
      { status: 500 }
    );
  }
}
