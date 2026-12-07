'use server';

import { getActionErrorMessage, requirePermission } from '@/lib/rbac';
import type { ActionResult } from '@/types';
import { generateAuthorizedTasksReportCsvService } from '../services/reports.service';

export async function exportTasksReportAction(): Promise<
  ActionResult<{ filename: string; csvContent: string; rowCount: number }>
> {
  try {
    const user = await requirePermission(['analytics.view', 'analytics.team_view']);
    const data = await generateAuthorizedTasksReportCsvService(user);
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to export tasks report.'),
    };
  }
}
