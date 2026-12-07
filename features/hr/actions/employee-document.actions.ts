'use server';

import { recordAuditLog } from '@/lib/audit';
import {
  getActionErrorMessage,
  hasPermission,
  requireAuth,
} from '@/lib/rbac';
import type { ActionResult } from '@/types';
import {
  canUserReadEmployeeDocument,
  canUserUploadSelfDocument,
  requireHrContext,
} from '../lib/authorization';
import {
  archiveEmployeeDocumentSchema,
  employeeDocumentsQuerySchema,
  hrEntityIdSchema,
  replaceDocumentVersionMetaSchema,
  updateEmployeeDocumentMetaSchema,
  uploadEmployeeDocumentMetaSchema,
  verifyEmployeeDocumentSchema,
} from '../schemas/hr.schemas';
import {
  archiveEmployeeDocument,
  getEmployeeDocumentDetails,
  getEmployeeDocumentSummary,
  listEmployeeDocuments,
  replaceEmployeeDocumentVersion,
  sendDocumentExpiryReminderNotification,
  updateEmployeeDocumentMetadata,
  uploadEmployeeDocument,
  verifyEmployeeDocument,
} from '../services/employee-document.service';
import type {
  DocumentExpiryFilter,
  EmployeeDocumentCategoryKey,
  EmployeeDocumentDTO,
  EmployeeDocumentSummaryDTO,
  EmployeeDocumentVerificationStatusKey,
  EmployeeDocumentVisibilityKey,
  PaginatedResult,
} from '../types';

export async function getEmployeeDocumentSummaryAction(
  employeeId?: string
): Promise<ActionResult<EmployeeDocumentSummaryDTO>> {
  try {
    const { context } = await requireHrContext([
      'hr.documents.view',
      'hr.documents.upload',
      'hr.documents.verify',
      'hr.documents.archive',
      'hr.documents.manage',
    ]);
    let safeEmployeeId: string | undefined;
    if (employeeId !== undefined) {
      const parsedId = hrEntityIdSchema.safeParse(employeeId);
      if (!parsedId.success) {
        return { ok: false, error: 'Invalid employee ID.' };
      }
      safeEmployeeId = parsedId.data;
    }
    const data = await getEmployeeDocumentSummary(
      context.workspaceId,
      safeEmployeeId
    );
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to load document summary.'),
    };
  }
}

export async function listEmployeeDocumentsAction(input?: {
  search?: string;
  employeeId?: string;
  category?: 'ALL' | EmployeeDocumentCategoryKey;
  verificationStatus?: 'ALL' | EmployeeDocumentVerificationStatusKey;
  expiryStatus?: DocumentExpiryFilter;
  includeArchived?: boolean;
  page?: number;
  pageSize?: number;
}): Promise<ActionResult<PaginatedResult<EmployeeDocumentDTO>>> {
  try {
    const { context } = await requireHrContext([
      'hr.documents.view',
      'hr.documents.upload',
      'hr.documents.verify',
      'hr.documents.archive',
      'hr.documents.manage',
    ]);
    const parsed = employeeDocumentsQuerySchema.safeParse(input ?? {});
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid document filters.',
      };
    }
    const data = await listEmployeeDocuments(context.workspaceId, parsed.data);
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to list employee documents.'),
    };
  }
}

export async function getMyDocumentsWorkspaceAction(input?: {
  search?: string;
  category?: 'ALL' | EmployeeDocumentCategoryKey;
  verificationStatus?: 'ALL' | EmployeeDocumentVerificationStatusKey;
  expiryStatus?: DocumentExpiryFilter;
  page?: number;
  pageSize?: number;
}): Promise<
  ActionResult<{
    documents: PaginatedResult<EmployeeDocumentDTO>;
    summary: EmployeeDocumentSummaryDTO;
    canUploadSelf: boolean;
  }>
