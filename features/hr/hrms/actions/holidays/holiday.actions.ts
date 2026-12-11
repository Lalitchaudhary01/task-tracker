'use server';

import { requireAuth, getActionErrorMessage } from '@/lib/rbac';
import { DEFAULT_HR_WORKSPACE_ID } from '@/features/hr/constants/navigation';
import { requireHrContext } from '@/features/hr/lib/authorization';
import type { ActionResult } from '@/types';
import { upsertHolidaySchema } from '../../schemas';
import {
  deleteHoliday,
  listHolidays,
  upsertHoliday,
} from '../../services/holidays-events.service';
import type { HolidayDTO } from '../../types';

export async function listHolidaysAction(
  year?: number
): Promise<ActionResult<HolidayDTO[]>> {
  try {
    const user = await requireAuth();
    const workspaceId = user.workspaceId || DEFAULT_HR_WORKSPACE_ID;
    const holidays = await listHolidays(workspaceId, year);
    return { ok: true, data: holidays };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to load holidays.'),
    };
  }
}

export async function upsertHolidayAction(
  input: unknown
): Promise<ActionResult<HolidayDTO>> {
  try {
    const { user, context } = await requireHrContext('hr.holidays.manage');
    const parsed = upsertHolidaySchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid holiday input.',
      };
    }

    const holiday = await upsertHoliday({
      actor: user,
      workspaceId: context.workspaceId,
      id: parsed.data.id,
      name: parsed.data.name,
      dateKey: parsed.data.dateKey,
      type: parsed.data.type,
      description: parsed.data.description,
      isOptional: parsed.data.isOptional,
    });
    return { ok: true, data: holiday };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to save holiday.'),
    };
  }
}

export async function deleteHolidayAction(
  holidayId: string
): Promise<ActionResult<{ deleted: boolean }>> {
  try {
    const { user, context } = await requireHrContext('hr.holidays.manage');
    await deleteHoliday({
      actor: user,
      workspaceId: context.workspaceId,
      holidayId,
    });
    return { ok: true, data: { deleted: true } };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to delete holiday.'),
    };
  }
}
