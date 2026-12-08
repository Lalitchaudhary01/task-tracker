import { createHash } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { recordAuditLog } from '@/lib/audit';
import { nowIsoLocal } from '@/lib/domain-helpers';
import { AuthError, type AuthUser } from '@/lib/rbac';
import { NotificationDispatcherService } from '@/features/notifications/services';
import { PREVIEWABLE_DOCUMENT_MIMES } from '@/features/drive-management/constants';
import {
  deletePrivateDriveObject,
  getDriveStorageStatus,
  readPrivateDriveObject,
  validateUploadFileMetadata,
  writePrivateDriveObject,
} from '@/features/drive-management/lib/storage';
import {
  DEFAULT_REQUIRED_DOC_CATEGORIES,
  EMPLOYEE_DOCUMENT_CATEGORIES,
} from '../constants/navigation';
import type {
  DocumentExpiryFilter,
  EmployeeDocumentCategoryKey,
  EmployeeDocumentDTO,
  EmployeeDocumentSummaryDTO,
  EmployeeDocumentVerificationStatusKey,
  EmployeeDocumentVisibilityKey,
  PaginatedResult,
} from '../types';

const VALID_CATEGORY_SET = new Set<EmployeeDocumentCategoryKey>(
  EMPLOYEE_DOCUMENT_CATEGORIES.map((c) => c.value)
);

export function getHrPrivateStorageStatus(
  env: Record<string, string | undefined> = process.env
): { configured: boolean; provider: 'LOCAL_PRIVATE' | 'NOT_CONFIGURED'; notice: string } {
  const driveStatus = getDriveStorageStatus(env);
  if (driveStatus.provider === 'LOCAL_PRIVATE' && driveStatus.configured) {
    return {
      configured: true,
      provider: 'LOCAL_PRIVATE',
      notice:
        'Employee documents are stored privately outside public/ with opaque UUID keys and SHA-256 checksum verification.',
    };
  }
  return {
    configured: false,
    provider: 'NOT_CONFIGURED',
    notice:
      'Private server storage is required for confidential HR documents. Set DRIVE_PRIVATE_STORAGE_DIR on the server before uploading.',
  };
}

export function verifyStoredChecksum(
  bytes: Uint8Array,
  expectedSha256: string
): boolean {
  if (!expectedSha256 || expectedSha256.length < 32) return false;
  const actual = createHash('sha256').update(bytes).digest('hex');
  return actual === expectedSha256;
}

export function parseRequiredDocumentCategories(
  rawCsv?: string | null
): EmployeeDocumentCategoryKey[] {
  if (!rawCsv || !rawCsv.trim()) {
    return [...DEFAULT_REQUIRED_DOC_CATEGORIES];
  }
  const parsed = rawCsv
    .split(',')
    .map((s) => s.trim())
    .filter((s): s is EmployeeDocumentCategoryKey =>
      VALID_CATEGORY_SET.has(s as EmployeeDocumentCategoryKey)
    );
  return parsed.length > 0
    ? Array.from(new Set(parsed))
    : [...DEFAULT_REQUIRED_DOC_CATEGORIES];
}

export function computeDocumentExpiryState(
  expiryDate: Date | null,
  now = new Date()
): {
  expiryState: 'NO_EXPIRY' | 'VALID' | 'EXPIRING_30D' | 'EXPIRING_7D' | 'EXPIRED';
  daysUntilExpiry: number | null;
} {
  if (!expiryDate) {
    return { expiryState: 'NO_EXPIRY', daysUntilExpiry: null };
  }
  const todayUtcStart = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate()
  );
  const expUtcStart = Date.UTC(
    expiryDate.getUTCFullYear(),
    expiryDate.getUTCMonth(),
    expiryDate.getUTCDate()
  );
  const days = Math.round((expUtcStart - todayUtcStart) / (24 * 60 * 60 * 1000));

  if (days < 0) return { expiryState: 'EXPIRED', daysUntilExpiry: days };
  if (days <= 7) return { expiryState: 'EXPIRING_7D', daysUntilExpiry: days };
  if (days <= 30) return { expiryState: 'EXPIRING_30D', daysUntilExpiry: days };
  return { expiryState: 'VALID', daysUntilExpiry: days };
}

