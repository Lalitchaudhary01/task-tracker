'use server';

import { requireAuth, getActionErrorMessage } from '@/lib/rbac';
import { DEFAULT_HR_WORKSPACE_ID } from '@/features/hr/constants/navigation';
import { requireHrContext } from '@/features/hr/lib/authorization';
import type { ActionResult } from '@/types';
import { upsertCompanyEventSchema } from '../../schemas';
import {
  deleteCompanyEvent,
  listCompanyEvents,
  upsertCompanyEvent,
} from '../../services/holidays-events.service';
import type { CompanyEventDTO } from '../../types';

export async function listCompanyEventsAction(
  fromDateKey?: string
): Promise<ActionResult<CompanyEventDTO[]>> {
  try {
    const user = await requireAuth();
    const workspaceId = user.workspaceId || DEFAULT_HR_WORKSPACE_ID;
    const events = await listCompanyEvents(workspaceId, fromDateKey);
    return { ok: true, data: events };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to load company events.'),
    };
  }
}

export async function upsertCompanyEventAction(
  input: unknown
): Promise<ActionResult<CompanyEventDTO>> {
  try {
    const { user, context } = await requireHrContext('hr.holidays.manage');
    const parsed = upsertCompanyEventSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid event details.',
      };
    }

    const saved = await upsertCompanyEvent({
      actor: user,
      workspaceId: context.workspaceId,
      id: parsed.data.id,
      title: parsed.data.title,
      description: parsed.data.description,
      eventType: parsed.data.eventType,
      startDateKey: parsed.data.startDateKey,
      startTime: parsed.data.startTime,
      endDateKey: parsed.data.endDateKey,
      endTime: parsed.data.endTime,
      isAllDay: parsed.data.isAllDay,
      location: parsed.data.location,
    });
    return { ok: true, data: saved };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to save event.'),
    };
  }
}

export async function deleteCompanyEventAction(
  eventId: string
): Promise<ActionResult<{ deleted: boolean }>> {
  try {
    const { user, context } = await requireHrContext('hr.holidays.manage');
    await deleteCompanyEvent({
      actor: user,
      workspaceId: context.workspaceId,
      eventId,
    });
    return { ok: true, data: { deleted: true } };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to delete company event.'),
    };
  }
}
