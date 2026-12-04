'use server';

import { revalidatePath } from 'next/cache';
import { getActionErrorMessage, requireAuth } from '@/lib/rbac';
import type { ActionResult } from '@/types';
import { requireFinanceContext } from '../lib/authorization';
import {
  addCollectionFollowUpNoteSchema,
  listCollectionActivityQuerySchema,
} from '../schemas/collection.schema';
import {
  addCollectionFollowUpNote,
  listCollectionActivities,
} from '../services/collection-activity.service';
import { getOrInitializeFinanceProfile } from '../services/finance-profile.service';
import type {
  CollectionActivityResponseDTO,
  FinanceCollectionActivityDTO,
} from '../types';

export async function listCollectionActivitiesAction(
  rawInput?: unknown
): Promise<ActionResult<CollectionActivityResponseDTO>> {
  try {
    const parsed = listCollectionActivityQuerySchema.safeParse(rawInput ?? {});
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message || 'Invalid activity query parameters.',
      };
    }

    const { context } = await requireFinanceContext(
      'finance.reminders.viewActivity',
      parsed.data.workspaceId
    );
    const profile = await getOrInitializeFinanceProfile(context.workspaceId);
    const data = await listCollectionActivities(context, profile, parsed.data);
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Unable to load collection activity.'),
    };
  }
}

export async function addCollectionFollowUpNoteAction(
  rawInput: unknown
): Promise<ActionResult<FinanceCollectionActivityDTO>> {
  try {
    const parsed = addCollectionFollowUpNoteSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message || 'Invalid follow-up note input.',
      };
    }

    const actor = await requireAuth();
    const { context } = await requireFinanceContext(
      'finance.collections.addNote',
      parsed.data.workspaceId
    );
    const created = await addCollectionFollowUpNote(actor, context, parsed.data);
    revalidatePath('/finance/collections/activity');
    revalidatePath('/finance/collections');
    return { ok: true, data: created };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Unable to save follow-up note.'),
    };
  }
}
