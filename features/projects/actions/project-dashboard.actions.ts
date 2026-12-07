'use server';

import { getActionErrorMessage, requirePermission } from '@/lib/rbac';
import type { ActionResult } from '@/types';
import { getProjectDashboardSummaryService } from '../services/project-dashboard.service';
import type { ProjectDashboardSummary } from '../types/project.types';

export async function getProjectDashboardSummaryAction(): Promise<
  ActionResult<ProjectDashboardSummary>
> {
  try {
    const user = await requirePermission('projects.view');
    return await getProjectDashboardSummaryService(user);
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(
        err,
        'Failed to load project dashboard summary.'
      ),
    };
  }
}
