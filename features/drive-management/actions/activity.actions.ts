'use server';

import { getActionErrorMessage } from '@/lib/rbac';
import type { ActionResult } from '@/types';
import { requireDrivePortalPermission } from '../lib/authorization';
import { recordDriveActivityLog } from '../lib/audit';
import { activityLogsFilterSchema } from '../schemas';
import {
  buildActivityLogsCsv,
  loadAdminActivityLogsData,
} from '../services/activity-logs.service';
import type {
  DriveActivityLogRowDTO,
  DriveActivityLogsPageDataDTO,
} from '../types';

export async function listActivityLogsAction(
  rawFilters?: unknown
): Promise<ActionResult<DriveActivityLogsPageDataDTO>> {
  try {
    await requireDrivePortalPermission('drive.security.view');
    const parsed = activityLogsFilterSchema.safeParse(rawFilters ?? {});
    if (!parsed.success) {
      return { ok: false, error: 'Invalid activity log filter parameters.' };
    }
    const { pageData } = await loadAdminActivityLogsData(parsed.data);
    return { ok: true, data: pageData };
  } catch (err) {
    return { ok: false, error: getActionErrorMessage(err) };
  }
}

export async function getActivityLogDetailsAction(
  logId: string
): Promise<ActionResult<DriveActivityLogRowDTO>> {
  try {
    await requireDrivePortalPermission('drive.security.view');
    const { allMatched } = await loadAdminActivityLogsData({
      workspaceId: 'default',
      page: 1,
      pageSize: 200,
    });
    const found = allMatched.find((row) => row.id === logId);
    if (!found) {
      return { ok: false, error: 'Activity log event not found.' };
    }
    return { ok: true, data: found };
  } catch (err) {
    return { ok: false, error: getActionErrorMessage(err) };
  }
}

export async function exportActivityLogsAction(rawFilters?: unknown): Promise<
  ActionResult<{ filename: string; csvContent: string; rowCount: number }>
> {
  try {
    const admin = await requireDrivePortalPermission('drive.security.view');
    const parsed = activityLogsFilterSchema.safeParse(rawFilters ?? {});
    if (!parsed.success) {
      return { ok: false, error: 'Invalid activity export parameters.' };
    }

    const { allMatched } = await loadAdminActivityLogsData(parsed.data);
    const csvContent = buildActivityLogsCsv(allMatched);
    const dateSlug = new Date().toISOString().slice(0, 10);

    await recordDriveActivityLog({
      workspaceId: 'default',
      actorId: admin.id,
      action: 'ACTIVITY_LOGS_EXPORTED',
      targetLabel: `Exported Drive Activity Logs CSV (${allMatched.length} events)`,
      metadata: {
        rowCount: allMatched.length,
        category: parsed.data.category,
        outcome: parsed.data.outcome,
      },
    });

    return {
      ok: true,
      data: {
        filename: `arthovista-drive-activity-logs-${dateSlug}.csv`,
        csvContent,
        rowCount: allMatched.length,
      },
    };
  } catch (err) {
    return { ok: false, error: getActionErrorMessage(err) };
  }
}
