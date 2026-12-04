'use server';

import { getActionErrorMessage, requireAuth } from '@/lib/rbac';
import type { ActionResult } from '@/types';
import { requireFinanceContext } from '../lib/authorization';
import { financeExportRequestSchema } from '../schemas/finance-report.schema';
import { generateFinanceReportExport } from '../services/finance-export.service';
import { getOrInitializeFinanceProfile } from '../services/finance-profile.service';

export async function exportFinanceReportAction(
  rawInput: unknown
): Promise<
  ActionResult<{
    fileName: string;
    mimeType: string;
    contentBase64: string;
    rowCount: number;
  }>
> {
  try {
    const parsed = financeExportRequestSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message || 'Invalid report export request.',
      };
    }

    const actor = await requireAuth();
    const { context } = await requireFinanceContext(
      'finance.reports.export',
      parsed.data.workspaceId
    );
    const profile = await getOrInitializeFinanceProfile(context.workspaceId);
    const exported = await generateFinanceReportExport(
      actor,
      context,
      profile,
      parsed.data
    );
    return { ok: true, data: exported };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Unable to export financial report.'),
    };
  }
}