> {
  try {
    const user = await requireAuth();
    const parsed = employeeDocumentsQuerySchema.safeParse({
      ...(input ?? {}),
      employeeId: user.id,
      includeArchived: false,
    });
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid query filters.',
      };
    }

    const [documents, summary] = await Promise.all([
      listEmployeeDocuments(user.workspaceId, {
        ...parsed.data,
        employeeId: user.id,
        includeArchived: false,
        onlyEmployeeVisible: true,
      }),
      getEmployeeDocumentSummary(user.workspaceId, user.id, true),
    ]);

    return {
      ok: true,
      data: {
        documents,
        summary,
        canUploadSelf: canUserUploadSelfDocument(user),
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to load your documents.'),
    };
  }
}

export async function getEmployeeDocumentDetailsAction(
  documentId: string
): Promise<ActionResult<EmployeeDocumentDTO>> {
  try {
    const user = await requireAuth();
    const parsedId = hrEntityIdSchema.safeParse(documentId);
    if (!parsedId.success) {
      return { ok: false, error: 'Invalid document ID.' };
    }

    const doc = await getEmployeeDocumentDetails(user.workspaceId, parsedId.data);
    if (!canUserReadEmployeeDocument(user, doc)) {
      return {
        ok: false,
        error: 'Forbidden: you are not authorized to inspect this document.',
      };
    }

    await recordAuditLog({
      actor: user,
      action: 'EMPLOYEE_DOC_VIEWED',
      targetType: 'EMPLOYEE_DOCUMENT',
      targetId: doc.id,
      targetLabel: `${doc.title} (${doc.category})`,
      metadata: {
        employeeId: doc.employeeId,
        category: doc.category,
        currentVersion: doc.currentVersion,
      },
    });

    return { ok: true, data: doc };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to load document details.'),
    };
  }
}

export async function uploadEmployeeDocumentAction(
  formData: FormData
): Promise<ActionResult<EmployeeDocumentDTO>> {
  try {
    const actor = await requireAuth();
    const fileEntry = formData.get('file');
    if (!(fileEntry instanceof File)) {
      return { ok: false, error: 'Please select a document file to upload.' };
    }

    const rawEmployeeId = String(formData.get('employeeId') ?? '').trim() || actor.id;
    const isSelfTarget = rawEmployeeId === actor.id;
    const hasHrUpload =
      hasPermission(actor, 'hr.view') &&
      (hasPermission(actor, 'hr.documents.upload') ||
        hasPermission(actor, 'hr.documents.manage'));

    if (!hasHrUpload) {
      if (!isSelfTarget || !canUserUploadSelfDocument(actor)) {
        return {
          ok: false,
          error:
            'Forbidden: you do not have permission to upload employee documents.',
        };
      }
    }

    const rawExpiry = String(formData.get('expiryDate') ?? '').trim();
    const parsedMeta = uploadEmployeeDocumentMetaSchema.safeParse({
      employeeId: rawEmployeeId,
      category: String(formData.get('category') ?? 'OTHER'),
      title: String(formData.get('title') ?? ''),
      description: String(formData.get('description') ?? ''),
      expiryDate: rawExpiry || null,
      isRequired: hasHrUpload
        ? String(formData.get('isRequired') ?? '') === 'true'
        : false,
      visibility: hasHrUpload
        ? (String(formData.get('visibility') ?? 'HR_AND_EMPLOYEE') as EmployeeDocumentVisibilityKey)
        : 'HR_AND_EMPLOYEE',
      changeNote: String(formData.get('changeNote') ?? ''),
    });

    if (!parsedMeta.success) {
      return {
        ok: false,
        error: parsedMeta.error.issues[0]?.message ?? 'Invalid document metadata.',
      };
    }

    const buffer = Buffer.from(await fileEntry.arrayBuffer());
    const data = await uploadEmployeeDocument({
      actor,
      workspaceId: actor.workspaceId,
      input: parsedMeta.data,
      file: {
        name: fileEntry.name,
        type: fileEntry.type,
        size: fileEntry.size,
        buffer,
      },
    });

    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to upload employee document.'),
    };
  }
}

