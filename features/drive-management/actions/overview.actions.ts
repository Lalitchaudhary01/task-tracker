'use server';

import { getActionErrorMessage } from '@/lib/rbac';
import type { ActionResult } from '@/types';
import { requireDrivePortalPermission } from '../lib/authorization';
import { resolveDriveWorkspaceId } from '../repositories/drive.repository';
import { driveOverviewQuerySchema } from '../schemas';
import { loadDriveOverviewData } from '../services/overview.service';
import type { DriveOverviewDataDTO } from '../types';

export async function getDriveOverviewAction(
  rawInput?: unknown
): Promise<ActionResult<DriveOverviewDataDTO>> {
  try {
    const admin = await requireDrivePortalPermission('drive.portal.view');
    const parsed = driveOverviewQuerySchema.safeParse(rawInput ?? {});
    if (!parsed.success) {
      return { ok: false, error: 'Invalid overview query parameters.' };
    }

    const adminWorkspaceId = resolveDriveWorkspaceId(admin.workspaceId);
    if (parsed.data.workspaceId && parsed.data.workspaceId !== adminWorkspaceId) {
      return { ok: false, error: 'Forbidden: cross-workspace overview access denied.' };
    }

    const data = await loadDriveOverviewData(adminWorkspaceId);
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to load Drive Management overview.'),
    };
  }
}
