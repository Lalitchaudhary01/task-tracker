'use server';

import { revalidatePath } from 'next/cache';
import { getActionErrorMessage } from '@/lib/rbac';
import type { ActionResult } from '@/types';
import { requireFinanceContext } from '../lib/authorization';
import {
  reconciliationQuerySchema,
  resolveReconciliationIssueSchema,
} from '../schemas/reconciliation.schema';
import { getOrInitializeFinanceProfile } from '../services/finance-profile.service';
import {
  loadReconciliationData,
  resolveReconciliationIssue,
  runPaymentReconciliationScan,
} from '../services/reconciliation.service';
import type {
  PaymentReconciliationIssueDTO,
  ReconciliationResponseDTO,
} from '../types';

export async function getReconciliationDataAction(
  rawInput?: unknown
): Promise<ActionResult<ReconciliationResponseDTO>> {
  try {
    const parsed = reconciliationQuerySchema.safeParse(rawInput ?? {});
    if (!parsed.success) {
      return { ok: false, error: 'Invalid reconciliation query.' };
    }

    const { context } = await requireFinanceContext(
      'finance.reconciliation.view',
      parsed.data.workspaceId
    );
    const profile = await getOrInitializeFinanceProfile(context.workspaceId);
    const data = await loadReconciliationData(context, profile, parsed.data);
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(
        err,
        'Failed to load payment reconciliation records.'
      ),
    };
  }
}

export async function runReconciliationScanAction(
  rawInput?: unknown
): Promise<
  ActionResult<{ createdCount: number; data: ReconciliationResponseDTO }>
> {
  try {
    const parsed = reconciliationQuerySchema.safeParse(rawInput ?? {});
    if (!parsed.success) {
      return { ok: false, error: 'Invalid workspace query.' };
    }

    const { user, context } = await requireFinanceContext(
      'finance.reconciliation.resolve',
      parsed.data.workspaceId
    );
    const profile = await getOrInitializeFinanceProfile(context.workspaceId);
    const result = await runPaymentReconciliationScan(user, context, profile);

    revalidatePath('/finance/overview');
    revalidatePath('/finance/transactions');
    return { ok: true, data: result };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(
        err,
        'Failed to execute reconciliation check.'
      ),
    };
  }
}

export async function resolveReconciliationIssueAction(
  rawInput: unknown
): Promise<ActionResult<PaymentReconciliationIssueDTO>> {
  try {
    const parsed = resolveReconciliationIssueSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error:
          parsed.error.issues[0]?.message || 'Invalid resolution input.',
      };
    }

    const { user, context } = await requireFinanceContext(
      'finance.reconciliation.resolve',
      parsed.data.workspaceId
    );
    const profile = await getOrInitializeFinanceProfile(context.workspaceId);
    const updated = await resolveReconciliationIssue(
      user,
      context,
      profile,
      parsed.data
    );

    revalidatePath('/finance/overview');
    revalidatePath('/finance/transactions');
    return { ok: true, data: updated };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(
        err,
        'Failed to update reconciliation issue.'
      ),
    };
  }
}
