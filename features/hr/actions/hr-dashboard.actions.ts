'use server';

import { getActionErrorMessage } from '@/lib/rbac';
import type { ActionResult } from '@/types';
import { requireHrContext } from '../lib/authorization';
import { getHrOverviewMetrics } from '../services/hr-dashboard.service';
import type { HrOverviewMetricsDTO } from '../types';

export async function getHrOverviewMetricsAction(): Promise<
  ActionResult<HrOverviewMetricsDTO>
> {
  try {
    const { context } = await requireHrContext('hr.view');
    const data = await getHrOverviewMetrics(context.workspaceId);
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to load HR overview metrics.'),
    };
  }
}
