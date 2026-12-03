'use server';

import path from 'node:path';
import { prisma } from '@/lib/prisma';
import { getActionErrorMessage, requireAdmin, requireAuth } from '@/lib/rbac';
import type { ActionResult } from '@/types';
import { PREVIEWABLE_DOCUMENT_MIMES } from '../constants';
import { recordDriveActivityLog } from '../lib/audit';
import {
  deletePrivateDriveObject,
  getDriveStorageStatus,
  validateUploadFileMetadata,
  writePrivateDriveObject,
} from '../lib/storage';
import {
  archiveDocumentSchema,
  deleteDocumentSchema,
  listFolderDocumentsSchema,
  moveDocumentSchema,
  renameDocumentSchema,
} from '../schemas';
import { assertDriveFolderAccess } from '../services/authorization.service';
import type { DriveDocumentDTO } from '../types';

const WORKSPACE_ID = 'default';

function mapDocumentRow(row: {
  id: string;
  workspaceId: string;
  clientId: string;
  client: { name: string };
  folderId: string;
  folder: { path: string };
  name: string;
  mimeType: string;
  sizeBytes: number;
  storageProvider: string;
  isArchived: boolean;
  ownerId: string | null;
  owner: { name: string } | null;
  uploaderId: string | null;
  uploader: { name: string } | null;
  createdAt: Date;
  updatedAt: Date;
}): DriveDocumentDTO {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    clientId: row.clientId,
    clientName: row.client.name,
    folderId: row.folderId,
    folderPath: row.folder.path,
    name: row.name,
    mimeType: row.mimeType,
    sizeBytes: row.sizeBytes,
    storageProvider: row.storageProvider,
    isArchived: row.isArchived,
    previewable: PREVIEWABLE_DOCUMENT_MIMES.has(row.mimeType),
    ownerId: row.ownerId,
    ownerName: row.owner?.name ?? null,
    uploaderId: row.uploaderId,
    uploaderName: row.uploader?.name ?? null,
    accessUrl: `/api/drive/documents/${row.id}`,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listFolderDocumentsAction(
  rawInput: unknown
): Promise<ActionResult<{ documents: DriveDocumentDTO[] }>> {
  try {
    const user = await requireAuth();
    const parsed = listFolderDocumentsSchema.safeParse(rawInput);
    if (!parsed.success) {
      return { ok: false, error: 'Invalid document filter parameters.' };
    }

    const { clientId, folderId, search, fileType, dateRange, includeArchived } = parsed.data;
    if (folderId) {
      await assertDriveFolderAccess(user, folderId, 'VIEW', WORKSPACE_ID);
    } else {
      await requireAdmin();
    }

    const where: Record<string, unknown> = {
      workspaceId: WORKSPACE_ID,
      clientId,
      ...(folderId ? { folderId } : {}),
      ...(includeArchived ? {} : { isArchived: false }),
    };

    if (search) {
      where.name = { contains: search, mode: 'insensitive' };
    }

    if (fileType === 'pdf') {
      where.mimeType = 'application/pdf';
    } else if (fileType === 'word') {
      where.mimeType = {
        in: [
          'application/msword',
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        ],
      };
    } else if (fileType === 'excel') {
      where.mimeType = {
        in: [
          'application/vnd.ms-excel',
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        ],
      };
    } else if (fileType === 'image') {
      where.mimeType = { startsWith: 'image/' };
    }

    if (dateRange !== 'all') {
      const days = dateRange === '7d' ? 7 : dateRange === '30d' ? 30 : 90;
      const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
      where.createdAt = { gte: cutoff };
    }

    const rows = await prisma.driveDocument.findMany({
      where,
      include: {
        client: { select: { name: true } },
        folder: { select: { path: true } },
        owner: { select: { name: true } },
        uploader: { select: { name: true } },
      },
      orderBy: { updatedAt: 'desc' },
      take: 200,
    });

    return { ok: true, data: { documents: rows.map(mapDocumentRow) } };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to load documents.'),
    };
  }
}

