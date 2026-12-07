'use server';

import { revalidatePath } from 'next/cache';
import { getActionErrorMessage } from '@/lib/rbac';
import type { ActionResult } from '@/types';
import { requireFinanceContext } from '../lib/authorization';
import { financeWorkspaceQuerySchema } from '../schemas/finance-settings.schema';
import {
  updateClientCommunicationPrefSchema,
  updateReminderSettingsSchema,
} from '../schemas/reminder-settings.schema';
import {
  loadReminderSettingsPageData,
  updateClientCommunicationPreference,
  updateReminderSettings,
} from '../services/collection.service';
import { getOrInitializeFinanceProfile } from '../services/finance-profile.service';
import type {
  ClientCommunicationPreferenceDTO,
  FinanceReminderSettingsDTO,
  ReminderSettingsPageResponseDTO,
} from '../types';

export async function loadReminderSettingsAction(
  workspaceId?: string
): Promise<ActionResult<ReminderSettingsPageResponseDTO>> {
  try {
    const parsed = financeWorkspaceQuerySchema.safeParse({ workspaceId });
    if (!parsed.success) {
      return { ok: false, error: 'Invalid workspace identifier.' };
    }
    const { context } = await requireFinanceContext(
      'finance.collections.view',
      parsed.data.workspaceId
    );
    const profile = await getOrInitializeFinanceProfile(context.workspaceId);
    const data = await loadReminderSettingsPageData(context, profile);
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Unable to load reminder settings.'),
    };
  }
}

export async function updateReminderSettingsAction(
  rawInput: unknown
): Promise<ActionResult<FinanceReminderSettingsDTO>> {
  try {
    const parsed = updateReminderSettingsSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message || 'Invalid reminder settings payload.',
      };
    }

    const { user: actor, context } = await requireFinanceContext(
      'finance.reminders.configure',
      parsed.data.workspaceId
    );
    const updated = await updateReminderSettings(actor, context, parsed.data);
    revalidatePath('/finance/collections/settings');
    revalidatePath('/finance/collections/reminders');
    return { ok: true, data: updated };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Unable to update reminder settings.'),
    };
  }
}

export async function updateClientCommunicationPrefAction(
  rawInput: unknown
): Promise<ActionResult<ClientCommunicationPreferenceDTO>> {
  try {
    const parsed = updateClientCommunicationPrefSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message || 'Invalid communication preference payload.',
      };
    }

    const { user: actor, context } = await requireFinanceContext(
      'finance.collections.manage',
      parsed.data.workspaceId
    );
    const updated = await updateClientCommunicationPreference(
      actor,
      context,
      parsed.data
    );
    revalidatePath('/finance/collections/settings');
    revalidatePath('/finance/collections');
    revalidatePath('/finance/collections/activity');
    return { ok: true, data: updated };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(
        err,
        'Unable to update client communication preference.'
      ),
    };
  }
}