const DOC_INCLUDE = {
  employee: {
    select: {
      id: true,
      name: true,
      email: true,
      employeeCode: true,
      department: { select: { name: true } },
    },
  },
  uploadedBy: { select: { id: true, name: true } },
  verifiedBy: { select: { id: true, name: true } },
};

type DocRow = Prisma.EmployeeDocumentGetPayload<{ include: typeof DOC_INCLUDE }>;

function serializeEmployeeDocument(
  row: DocRow,
  now = new Date()
): EmployeeDocumentDTO {
  const { expiryState, daysUntilExpiry } = computeDocumentExpiryState(
    row.expiryDate,
    now
  );
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    employeeId: row.employeeId,
    employeeName: row.employee.name,
    employeeEmail: row.employee.email,
    employeeCode: row.employee.employeeCode,
    departmentName: row.employee.department.name,
    category: row.category as EmployeeDocumentCategoryKey,
    title: row.title,
    description: row.description,
    originalFileName: row.originalFileName,
    mimeType: row.mimeType,
    fileSize: row.fileSize,
    checksum: row.checksum,
    currentVersion: row.currentVersion,
    isRequired: row.isRequired,
    expiryDate: row.expiryDate ? row.expiryDate.toISOString().slice(0, 10) : null,
    expiryState,
    daysUntilExpiry,
    verificationStatus:
      row.verificationStatus as EmployeeDocumentVerificationStatusKey,
    verificationNotes: row.verificationNotes,
    verifiedById: row.verifiedById,
    verifiedByName: row.verifiedBy?.name ?? null,
    verifiedAt: row.verifiedAt ? row.verifiedAt.toISOString() : null,
    uploadedById: row.uploadedById,
    uploadedByName: row.uploadedBy.name,
    visibility: row.visibility as EmployeeDocumentVisibilityKey,
    previewable: PREVIEWABLE_DOCUMENT_MIMES.has(row.mimeType),
    archivedAt: row.archivedAt ? row.archivedAt.toISOString() : null,
    archivedById: row.archivedById,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function buildEmployeeDocumentWhere(
  workspaceId: string,
  params: {
    search?: string;
    employeeId?: string;
    category?: string;
    verificationStatus?: string;
    expiryStatus?: DocumentExpiryFilter;
    includeArchived?: boolean;
    onlyEmployeeVisible?: boolean;
  },
  now = new Date()
): Prisma.EmployeeDocumentWhereInput {
  const search = params.search?.trim() ?? '';
  const todayStart = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  );
  const in7Days = new Date(todayStart.getTime() + 7 * 24 * 60 * 60 * 1000);
  const in30Days = new Date(todayStart.getTime() + 30 * 24 * 60 * 60 * 1000);

  const where: Prisma.EmployeeDocumentWhereInput = {
    workspaceId,
    ...(params.includeArchived ? {} : { archivedAt: null }),
    ...(params.onlyEmployeeVisible ? { visibility: 'HR_AND_EMPLOYEE' } : {}),
    ...(params.employeeId &&
      params.employeeId !== 'ALL' && { employeeId: params.employeeId }),
    ...(params.category &&
      params.category !== 'ALL' && {
        category: params.category as EmployeeDocumentCategoryKey,
      }),
    ...(params.verificationStatus &&
      params.verificationStatus !== 'ALL' && {
        verificationStatus:
          params.verificationStatus as EmployeeDocumentVerificationStatusKey,
      }),
  };

  if (params.expiryStatus === 'EXPIRED') {
    where.expiryDate = { lt: todayStart };
  } else if (params.expiryStatus === 'EXPIRING_7D') {
    where.expiryDate = { gte: todayStart, lte: in7Days };
  } else if (params.expiryStatus === 'EXPIRING_30D') {
    where.expiryDate = { gte: todayStart, lte: in30Days };
  } else if (params.expiryStatus === 'VALID') {
    where.AND = [
      {
        OR: [{ expiryDate: null }, { expiryDate: { gt: in30Days } }],
      },
    ];
  } else if (params.expiryStatus === 'RENEWAL_NEEDED') {
    where.AND = [
      {
        OR: [
          { expiryDate: { lt: todayStart } },
          { verificationStatus: { in: ['RENEWAL_REQUIRED', 'REJECTED'] } },
        ],
      },
    ];
  }

  if (search) {
    where.OR = [
      { title: { contains: search, mode: 'insensitive' } },
      { originalFileName: { contains: search, mode: 'insensitive' } },
      { description: { contains: search, mode: 'insensitive' } },
      { employee: { name: { contains: search, mode: 'insensitive' } } },
      { employee: { email: { contains: search, mode: 'insensitive' } } },
      { employee: { employeeCode: { contains: search, mode: 'insensitive' } } },
    ];
  }

  return where;
}

