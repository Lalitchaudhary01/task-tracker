'use server';

import { getActionErrorMessage } from '@/lib/rbac';
import type { ActionResult } from '@/types';
import { requireFinanceContext } from '../lib/authorization';
import { financeWorkspaceQuerySchema } from '../schemas/finance-settings.schema';
import { loadFinanceOverviewData } from '../services/finance-dashboard.service';
import type { FinanceAccessContextDTO, FinanceOverviewDTO } from '../types';

export async function getMyFinanceSessionAction(
  rawInput?: unknown
): Promise<ActionResult<FinanceAccessContextDTO>> {
  try {
    const parsed = financeWorkspaceQuerySchema.safeParse(rawInput ?? {});
    if (!parsed.success) {
      return { ok: false, error: 'Invalid workspace query.' };
    }
    const { context } = await requireFinanceContext(
      'finance.overview.view',
      parsed.data.workspaceId
    );
    return { ok: true, data: context };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to verify Finance access.'),
    };
  }
}

export async function getFinanceOverviewAction(
  rawInput?: unknown
): Promise<ActionResult<FinanceOverviewDTO>> {
  try {
    const parsed = financeWorkspaceQuerySchema.safeParse(rawInput ?? {});
    if (!parsed.success) {
      return { ok: false, error: 'Invalid overview query parameters.' };
    }
    const { context } = await requireFinanceContext(
      'finance.overview.view',
      parsed.data.workspaceId
    );
    const data = await loadFinanceOverviewData(context);
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to load Finance overview.'),
    };
  }
}
