'use server';

import { getActionErrorMessage } from '@/lib/rbac';
import type { ActionResult } from '@/types';
import { requireDrivePortalPermission } from '../lib/authorization';
import { driveOverviewQuerySchema } from '../schemas';
import { loadDriveOverviewData } from '../services/overview.service';
import type { DriveOverviewDataDTO } from '../types';

export async function getDriveOverviewAction(
  rawInput?: unknown
): Promise<ActionResult<DriveOverviewDataDTO>> {
  try {
    await requireDrivePortalPermission('drive.portal.view');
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
