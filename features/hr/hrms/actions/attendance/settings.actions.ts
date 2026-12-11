'use server';

import { getActionErrorMessage } from '@/lib/rbac';
import { requireHrContext } from '@/features/hr/lib/authorization';
import type { ActionResult } from '@/types';
import { updateHrmsPolicySchema } from '../../schemas';
import {
  getOrInitHrmsPolicy,
  updateHrmsPolicy,
} from '../../services/attendance/policy.service';
import type { HrmsPolicySettingsDTO } from '../../types';

export async function getHrmsPolicyAction(): Promise<
  ActionResult<HrmsPolicySettingsDTO>
> {
  try {
    const { context } = await requireHrContext([
      'hr.attendance.view',
      'hr.attendance.manage',
    ]);
    const policy = await getOrInitHrmsPolicy(context.workspaceId);
    return { ok: true, data: policy };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to load HRMS policy settings.'),
    };
  }
}

export async function updateHrmsPolicyAction(
  input: unknown
): Promise<ActionResult<HrmsPolicySettingsDTO>> {
  try {
    const { user, context } = await requireHrContext('hr.attendance.manage');
    const parsed = updateHrmsPolicySchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid policy settings.',
      };
    }

    const updated = await updateHrmsPolicy(user, context.workspaceId, parsed.data);
    return { ok: true, data: updated };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to update HRMS policy settings.'),
    };
  }
}
