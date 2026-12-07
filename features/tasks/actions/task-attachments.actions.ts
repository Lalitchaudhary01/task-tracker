'use server';

import { getActionErrorMessage, requireAuth } from '@/lib/rbac';
import type { ActionResult, Task } from '@/types';
import {
  addTaskAttachmentSchema,
  deleteTaskAttachmentSchema,
} from '../schemas';
import {
  addTaskAttachmentService,
  deleteTaskAttachmentService,
} from '../services/task-attachments.service';

export async function addTaskAttachmentAction(input: {
  taskId: string;
  name: string;
  size: string;
  type: string;
  mimeType?: string;
  dataBase64?: string;
}): Promise<ActionResult<Task>> {
  try {
    const user = await requireAuth();

    if (user.roleName === 'VIEWER') {
      return { ok: false, error: 'Forbidden: Viewer accounts are read-only.' };
    }

    const parsedAttachment = addTaskAttachmentSchema.safeParse(input);
    if (!parsedAttachment.success) {
      return {
        ok: false,
        error:
          parsedAttachment.error.issues[0]?.message ??
          'Invalid task attachment payload.',
      };
    }

    return await addTaskAttachmentService(user, parsedAttachment.data);
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to add attachment.'),
    };
  }
}

export async function deleteTaskAttachmentAction(input: {
  taskId: string;
  attachmentId: string;
}): Promise<ActionResult<Task>> {
  try {
    const user = await requireAuth();

    if (user.roleName === 'VIEWER') {
      return { ok: false, error: 'Forbidden: Viewer accounts are read-only.' };
    }

    const parsed = deleteTaskAttachmentSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error:
          parsed.error.issues[0]?.message ??
          'Invalid task attachment identifier.',
      };
    }

    return await deleteTaskAttachmentService(user, parsed.data);
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to remove attachment.'),
    };
  }
}
