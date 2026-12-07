'use server';

import { getActionErrorMessage, requireAuth } from '@/lib/rbac';
import type { ActionResult, WorkspaceNote } from '@/types';
import {
  createNoteSchema,
  entityIdSchema,
  updateNoteSchema,
} from '../schemas';
import {
  createNoteService,
  deleteNoteService,
  updateNoteService,
} from '../services/task-notes.service';
import type { CreateNoteInput, UpdateNoteInput } from '../types/task.types';

export async function createNoteAction(
  input: CreateNoteInput
): Promise<ActionResult<WorkspaceNote>> {
  try {
    const user = await requireAuth();
    if (user.roleName === 'VIEWER') {
      return { ok: false, error: 'Forbidden: viewers have read-only access.' };
    }

    const parsed = createNoteSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error:
          parsed.error.issues[0]?.message ?? 'Invalid workspace note payload.',
      };
    }

    return await createNoteService(user, parsed.data);
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to create note.'),
    };
  }
}

export async function updateNoteAction(
  noteId: string,
  updates: UpdateNoteInput
): Promise<ActionResult<WorkspaceNote>> {
  try {
    const user = await requireAuth();
    if (user.roleName === 'VIEWER') {
      return { ok: false, error: 'Forbidden: viewers have read-only access.' };
    }

    const parsedId = entityIdSchema.safeParse(noteId);
    const parsed = updateNoteSchema.safeParse(updates);
    if (!parsedId.success || !parsed.success) {
      return {
        ok: false,
        error:
          parsedId.error?.issues[0]?.message ??
          parsed.error?.issues[0]?.message ??
          'Invalid workspace note payload.',
      };
    }

    return await updateNoteService(user, parsedId.data, parsed.data);
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to update note.'),
    };
  }
}

export async function deleteNoteAction(noteId: string): Promise<ActionResult> {
  try {
    const user = await requireAuth();

    const parsedId = entityIdSchema.safeParse(noteId);
    if (!parsedId.success) {
      return {
        ok: false,
        error: parsedId.error.issues[0]?.message ?? 'Invalid note ID.',
      };
    }

    return await deleteNoteService(user, parsedId.data);
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to delete note.'),
    };
  }
}
