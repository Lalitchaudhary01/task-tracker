'use server';

import { revalidatePath } from 'next/cache';
import { getActionErrorMessage, requireAuth } from '@/lib/rbac';
import type { ActionResult } from '@/types';
import { requireFinanceContext } from '../lib/authorization';
import {
  contractWorkflowActionSchema,
  resolveContractMismatchSchema,
} from '../schemas/contract.schema';
import {
  executeContractWorkflowAction,
  resolveContractScheduleMismatch,
} from '../services/contract-approval.service';
import type { ContractStatus, FinanceCapability } from '../types';

export async function runContractWorkflowAction(
  rawInput: unknown
): Promise<ActionResult<{ previousStatus: ContractStatus; newStatus: ContractStatus }>> {
  try {
    const parsed = contractWorkflowActionSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message || 'Invalid contract workflow request.',
      };
    }

    const capMap: Record<
      typeof parsed.data.action,
      FinanceCapability
    > = {
      SUBMIT: 'finance.contracts.submit',
      APPROVE: 'finance.contracts.approve',
      REJECT: 'finance.contracts.reject',
      ACTIVATE: 'finance.contracts.activate',
      TERMINATE: 'finance.contracts.terminate',
      ARCHIVE: 'finance.contracts.archive',
    };

    const actor = await requireAuth();
    const { context } = await requireFinanceContext(
      capMap[parsed.data.action],
      parsed.data.workspaceId
    );
    const res = await executeContractWorkflowAction(actor, context, parsed.data);
    revalidatePath('/finance/contracts');
    revalidatePath('/finance/overview');
    revalidatePath('/finance/reports');
    return { ok: true, data: res };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Unable to execute contract workflow action.'),
    };
  }
}

export async function resolveContractMismatchAction(
  rawInput: unknown
): Promise<ActionResult<{ message: string }>> {
  try {
    const parsed = resolveContractMismatchSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message || 'Invalid mismatch resolution input.',
      };
    }

    const actor = await requireAuth();
    const { context } = await requireFinanceContext(
      'finance.contracts.update',
      parsed.data.workspaceId
    );
    await resolveContractScheduleMismatch(actor, context, parsed.data);
    revalidatePath('/finance/contracts');
    revalidatePath('/finance/overview');
    return {
      ok: true,
      data: { message: 'Contract-schedule mismatch reconciled in audit history.' },
    };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(
        err,
        'Unable to resolve contract-schedule mismatch.'
      ),
    };
  }
}
