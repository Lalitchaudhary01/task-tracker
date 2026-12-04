'use server';

import { revalidatePath } from 'next/cache';
import { getActionErrorMessage } from '@/lib/rbac';
import type { ActionResult } from '@/types';
import { requireFinanceContext } from '../lib/authorization';
import {
  listInstallmentsQuerySchema,
  updateInstallmentDetailsSchema,
} from '../schemas/installment.schema';
import { getOrInitializeFinanceProfile } from '../services/finance-profile.service';
import {
  listInstallmentsForWorkspace,
  updateInstallmentDetails,
} from '../services/installment.service';
import type {
  InstallmentsListResponseDTO,
  PaymentInstallmentDTO,
} from '../types';

export async function listInstallmentsAction(
  rawInput?: unknown
): Promise<ActionResult<InstallmentsListResponseDTO>> {
  try {
    const parsed = listInstallmentsQuerySchema.safeParse(rawInput ?? {});
    if (!parsed.success) {
      return {
        ok: false,
        error:
          parsed.error.issues[0]?.message || 'Invalid installment filter.',
      };
    }

    const { context } = await requireFinanceContext(
      'finance.installments.view',
      parsed.data.workspaceId
    );
    const profile = await getOrInitializeFinanceProfile(context.workspaceId);
    const data = await listInstallmentsForWorkspace(
      context,
      profile,
      parsed.data
    );
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to load installments.'),
    };
  }
}

export async function updateInstallmentDetailsAction(
  rawInput: unknown
): Promise<ActionResult<PaymentInstallmentDTO>> {
  try {
    const parsed = updateInstallmentDetailsSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error:
          parsed.error.issues[0]?.message || 'Invalid installment update.',
      };
    }

    const { user, context } = await requireFinanceContext(
      'finance.installments.manage',
      parsed.data.workspaceId
    );
    const profile = await getOrInitializeFinanceProfile(context.workspaceId);
    const updated = await updateInstallmentDetails(
      user,
      context,
      profile,
      parsed.data
    );

    revalidatePath('/finance/overview');
    revalidatePath('/finance/schedules');
    revalidatePath('/finance/installments');
    return { ok: true, data: updated };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to update installment.'),
    };
  }
}
