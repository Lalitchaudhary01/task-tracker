'use server';

import { revalidatePath } from 'next/cache';
import { getActionErrorMessage, requireAuth } from '@/lib/rbac';
import type { ActionResult } from '@/types';
import { requireFinanceContext } from '../lib/authorization';
import {
  contractIdQuerySchema,
  createContractSchema,
  listContractsQuerySchema,
  updateContractSchema,
} from '../schemas/contract.schema';
import {
  createContractDraft,
  getContractDetail,
  listContractsForWorkspace,
  updateContractDraft,
} from '../services/contract.service';
import { getOrInitializeFinanceProfile } from '../services/finance-profile.service';
import type {
  ContractsListResponseDTO,
  FinanceContractDetailDTO,
  FinanceContractSummaryDTO,
} from '../types';

export async function listContractsAction(
  rawInput?: unknown
): Promise<ActionResult<ContractsListResponseDTO>> {
  try {
    const parsed = listContractsQuerySchema.safeParse(rawInput ?? {});
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message || 'Invalid contracts query parameters.',
      };
    }

    const { context } = await requireFinanceContext(
      'finance.contracts.view',
      parsed.data.workspaceId
    );
    const profile = await getOrInitializeFinanceProfile(context.workspaceId);
    const data = await listContractsForWorkspace(context, profile, parsed.data);
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Unable to load contracts.'),
    };
  }
}

export async function getContractDetailAction(
  rawInput: unknown
): Promise<ActionResult<FinanceContractDetailDTO>> {
  try {
    const parsed = contractIdQuerySchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message || 'Invalid contract lookup parameters.',
      };
    }

    const { context } = await requireFinanceContext(
      'finance.contracts.view',
      parsed.data.workspaceId
    );
    const profile = await getOrInitializeFinanceProfile(context.workspaceId);
    const detail = await getContractDetail(
      context,
      profile,
      parsed.data.contractId
    );
    return { ok: true, data: detail };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Unable to load contract details.'),
    };
  }
}

export async function createContractDraftAction(
  rawInput: unknown
): Promise<ActionResult<FinanceContractSummaryDTO>> {
  try {
    const parsed = createContractSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message || 'Invalid contract draft payload.',
      };
    }

    const actor = await requireAuth();
    const { context } = await requireFinanceContext(
      'finance.contracts.create',
      parsed.data.workspaceId
    );
    const profile = await getOrInitializeFinanceProfile(context.workspaceId);
    const created = await createContractDraft(actor, context, profile, parsed.data);
    revalidatePath('/finance/contracts');
    revalidatePath('/finance/overview');
    revalidatePath('/finance/reports');
    return { ok: true, data: created };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Unable to create contract draft.'),
    };
  }
}

export async function updateContractDraftAction(
  rawInput: unknown
): Promise<ActionResult<FinanceContractSummaryDTO>> {
  try {
    const parsed = updateContractSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message || 'Invalid contract update payload.',
      };
    }

    const actor = await requireAuth();
    const { context } = await requireFinanceContext(
      'finance.contracts.update',
      parsed.data.workspaceId
    );
    const profile = await getOrInitializeFinanceProfile(context.workspaceId);
    const updated = await updateContractDraft(actor, context, profile, parsed.data);
    revalidatePath('/finance/contracts');
    revalidatePath('/finance/overview');
    revalidatePath('/finance/reports');
    return { ok: true, data: updated };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Unable to update contract.'),
    };
  }
}
