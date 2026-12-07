'use server';

import { getActionErrorMessage } from '@/lib/rbac';
import type { ActionResult, EmploymentType } from '@/types';
import { requireHrContext } from '../lib/authorization';
import { updateHrSettingsSchema } from '../schemas/hr.schemas';
import { getHrSettings, updateHrSettings } from '../services/hr-settings.service';
import type { HrSettingsDTO } from '../types';

export async function getHrSettingsAction(): Promise<ActionResult<HrSettingsDTO>> {
  try {
    const { context } = await requireHrContext('hr.view');
    const data = await getHrSettings(context.workspaceId);
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to load HR settings.'),
    };
  }
}

export async function updateHrSettingsAction(input: {
  hrEmployeeCodePrefix: string;
  hrDefaultEmploymentType: EmploymentType;
  hrRequireReassignmentOnDeactivate: boolean;
}): Promise<ActionResult<HrSettingsDTO>> {
  try {
    const { user, context } = await requireHrContext('hr.manage_employees');
    const parsed = updateHrSettingsSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid HR settings.',
      };
    }
    const data = await updateHrSettings(user, context.workspaceId, parsed.data);
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to update HR settings.'),
    };
  }
}
