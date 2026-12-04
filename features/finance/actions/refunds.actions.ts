'use server';

import { revalidatePath } from 'next/cache';
import { getActionErrorMessage } from '@/lib/rbac';
import type { ActionResult } from '@/types';
import { requireFinanceContext } from '../lib/authorization';
import {
  initiateRefundSchema,
  listRefundsQuerySchema,
  moderateRefundSchema,
  requestRefundSchema,
} from '../schemas/refund.schema';
import { getOrInitializeFinanceProfile } from '../services/finance-profile.service';
import {
  initiateGatewayRefund,
  listRefundsForWorkspace,
  moderatePaymentRefund,
  requestPaymentRefund,
} from '../services/refund.service';
import type { PaymentRefundDTO, RefundsListResponseDTO } from '../types';

export async function listRefundsAction(
  rawInput?: unknown
): Promise<ActionResult<RefundsListResponseDTO>> {
  try {
    const parsed = listRefundsQuerySchema.safeParse(rawInput ?? {});
    if (!parsed.success) {
      return { ok: false, error: 'Invalid refund query parameters.' };
    }

    const { context } = await requireFinanceContext(
      'finance.refunds.view',
      parsed.data.workspaceId
    );
    const profile = await getOrInitializeFinanceProfile(context.workspaceId);
    const data = await listRefundsForWorkspace(context, profile, parsed.data);
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to load refunds.'),
    };
  }
}

export async function requestRefundAction(
  rawInput: unknown
): Promise<ActionResult<PaymentRefundDTO>> {
  try {
    const parsed = requestRefundSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message || 'Invalid refund request.',
      };
    }

    const { user, context } = await requireFinanceContext(
      'finance.refunds.request',
      parsed.data.workspaceId
    );
    const profile = await getOrInitializeFinanceProfile(context.workspaceId);
    const created = await requestPaymentRefund(
      user,
      context,
      profile,
      parsed.data
    );

    revalidatePath('/finance/overview');
    revalidatePath('/finance/refunds');
    revalidatePath('/finance/transactions');
    return { ok: true, data: created };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to submit refund request.'),
    };
  }
}

export async function moderateRefundAction(
  rawInput: unknown
): Promise<ActionResult<PaymentRefundDTO>> {
  try {
    const parsed = moderateRefundSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message || 'Invalid refund approval.',
      };
    }

    const { user, context } = await requireFinanceContext(
      'finance.refunds.approve',
      parsed.data.workspaceId
    );
    const profile = await getOrInitializeFinanceProfile(context.workspaceId);
    const updated = await moderatePaymentRefund(
      user,
      context,
      profile,
      parsed.data
    );

    revalidatePath('/finance/overview');
    revalidatePath('/finance/refunds');
    return { ok: true, data: updated };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to process refund decision.'),
    };
  }
}

export async function initiateRefundAction(
  rawInput: unknown
): Promise<ActionResult<PaymentRefundDTO>> {
  try {
    const parsed = initiateRefundSchema.safeParse(rawInput);
    if (!parsed.success) {
      return { ok: false, error: 'Invalid refund initiation payload.' };
    }

    const { user, context } = await requireFinanceContext(
      'finance.refunds.initiate',
      parsed.data.workspaceId
    );
    const profile = await getOrInitializeFinanceProfile(context.workspaceId);
    const updated = await initiateGatewayRefund(
      user,
      context,
      profile,
      parsed.data
    );

    revalidatePath('/finance/overview');
    revalidatePath('/finance/refunds');
    revalidatePath('/finance/transactions');
    revalidatePath('/finance/installments');
    revalidatePath('/finance/schedules');
    return { ok: true, data: updated };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to initiate Razorpay refund.'),
    };
  }
}
