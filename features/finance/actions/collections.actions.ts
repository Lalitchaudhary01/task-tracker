'use server';

import { revalidatePath } from 'next/cache';
import { getActionErrorMessage, requireAuth } from '@/lib/rbac';
import type { ActionResult } from '@/types';
import { requireFinanceContext } from '../lib/authorization';
import {
  assignCollectionEmployeeSchema,
  listCollectionsQuerySchema,
  toggleInstallmentDisputeSchema,
} from '../schemas/collection.schema';
import {
  assignInstallmentCollectionEmployee,
  loadCollectionsDashboard,
  toggleInstallmentDisputeStatus,
} from '../services/collection.service';
import { getOrInitializeFinanceProfile } from '../services/finance-profile.service';
import type { CollectionsDashboardResponseDTO } from '../types';

export async function loadCollectionsDashboardAction(
  rawInput?: unknown
): Promise<ActionResult<CollectionsDashboardResponseDTO>> {
  try {
    const parsed = listCollectionsQuerySchema.safeParse(rawInput ?? {});
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message || 'Invalid collections filter parameters.',
      };
    }

    const { context } = await requireFinanceContext(
      'finance.collections.view',
      parsed.data.workspaceId
    );
    const profile = await getOrInitializeFinanceProfile(context.workspaceId);
    const data = await loadCollectionsDashboard(context, profile, parsed.data);
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Unable to load collections dashboard.'),
    };
  }
}

export async function assignCollectionEmployeeAction(
  rawInput: unknown
): Promise<ActionResult<{ message: string }>> {
  try {
    const parsed = assignCollectionEmployeeSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message || 'Invalid collection assignment payload.',
      };
    }

    const actor = await requireAuth();
    const { context } = await requireFinanceContext(
      'finance.collections.assign',
      parsed.data.workspaceId
    );

    await assignInstallmentCollectionEmployee(actor, context, parsed.data);
    revalidatePath('/finance/collections');
    revalidatePath('/finance/collections/activity');
    return { ok: true, data: { message: 'Collection owner updated.' } };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Unable to update collection assignee.'),
    };
  }
}

export async function toggleInstallmentDisputeAction(
  rawInput: unknown
): Promise<ActionResult<{ message: string }>> {
  try {
    const parsed = toggleInstallmentDisputeSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message || 'Invalid dispute hold payload.',
      };
    }

    const actor = await requireAuth();
    const { context } = await requireFinanceContext(
      'finance.collections.manage',
      parsed.data.workspaceId
    );

    await toggleInstallmentDisputeStatus(actor, context, parsed.data);
    revalidatePath('/finance/collections');
    revalidatePath('/finance/collections/reminders');
    revalidatePath('/finance/collections/activity');
    return {
      ok: true,
      data: {
        message: parsed.data.activeDispute
          ? 'Payment dispute flag enabled and pending reminders cancelled.'
          : 'Payment dispute flag cleared.',
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Unable to update dispute status.'),
    };
  }
}
