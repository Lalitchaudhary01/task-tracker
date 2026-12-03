'use server';

import { getActionErrorMessage, requireAdmin } from '@/lib/rbac';
import type { ActionResult } from '@/types';
import { driveOverviewQuerySchema } from '../schemas';
import { loadDriveOverviewData } from '../services/overview.service';
import type { DriveOverviewDataDTO } from '../types';

export async function getDriveOverviewAction(
  rawInput?: unknown
): Promise<ActionResult<DriveOverviewDataDTO>> {
  try {
    await requireAdmin();
    const parsed = driveOverviewQuerySchema.safeParse(rawInput ?? {});
    if (!parsed.success) {
      return { ok: false, error: 'Invalid overview query parameters.' };
    }

    const data = await loadDriveOverviewData(parsed.data.workspaceId);
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to load Drive Management overview.'),
    };
  }
}
