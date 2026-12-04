'use server';

import { getActionErrorMessage } from '@/lib/rbac';
import type { ActionResult } from '@/types';
import { requireFinanceContext } from '../lib/authorization';
import { listTransactionsQuerySchema } from '../schemas/reconciliation.schema';
import { getOrInitializeFinanceProfile } from '../services/finance-profile.service';
import { listUnifiedTransactionsForWorkspace } from '../services/gateway-transaction.service';
import type { GatewayTransactionsResponseDTO } from '../types';

export async function listUnifiedTransactionsAction(
  rawInput?: unknown
): Promise<ActionResult<GatewayTransactionsResponseDTO>> {
  try {
    const parsed = listTransactionsQuerySchema.safeParse(rawInput ?? {});
    if (!parsed.success) {
      return {
        ok: false,
        error:
          parsed.error.issues[0]?.message || 'Invalid transaction filter.',
      };
    }

    const { context } = await requireFinanceContext(
      'finance.transactions.view',
      parsed.data.workspaceId
    );
    const profile = await getOrInitializeFinanceProfile(context.workspaceId);
    const data = await listUnifiedTransactionsForWorkspace(
      context,
      profile,
      parsed.data
    );
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to load payment ledger.'),
    };
  }
}