export async function uploadDriveDocumentAction(
  formData: FormData
): Promise<ActionResult<{ document: DriveDocumentDTO }>> {
  let writtenStorageKey = '';
  try {
    const user = await requireAuth();
    const folderId = String(formData.get('folderId') ?? '').trim();
    const clientId = String(formData.get('clientId') ?? '').trim();
    const fileEntry = formData.get('file');

    if (!folderId || !clientId) {
      return { ok: false, error: 'Client and target folder are required.' };
    }
    if (!(fileEntry instanceof File)) {
      return { ok: false, error: 'Please select a document file to upload.' };
    }

    await assertDriveFolderAccess(user, folderId, 'UPLOAD', WORKSPACE_ID);

    const folder = await prisma.driveFolder.findUnique({
      where: { id: folderId },
      select: { id: true, clientId: true, workspaceId: true, path: true, isArchived: true },
    });
    if (!folder || folder.workspaceId !== WORKSPACE_ID || folder.clientId !== clientId) {
      return { ok: false, error: 'Target folder does not belong to the selected client.' };
    }
    if (folder.isArchived) {
      return { ok: false, error: 'Cannot upload documents into an archived folder.' };
    }

    const storageStatus = getDriveStorageStatus();
    if (!storageStatus.configured) {
      return { ok: false, error: storageStatus.notice };
    }
    if (storageStatus.provider !== 'LOCAL_PRIVATE') {
      return {
        ok: false,
        error:
          'Google Drive remote upload adapter completes in Phase 5. Configure DRIVE_PRIVATE_STORAGE_DIR for local private vault uploads.',
      };
    }

    const validated = validateUploadFileMetadata({
      fileName: fileEntry.name,
      declaredMimeType: fileEntry.type,
      sizeBytes: fileEntry.size,
    });
    if (!validated.ok) {
      return { ok: false, error: validated.error };
    }

    const buffer = new Uint8Array(await fileEntry.arrayBuffer());
    const stored = await writePrivateDriveObject({
      workspaceId: WORKSPACE_ID,
      clientId,
      buffer,
    });
    writtenStorageKey = stored.storageKey;

    const created = await prisma.driveDocument.create({
      data: {
        workspaceId: WORKSPACE_ID,
        clientId,
        folderId,
        name: validated.cleanFileName,
        mimeType: validated.canonicalMime,
        sizeBytes: buffer.byteLength,
        storageKey: stored.storageKey,
        storageProvider: stored.provider,
        checksumSha256: stored.checksumSha256,
        ownerId: user.id,
        uploaderId: user.id,
      },
      include: {
        client: { select: { name: true } },
        folder: { select: { path: true } },
        owner: { select: { name: true } },
        uploader: { select: { name: true } },
      },
    });

    await recordDriveActivityLog({
      workspaceId: WORKSPACE_ID,
      actorId: user.id,
      action: 'DOCUMENT_UPLOADED',
      clientId,
      folderId,
      documentId: created.id,
      targetLabel: `${folder.path}/${created.name}`,
      metadata: {
        sizeBytes: created.sizeBytes,
        mimeType: created.mimeType,
        storageProvider: created.storageProvider,
      },
    });

    return { ok: true, data: { document: mapDocumentRow(created) } };
  } catch (err) {
    if (writtenStorageKey) {
      await deletePrivateDriveObject(writtenStorageKey);
    }
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to upload document.'),
    };
  }
}

export async function renameDriveDocumentAction(
  rawInput: unknown
): Promise<ActionResult<{ document: DriveDocumentDTO }>> {
  try {
    const user = await requireAuth();
    const parsed = renameDocumentSchema.safeParse(rawInput);
    if (!parsed.success) {
      return { ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid document name.' };
    }

    const doc = await prisma.driveDocument.findUnique({
      where: { id: parsed.data.documentId },
    });
    if (!doc || doc.workspaceId !== WORKSPACE_ID) {
      return { ok: false, error: 'Document not found.' };
    }

    await assertDriveFolderAccess(user, doc.folderId, 'EDIT', WORKSPACE_ID);

    // Keep original file extension if user omits it during rename
    const origExt = path.extname(doc.name);
    const nextExt = path.extname(parsed.data.name);
    const finalName =
      origExt && !nextExt ? `${parsed.data.name}${origExt}` : parsed.data.name;

    const updated = await prisma.driveDocument.update({
      where: { id: doc.id },
      data: { name: finalName },
      include: {
        client: { select: { name: true } },
        folder: { select: { path: true } },
        owner: { select: { name: true } },
        uploader: { select: { name: true } },
      },
    });

    await recordDriveActivityLog({
      workspaceId: WORKSPACE_ID,
      actorId: user.id,
      action: 'FOLDER_RENAMED',
      clientId: doc.clientId,
      folderId: doc.folderId,
      documentId: doc.id,
      targetLabel: `${doc.name} -> ${finalName}`,
    });

    return { ok: true, data: { document: mapDocumentRow(updated) } };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to rename document.'),
    };
  }
}

