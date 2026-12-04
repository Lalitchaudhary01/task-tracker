'use server';

import { getActionErrorMessage } from '@/lib/rbac';
import type { ActionResult } from '@/types';
import { requireFinanceContext } from '../lib/authorization';
import { financeReportsQuerySchema } from '../schemas/finance-report.schema';
import { getOrInitializeFinanceProfile } from '../services/finance-profile.service';
import { loadFinanceReportsData } from '../services/finance-report.service';
import type { FinanceReportsResponseDTO } from '../types';

export async function loadFinanceReportsAction(
  rawInput?: unknown
): Promise<ActionResult<FinanceReportsResponseDTO>> {
  try {
    const parsed = financeReportsQuerySchema.safeParse(rawInput ?? {});
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message || 'Invalid report filter parameters.',
      };
    }

    const { context } = await requireFinanceContext(
      'finance.reports.view',
      parsed.data.workspaceId
    );
    const profile = await getOrInitializeFinanceProfile(context.workspaceId);
    const data = await loadFinanceReportsData(context, profile, parsed.data);
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Unable to load financial reports.'),
    };
  }
}