export async function listEmployeeDocuments(
  workspaceId: string,
  params: {
    search?: string;
    employeeId?: string;
    category?: string;
    verificationStatus?: string;
    expiryStatus?: DocumentExpiryFilter;
    includeArchived?: boolean;
    onlyEmployeeVisible?: boolean;
    page?: number;
    pageSize?: number;
  }
): Promise<PaginatedResult<EmployeeDocumentDTO>> {
  const page = Math.max(1, params.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, params.pageSize ?? 12));
  const now = new Date();
  const where = buildEmployeeDocumentWhere(workspaceId, params, now);

  const [total, rows] = await Promise.all([
    prisma.employeeDocument.count({ where }),
    prisma.employeeDocument.findMany({
      where,
      include: DOC_INCLUDE,
      orderBy: [{ archivedAt: 'asc' }, { updatedAt: 'desc' }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
  ]);

  return {
    items: rows.map((r) => serializeEmployeeDocument(r, now)),
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

export async function getEmployeeDocumentSummary(
  workspaceId: string,
  scopedEmployeeId?: string,
  onlyEmployeeVisible = false
): Promise<EmployeeDocumentSummaryDTO> {
  const now = new Date();
  const todayStart = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  );
  const in7Days = new Date(todayStart.getTime() + 7 * 24 * 60 * 60 * 1000);
  const in30Days = new Date(todayStart.getTime() + 30 * 24 * 60 * 60 * 1000);

  const [settingsRow, docs, activeEmployees] = await Promise.all([
    prisma.workspaceSettings.findUnique({
      where: { id: workspaceId },
      select: { hrRequiredDocCategories: true },
    }),
    prisma.employeeDocument.findMany({
      where: {
        workspaceId,
        ...(scopedEmployeeId ? { employeeId: scopedEmployeeId } : {}),
        ...(onlyEmployeeVisible ? { visibility: 'HR_AND_EMPLOYEE' } : {}),
      },
      select: {
        id: true,
        employeeId: true,
        category: true,
        expiryDate: true,
        verificationStatus: true,
        archivedAt: true,
      },
    }),
    prisma.user.findMany({
      where: {
        workspaceId,
        status: 'ACTIVE',
        deletedAt: null,
        ...(scopedEmployeeId ? { id: scopedEmployeeId } : {}),
      },
      select: {
        id: true,
        name: true,
        email: true,
        employeeCode: true,
        department: { select: { name: true } },
      },
      orderBy: { name: 'asc' },
    }),
  ]);

  const requiredCategories = parseRequiredDocumentCategories(
    settingsRow?.hrRequiredDocCategories
  );
  const activeDocs = docs.filter((d) => d.archivedAt === null);
  const archivedCount = docs.length - activeDocs.length;

  const docsByEmployee = new Map<string, Set<EmployeeDocumentCategoryKey>>();
  for (const d of activeDocs) {
    if (!docsByEmployee.has(d.employeeId)) {
      docsByEmployee.set(d.employeeId, new Set());
    }
    docsByEmployee.get(d.employeeId)!.add(d.category as EmployeeDocumentCategoryKey);
  }

  const missingEmployees = activeEmployees
    .map((emp) => {
      const held = docsByEmployee.get(emp.id) ?? new Set();
      const missingCategories = requiredCategories.filter((c) => !held.has(c));
      return {
        employeeId: emp.id,
        employeeName: emp.name,
        employeeEmail: emp.email,
        employeeCode: emp.employeeCode,
        departmentName: emp.department.name,
        missingCategories,
      };
    })
    .filter((entry) => entry.missingCategories.length > 0);

  const storageStatus = getHrPrivateStorageStatus();

  return {
    totalActive: activeDocs.length,
    archivedCount,
    pendingVerification: activeDocs.filter((d) => d.verificationStatus === 'PENDING')
      .length,
    verifiedCount: activeDocs.filter((d) => d.verificationStatus === 'VERIFIED')
      .length,
    rejectedCount: activeDocs.filter((d) => d.verificationStatus === 'REJECTED')
      .length,
    renewalRequiredCount: activeDocs.filter(
      (d) => d.verificationStatus === 'RENEWAL_REQUIRED'
    ).length,
    expiredCount: activeDocs.filter(
      (d) => d.expiryDate !== null && d.expiryDate < todayStart
    ).length,
    expiring7dCount: activeDocs.filter(
      (d) =>
        d.expiryDate !== null &&
        d.expiryDate >= todayStart &&
        d.expiryDate <= in7Days
    ).length,
    expiring30dCount: activeDocs.filter(
      (d) =>
        d.expiryDate !== null &&
        d.expiryDate >= todayStart &&
        d.expiryDate <= in30Days
    ).length,
    employeesMissingRequiredCount: missingEmployees.length,
    requiredCategories,
    missingEmployees,
    storageConfigured: storageStatus.configured,
    storageNotice: storageStatus.notice,
  };
}

export async function getEmployeeDocumentDetails(
  workspaceId: string,
  documentId: string
): Promise<EmployeeDocumentDTO> {
  const doc = await prisma.employeeDocument.findUnique({
    where: { id: documentId },
    include: {
      ...DOC_INCLUDE,
      versions: {
        include: {
          uploadedBy: { select: { id: true, name: true } },
        },
        orderBy: { versionNumber: 'desc' },
      },
    },
  });

  if (!doc || doc.workspaceId !== workspaceId) {
    throw new AuthError('Employee document not found.', 404);
  }

  const dto = serializeEmployeeDocument(doc);
  dto.versions = doc.versions.map((v) => ({
    id: v.id,
    documentId: v.documentId,
    versionNumber: v.versionNumber,
    originalFileName: v.originalFileName,
    mimeType: v.mimeType,
    fileSize: v.fileSize,
    checksum: v.checksum,
    changeNote: v.changeNote,
    uploadedById: v.uploadedById,
    uploadedByName: v.uploadedBy.name,
    createdAt: v.createdAt.toISOString(),
  }));
  return dto;
}

export async function uploadEmployeeDocument(params: {
  actor: AuthUser;
  workspaceId: string;
  input: {
    employeeId: string;
    category: EmployeeDocumentCategoryKey;
    title: string;
    description?: string;
    expiryDate?: string | null;
    isRequired?: boolean;
    visibility?: EmployeeDocumentVisibilityKey;
    changeNote?: string;
  };
  file: {
    name: string;
    type: string;
    size: number;
    buffer: Buffer;
  };
}): Promise<EmployeeDocumentDTO> {
  const { actor, workspaceId, input, file } = params;

  const targetEmployee = await prisma.user.findUnique({
    where: { id: input.employeeId },
    select: { id: true, workspaceId: true, name: true, deletedAt: true },
  });
  if (!targetEmployee || targetEmployee.workspaceId !== workspaceId) {
    throw new AuthError('Employee not found in this workspace.', 404);
  }
  if (targetEmployee.deletedAt !== null) {
    throw new AuthError('Cannot upload documents for a soft-deleted employee.', 400);
  }

  const storageStatus = getHrPrivateStorageStatus();
  if (!storageStatus.configured) {
    throw new AuthError(storageStatus.notice, 422);
  }

  const validated = validateUploadFileMetadata({
    fileName: file.name,
    declaredMimeType: file.type,
    sizeBytes: file.size,
  });
  if (!validated.ok) {
    throw new AuthError(validated.error, 400);
  }

  const stored = await writePrivateDriveObject({
    workspaceId,
    clientId: `hr_emp_${targetEmployee.id}`,
    buffer: new Uint8Array(file.buffer),
  });

  const parsedExpiry = input.expiryDate
    ? new Date(`${input.expiryDate}T00:00:00.000Z`)
    : null;

  let createdDoc: DocRow;
  try {
    createdDoc = await prisma.$transaction(async (tx) => {
      const doc = await tx.employeeDocument.create({
        data: {
          workspaceId,
          employeeId: targetEmployee.id,
          category: input.category,
          title: input.title.trim(),
          description: input.description?.trim() ?? '',
          originalFileName: validated.cleanFileName,
          mimeType: validated.canonicalMime,
          fileSize: file.buffer.byteLength,
          storageKey: stored.storageKey,
          storageProvider: stored.provider,
          checksum: stored.checksumSha256,
          currentVersion: 1,
          isRequired: Boolean(input.isRequired),
          expiryDate: parsedExpiry,
          verificationStatus: 'PENDING',
          uploadedById: actor.id,
          visibility: input.visibility ?? 'HR_AND_EMPLOYEE',
        },
        include: DOC_INCLUDE,
      });

      await tx.employeeDocumentVersion.create({
        data: {
          workspaceId,
          documentId: doc.id,
          versionNumber: 1,
          originalFileName: validated.cleanFileName,
          mimeType: validated.canonicalMime,
          fileSize: file.buffer.byteLength,
          storageKey: stored.storageKey,
          storageProvider: stored.provider,
          checksum: stored.checksumSha256,
          changeNote: input.changeNote?.trim() || 'Initial upload (v1)',
          uploadedById: actor.id,
        },
      });

      return doc;
    });
  } catch (err) {
    await deletePrivateDriveObject(stored.storageKey);
    throw err;
  }

  await recordAuditLog({
    actor,
    action: 'EMPLOYEE_DOC_UPLOADED',
    targetType: 'EMPLOYEE_DOCUMENT',
    targetId: createdDoc.id,
    targetLabel: `${createdDoc.title} (${createdDoc.category})`,
    metadata: {
      employeeId: createdDoc.employeeId,
      category: createdDoc.category,
      versionNumber: 1,
      mimeType: createdDoc.mimeType,
      fileSize: createdDoc.fileSize,
      visibility: createdDoc.visibility,
    },
  });

  if (actor.id === createdDoc.employeeId) {
    await NotificationDispatcherService.dispatchToHrReviewers({
      workspaceId,
      actorId: actor.id,
      category: 'HR',
      eventType: 'HR_DOCUMENT_UPLOADED',
      severity: 'INFO',
      title: `Employee document uploaded: ${createdDoc.title}`,
      message: `${actor.name} uploaded "${createdDoc.title}" for HR verification.`,
      link: `/hr/documents/${createdDoc.employeeId}`,
      targetId: createdDoc.id,
      targetType: 'employee_document',
      deduplicate: 'UNREAD',
    });
  } else if (createdDoc.visibility === 'HR_AND_EMPLOYEE') {
    await NotificationDispatcherService.dispatch({
      workspaceId,
      recipientIds: [createdDoc.employeeId],
      actorId: actor.id,
      category: 'HR',
      eventType: 'HR_DOCUMENT_UPLOADED',
      severity: 'INFO',
      title: `New HR document added: ${createdDoc.title}`,
      message: `HR uploaded "${createdDoc.title}" to your employee document records.`,
      link: '/dashboard/my-documents',
      targetId: createdDoc.id,
      targetType: 'employee_document',
    });
  }

  return serializeEmployeeDocument(createdDoc);
}

export async function replaceEmployeeDocumentVersion(params: {
  actor: AuthUser;
  workspaceId: string;
  documentId: string;
  allowHrUpload?: boolean;
  allowSelfUpload?: boolean;
  changeNote?: string;
  file: {
    name: string;
    type: string;
    size: number;
    buffer: Buffer;
  };
  expiryDate?: string | null;
}): Promise<EmployeeDocumentDTO> {
  const {
    actor,
    workspaceId,
    documentId,
    allowHrUpload = true,
    allowSelfUpload = false,
    changeNote,
    file,
    expiryDate,
  } = params;

  const existing = await prisma.employeeDocument.findUnique({
    where: { id: documentId },
    include: DOC_INCLUDE,
  });
  if (!existing || existing.workspaceId !== workspaceId) {
    throw new AuthError('Employee document not found.', 404);
  }
  const canReplaceSelf =
    allowSelfUpload &&
    existing.employeeId === actor.id &&
    existing.visibility === 'HR_AND_EMPLOYEE';
  if (!allowHrUpload && !canReplaceSelf) {
    throw new AuthError(
      'Forbidden: you do not have permission to replace this document.',
      403
    );
  }
  if (existing.archivedAt !== null) {
    throw new AuthError('Restore the document from archive before uploading a new version.', 400);
  }

  const storageStatus = getHrPrivateStorageStatus();
  if (!storageStatus.configured) {
    throw new AuthError(storageStatus.notice, 422);
  }

  const validated = validateUploadFileMetadata({
    fileName: file.name,
    declaredMimeType: file.type,
    sizeBytes: file.size,
  });
  if (!validated.ok) {
    throw new AuthError(validated.error, 400);
  }

  const stored = await writePrivateDriveObject({
    workspaceId,
    clientId: `hr_emp_${existing.employeeId}`,
    buffer: new Uint8Array(file.buffer),
  });

  const nextVersionNumber = existing.currentVersion + 1;
  const parsedExpiry =
    expiryDate === undefined
      ? undefined
      : expiryDate
        ? new Date(`${expiryDate}T00:00:00.000Z`)
        : null;

  let updatedDoc: DocRow;
  try {
    updatedDoc = await prisma.$transaction(async (tx) => {
      await tx.employeeDocumentVersion.create({
        data: {
          workspaceId,
          documentId: existing.id,
          versionNumber: nextVersionNumber,
          originalFileName: validated.cleanFileName,
          mimeType: validated.canonicalMime,
          fileSize: file.buffer.byteLength,
          storageKey: stored.storageKey,
          storageProvider: stored.provider,
          checksum: stored.checksumSha256,
          changeNote:
            changeNote?.trim() || `Replaced with version v${nextVersionNumber}`,
          uploadedById: actor.id,
        },
      });

      return tx.employeeDocument.update({
        where: { id: existing.id },
        data: {
          originalFileName: validated.cleanFileName,
          mimeType: validated.canonicalMime,
          fileSize: file.buffer.byteLength,
          storageKey: stored.storageKey,
          storageProvider: stored.provider,
          checksum: stored.checksumSha256,
          currentVersion: nextVersionNumber,
          verificationStatus: 'PENDING',
          verificationNotes: '',
          verifiedById: null,
          verifiedAt: null,
          uploadedById: actor.id,
          ...(parsedExpiry !== undefined && { expiryDate: parsedExpiry }),
        },
        include: DOC_INCLUDE,
      });
    });
  } catch (err) {
    await deletePrivateDriveObject(stored.storageKey);
    throw err;
  }

  await recordAuditLog({
    actor,
    action: 'EMPLOYEE_DOC_REPLACED',
    targetType: 'EMPLOYEE_DOCUMENT',
    targetId: updatedDoc.id,
    targetLabel: `${updatedDoc.title} (v${nextVersionNumber})`,
    metadata: {
      employeeId: updatedDoc.employeeId,
      previousVersion: existing.currentVersion,
      newVersion: nextVersionNumber,
      fileSize: updatedDoc.fileSize,
    },
  });

  return serializeEmployeeDocument(updatedDoc);
}

export async function updateEmployeeDocumentMetadata(
  actor: AuthUser,
  workspaceId: string,
  input: {
    documentId: string;
    category?: EmployeeDocumentCategoryKey;
    title?: string;
    description?: string;
    expiryDate?: string | null;
    isRequired?: boolean;
    visibility?: EmployeeDocumentVisibilityKey;
  }
): Promise<EmployeeDocumentDTO> {
  const existing = await prisma.employeeDocument.findUnique({
    where: { id: input.documentId },
  });
  if (!existing || existing.workspaceId !== workspaceId) {
    throw new AuthError('Employee document not found.', 404);
  }

  const parsedExpiry =
    input.expiryDate === undefined
      ? undefined
      : input.expiryDate
        ? new Date(`${input.expiryDate}T00:00:00.000Z`)
        : null;

  const updated = await prisma.employeeDocument.update({
    where: { id: existing.id },
    data: {
      ...(input.category !== undefined && { category: input.category }),
      ...(input.title !== undefined && { title: input.title.trim() }),
      ...(input.description !== undefined && {
        description: input.description.trim(),
      }),
      ...(parsedExpiry !== undefined && { expiryDate: parsedExpiry }),
      ...(input.isRequired !== undefined && { isRequired: input.isRequired }),
      ...(input.visibility !== undefined && { visibility: input.visibility }),
    },
    include: DOC_INCLUDE,
  });

  await recordAuditLog({
    actor,
    action: 'EMPLOYEE_DOC_UPDATED',
    targetType: 'EMPLOYEE_DOCUMENT',
    targetId: updated.id,
    targetLabel: `${updated.title} (${updated.category})`,
    metadata: {
      employeeId: updated.employeeId,
      category: updated.category,
      visibility: updated.visibility,
      isRequired: updated.isRequired,
    },
  });

  return serializeEmployeeDocument(updated);
}

export async function verifyEmployeeDocument(
  actor: AuthUser,
  workspaceId: string,
  input: {
    documentId: string;
    verificationStatus: EmployeeDocumentVerificationStatusKey;
    verificationNotes?: string;
  }
): Promise<EmployeeDocumentDTO> {
  const existing = await prisma.employeeDocument.findUnique({
    where: { id: input.documentId },
  });
  if (!existing || existing.workspaceId !== workspaceId) {
    throw new AuthError('Employee document not found.', 404);
  }
  if (existing.archivedAt !== null) {
    throw new AuthError('Archived documents cannot change verification state.', 400);
  }

  const updated = await prisma.employeeDocument.update({
    where: { id: existing.id },
    data: {
      verificationStatus: input.verificationStatus,
      verificationNotes: input.verificationNotes?.trim() ?? '',
      verifiedById:
        input.verificationStatus === 'PENDING' ? null : actor.id,
      verifiedAt:
        input.verificationStatus === 'PENDING' ? null : new Date(),
    },
    include: DOC_INCLUDE,
  });

  if (
    updated.visibility === 'HR_AND_EMPLOYEE' &&
    (input.verificationStatus === 'REJECTED' ||
      input.verificationStatus === 'RENEWAL_REQUIRED')
  ) {
    await NotificationDispatcherService.dispatch({
      workspaceId,
      recipientIds: [updated.employeeId],
      actorId: actor.id,
      category: 'HR',
      eventType: 'HR_DOCUMENT_ACTION_REQUIRED',
      severity: 'WARNING',
      title:
        input.verificationStatus === 'REJECTED'
          ? `Document rejected: ${updated.title}`
          : `Document renewal requested: ${updated.title}`,
      message:
        updated.verificationNotes ||
        `Please upload an updated file for "${updated.title}" in My Documents.`,
      timestamp: nowIsoLocal(),
      link: '/dashboard/my-documents',
      targetId: updated.id,
      targetType: 'employee_document',
      excludeActor: false,
    });
  } else if (
    updated.visibility === 'HR_AND_EMPLOYEE' &&
    input.verificationStatus === 'VERIFIED'
  ) {
    await NotificationDispatcherService.dispatch({
      workspaceId,
      recipientIds: [updated.employeeId],
      actorId: actor.id,
      category: 'HR',
      eventType: 'HR_DOCUMENT_VERIFIED',
      severity: 'SUCCESS',
      title: `Document verified: ${updated.title}`,
      message: `Your HR document "${updated.title}" has been verified.`,
      timestamp: nowIsoLocal(),
      link: '/dashboard/my-documents',
      targetId: updated.id,
      targetType: 'employee_document',
      excludeActor: false,
    });
  }

  const action =
    input.verificationStatus === 'VERIFIED'
      ? 'EMPLOYEE_DOC_VERIFIED'
      : input.verificationStatus === 'REJECTED'
        ? 'EMPLOYEE_DOC_REJECTED'
        : input.verificationStatus === 'RENEWAL_REQUIRED'
          ? 'EMPLOYEE_DOC_RENEWAL_FLAGGED'
          : 'EMPLOYEE_DOC_VERIFICATION_RESET';

  await recordAuditLog({
    actor,
    action,
    targetType: 'EMPLOYEE_DOCUMENT',
    targetId: updated.id,
    targetLabel: `${updated.title} (${updated.category})`,
    metadata: {
      employeeId: updated.employeeId,
      previousStatus: existing.verificationStatus,
      newStatus: updated.verificationStatus,
    },
  });

  return serializeEmployeeDocument(updated);
}

export async function archiveEmployeeDocument(
  actor: AuthUser,
  workspaceId: string,
  documentId: string,
  archive: boolean
): Promise<EmployeeDocumentDTO> {
  const existing = await prisma.employeeDocument.findUnique({
    where: { id: documentId },
  });
  if (!existing || existing.workspaceId !== workspaceId) {
    throw new AuthError('Employee document not found.', 404);
  }

  const updated = await prisma.employeeDocument.update({
    where: { id: existing.id },
    data: {
      archivedAt: archive ? new Date() : null,
      archivedById: archive ? actor.id : null,
    },
    include: DOC_INCLUDE,
  });

  await recordAuditLog({
    actor,
    action: archive ? 'EMPLOYEE_DOC_ARCHIVED' : 'EMPLOYEE_DOC_RESTORED',
    targetType: 'EMPLOYEE_DOCUMENT',
    targetId: updated.id,
    targetLabel: `${updated.title} (${updated.category})`,
    metadata: {
      employeeId: updated.employeeId,
      archived: archive,
    },
  });

  return serializeEmployeeDocument(updated);
}

export async function sendDocumentExpiryReminderNotification(
  actor: AuthUser,
  workspaceId: string,
  documentId: string
): Promise<void> {
  const existing = await prisma.employeeDocument.findUnique({
    where: { id: documentId },
    include: { employee: { select: { id: true, status: true, deletedAt: true } } },
  });
  if (!existing || existing.workspaceId !== workspaceId) {
    throw new AuthError('Employee document not found.', 404);
  }
  if (existing.archivedAt !== null) {
    throw new AuthError('Cannot send reminders for an archived document.', 400);
  }
  if (existing.employee.status !== 'ACTIVE' || existing.employee.deletedAt !== null) {
    throw new AuthError('Cannot notify an inactive or deleted employee.', 400);
  }

  const { expiryState, daysUntilExpiry } = computeDocumentExpiryState(
    existing.expiryDate
  );

  await NotificationDispatcherService.dispatch({
    workspaceId,
    recipientIds: [existing.employeeId],
    actorId: actor.id,
    category: 'HR',
    eventType: 'HR_DOCUMENT_EXPIRY_REMINDER',
    severity: expiryState === 'EXPIRED' ? 'URGENT' : 'WARNING',
    title: `Action needed: ${existing.title}`,
    message:
      expiryState === 'EXPIRED'
        ? `Your document "${existing.title}" has expired. Please upload a valid replacement.`
        : daysUntilExpiry !== null
          ? `Your document "${existing.title}" expires in ${daysUntilExpiry} day(s). Please upload a renewal.`
          : `HR requested a document update for "${existing.title}".`,
    timestamp: nowIsoLocal(),
    link: '/dashboard/my-documents',
    targetId: existing.id,
    targetType: 'employee_document',
    skipRecipientUserValidation: true,
    excludeActor: false,
  });

  await recordAuditLog({
    actor,
    action: 'EMPLOYEE_DOC_REMINDER_SENT',
    targetType: 'EMPLOYEE_DOCUMENT',
    targetId: existing.id,
    targetLabel: `${existing.title} (${existing.category})`,
    metadata: {
      employeeId: existing.employeeId,
      expiryState,
    },
  });
}

export async function readVerifiedEmployeeDocumentBytes(params: {
  storageKey: string;
  expectedChecksum: string;
}): Promise<Buffer> {
  const bytes = await readPrivateDriveObject(params.storageKey);
  if (!verifyStoredChecksum(new Uint8Array(bytes), params.expectedChecksum)) {
    throw new AuthError(
      'Document checksum verification failed. File integrity could not be confirmed.',
      422
    );
  }
  return bytes;
}
