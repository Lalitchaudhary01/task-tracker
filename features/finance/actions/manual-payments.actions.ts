'use server';

import { revalidatePath } from 'next/cache';
import { getActionErrorMessage } from '@/lib/rbac';
import type { ActionResult } from '@/types';
import { requireFinanceContext } from '../lib/authorization';
import {
  recordManualPaymentSchema,
  rejectManualPaymentSchema,
  verifyManualPaymentSchema,
} from '../schemas/manual-payment.schema';
import { getOrInitializeFinanceProfile } from '../services/finance-profile.service';
import {
  recordManualPayment,
  rejectManualPayment,
  verifyManualPayment,
} from '../services/manual-payment.service';
import type { ManualPaymentRecordDTO } from '../types';

export async function recordManualPaymentAction(
  rawInput: unknown
): Promise<ActionResult<ManualPaymentRecordDTO>> {
  try {
    const parsed = recordManualPaymentSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error:
          parsed.error.issues[0]?.message || 'Invalid manual payment entry.',
      };
    }

    const { user, context } = await requireFinanceContext(
      'finance.payments.record',
      parsed.data.workspaceId
    );
    const profile = await getOrInitializeFinanceProfile(context.workspaceId);
    const created = await recordManualPayment(
      user,
      context,
      profile,
      parsed.data
    );

    revalidatePath('/finance/overview');
    revalidatePath('/finance/schedules');
    revalidatePath('/finance/installments');
    return { ok: true, data: created };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to record manual payment.'),
    };
  }
}

export async function verifyManualPaymentAction(
  rawInput: unknown
): Promise<ActionResult<ManualPaymentRecordDTO>> {
  try {
    const parsed = verifyManualPaymentSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error:
          parsed.error.issues[0]?.message || 'Invalid verification payload.',
      };
    }

    const { user, context } = await requireFinanceContext(
      'finance.payments.verify',
      parsed.data.workspaceId
    );
    const profile = await getOrInitializeFinanceProfile(context.workspaceId);
    const verified = await verifyManualPayment(
      user,
      context,
      profile,
      parsed.data
    );

    revalidatePath('/finance/overview');
    revalidatePath('/finance/schedules');
    revalidatePath('/finance/installments');
    return { ok: true, data: verified };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to verify manual payment.'),
    };
  }
}

export async function rejectManualPaymentAction(
  rawInput: unknown
): Promise<ActionResult<ManualPaymentRecordDTO>> {
  try {
    const parsed = rejectManualPaymentSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error:
          parsed.error.issues[0]?.message || 'Invalid rejection payload.',
      };
    }

    const { user, context } = await requireFinanceContext(
      'finance.payments.verify',
      parsed.data.workspaceId
    );
    const profile = await getOrInitializeFinanceProfile(context.workspaceId);
    const rejected = await rejectManualPayment(
      user,
      context,
      profile,
      parsed.data
    );

    revalidatePath('/finance/overview');
    revalidatePath('/finance/schedules');
    revalidatePath('/finance/installments');
    return { ok: true, data: rejected };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to reject manual payment.'),
    };
  }
}