export async function moveDriveDocumentAction(
  rawInput: unknown
): Promise<ActionResult<{ document: DriveDocumentDTO }>> {
  try {
    const user = await requireAuth();
    const parsed = moveDocumentSchema.safeParse(rawInput);
    if (!parsed.success) {
      return { ok: false, error: 'Invalid document move request.' };
    }

    const [doc, targetFolder] = await Promise.all([
      prisma.driveDocument.findUnique({ where: { id: parsed.data.documentId } }),
      prisma.driveFolder.findUnique({ where: { id: parsed.data.targetFolderId } }),
    ]);
    if (!doc || doc.workspaceId !== WORKSPACE_ID || !targetFolder || targetFolder.workspaceId !== WORKSPACE_ID) {
      return { ok: false, error: 'Document or destination folder not found.' };
    }
    if (doc.clientId !== targetFolder.clientId) {
      return { ok: false, error: 'Documents can only be moved between folders of the same client.' };
    }
    if (targetFolder.isArchived) {
      return { ok: false, error: 'Cannot move documents into an archived folder.' };
    }

    await assertDriveFolderAccess(user, doc.folderId, 'EDIT', WORKSPACE_ID);
    await assertDriveFolderAccess(user, targetFolder.id, 'UPLOAD', WORKSPACE_ID);

    const updated = await prisma.driveDocument.update({
      where: { id: doc.id },
      data: { folderId: targetFolder.id },
      include: {
        client: { select: { name: true } },
        folder: { select: { path: true } },
        owner: { select: { name: true } },
        uploader: { select: { name: true } },
      },
    });

    await recordDriveActivityLog({
      workspaceId: WORKSPACE_ID,
      actorId: user.id,
      action: 'FOLDER_MOVED',
      clientId: doc.clientId,
      folderId: targetFolder.id,
      documentId: doc.id,
      targetLabel: `${doc.name} -> ${targetFolder.path}`,
    });

    return { ok: true, data: { document: mapDocumentRow(updated) } };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to move document.'),
    };
  }
}

export async function archiveDriveDocumentAction(
  rawInput: unknown
): Promise<ActionResult<{ documentId: string; isArchived: boolean }>> {
  try {
    const user = await requireAuth();
    const parsed = archiveDocumentSchema.safeParse(rawInput);
    if (!parsed.success) {
      return { ok: false, error: 'Invalid archive request.' };
    }

    const doc = await prisma.driveDocument.findUnique({
      where: { id: parsed.data.documentId },
    });
    if (!doc || doc.workspaceId !== WORKSPACE_ID) {
      return { ok: false, error: 'Document not found.' };
    }

    await assertDriveFolderAccess(user, doc.folderId, 'EDIT', WORKSPACE_ID);

    await prisma.driveDocument.update({
      where: { id: doc.id },
      data: { isArchived: parsed.data.archived },
    });

    await recordDriveActivityLog({
      workspaceId: WORKSPACE_ID,
      actorId: user.id,
      action: 'DOCUMENT_UPLOADED',
      clientId: doc.clientId,
      folderId: doc.folderId,
      documentId: doc.id,
      targetLabel: `${doc.name} (${parsed.data.archived ? 'Archived' : 'Restored'})`,
    });

    return { ok: true, data: { documentId: doc.id, isArchived: parsed.data.archived } };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to update document archive state.'),
    };
  }
}

export async function deleteDriveDocumentAction(
  rawInput: unknown
): Promise<ActionResult<{ deletedDocumentId: string }>> {
  try {
    const user = await requireAuth();
    const parsed = deleteDocumentSchema.safeParse(rawInput);
    if (!parsed.success) {
      return { ok: false, error: 'Invalid document deletion request.' };
    }

    const doc = await prisma.driveDocument.findUnique({
      where: { id: parsed.data.documentId },
    });
    if (!doc || doc.workspaceId !== WORKSPACE_ID) {
      return { ok: false, error: 'Document not found.' };
    }

    await assertDriveFolderAccess(user, doc.folderId, 'DELETE', WORKSPACE_ID);

    await prisma.driveDocument.delete({ where: { id: doc.id } });
    if (doc.storageProvider === 'LOCAL_PRIVATE' && doc.storageKey) {
      await deletePrivateDriveObject(doc.storageKey);
    }

    await recordDriveActivityLog({
      workspaceId: WORKSPACE_ID,
      actorId: user.id,
      action: 'DOCUMENT_DELETED',
      clientId: doc.clientId,
      folderId: doc.folderId,
      targetLabel: doc.name,
    });

    return { ok: true, data: { deletedDocumentId: doc.id } };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to delete document.'),
    };
  }
}