export async function replaceEmployeeDocumentVersionAction(
  formData: FormData
): Promise<ActionResult<EmployeeDocumentDTO>> {
  try {
    const actor = await requireAuth();
    const fileEntry = formData.get('file');
    if (!(fileEntry instanceof File)) {
      return { ok: false, error: 'Please select a replacement file.' };
    }

    const documentId = String(formData.get('documentId') ?? '').trim();
    const parsedId = hrEntityIdSchema.safeParse(documentId);
    if (!parsedId.success) {
      return { ok: false, error: 'Invalid document ID.' };
    }

    const rawExpiry = formData.get('expiryDate');
    const parsedMeta = replaceDocumentVersionMetaSchema.safeParse({
      changeNote: String(formData.get('changeNote') ?? '').trim(),
      expiryDate:
        rawExpiry === null
          ? undefined
          : String(rawExpiry).trim() || null,
    });
    if (!parsedMeta.success) {
      return {
        ok: false,
        error:
          parsedMeta.error.issues[0]?.message ?? 'Invalid document metadata.',
      };
    }

    const allowHrUpload =
      hasPermission(actor, 'hr.view') &&
      (hasPermission(actor, 'hr.documents.upload') ||
        hasPermission(actor, 'hr.documents.manage'));
    const allowSelfUpload = canUserUploadSelfDocument(actor);

    const buffer = Buffer.from(await fileEntry.arrayBuffer());
    const data = await replaceEmployeeDocumentVersion({
      actor,
      workspaceId: actor.workspaceId,
      documentId: parsedId.data,
      allowHrUpload,
      allowSelfUpload,
      changeNote: parsedMeta.data.changeNote,
      expiryDate: parsedMeta.data.expiryDate,
      file: {
        name: fileEntry.name,
        type: fileEntry.type,
        size: fileEntry.size,
        buffer,
      },
    });

    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to upload replacement version.'),
    };
  }
}

export async function updateEmployeeDocumentMetaAction(input: {
  documentId: string;
  category?: EmployeeDocumentCategoryKey;
  title?: string;
  description?: string;
  expiryDate?: string | null;
  isRequired?: boolean;
  visibility?: EmployeeDocumentVisibilityKey;
}): Promise<ActionResult<EmployeeDocumentDTO>> {
  try {
    const { user, context } = await requireHrContext([
      'hr.documents.manage',
      'hr.documents.upload',
    ]);
    const parsed = updateEmployeeDocumentMetaSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid document metadata update.',
      };
    }
    const data = await updateEmployeeDocumentMetadata(
      user,
      context.workspaceId,
      parsed.data
    );
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to update document metadata.'),
    };
  }
}

export async function verifyEmployeeDocumentAction(input: {
  documentId: string;
  verificationStatus: EmployeeDocumentVerificationStatusKey;
  verificationNotes?: string;
}): Promise<ActionResult<EmployeeDocumentDTO>> {
  try {
    const { user, context } = await requireHrContext('hr.documents.verify');
    const parsed = verifyEmployeeDocumentSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid verification update.',
      };
    }
    const data = await verifyEmployeeDocument(
      user,
      context.workspaceId,
      parsed.data
    );
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to update verification status.'),
    };
  }
}

export async function archiveEmployeeDocumentAction(input: {
  documentId: string;
  archive: boolean;
}): Promise<ActionResult<EmployeeDocumentDTO>> {
  try {
    const { user, context } = await requireHrContext('hr.documents.archive');
    const parsed = archiveEmployeeDocumentSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid archive request.',
      };
    }
    const data = await archiveEmployeeDocument(
      user,
      context.workspaceId,
      parsed.data.documentId,
      parsed.data.archive
    );
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to archive document.'),
    };
  }
}

export async function sendDocumentExpiryReminderAction(
  documentId: string
): Promise<ActionResult> {
  try {
    const { user, context } = await requireHrContext([
      'hr.documents.manage',
      'hr.documents.verify',
    ]);
    const parsedId = hrEntityIdSchema.safeParse(documentId);
    if (!parsedId.success) {
      return { ok: false, error: 'Invalid document ID.' };
    }
    await sendDocumentExpiryReminderNotification(
      user,
      context.workspaceId,
      parsedId.data
    );
    return { ok: true, data: undefined };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to send expiry reminder.'),
    };
  }
}
