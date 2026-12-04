'use server';

import { revalidatePath } from 'next/cache';
import { getActionErrorMessage } from '@/lib/rbac';
import type { ActionResult } from '@/types';
import { requireFinanceContext } from '../lib/authorization';
import {
  cancelPaymentLinkSchema,
  createPaymentLinkSchema,
  listPaymentLinksQuerySchema,
  sharePaymentLinkSchema,
} from '../schemas/payment-link.schema';
import { getOrInitializeFinanceProfile } from '../services/finance-profile.service';
import {
  cancelPaymentLink,
  createPaymentLinkForInstallment,
  listPaymentLinksForWorkspace,
  recordPaymentLinkShare,
} from '../services/payment-link.service';
import type {
  FinancePaymentLinkDTO,
  PaymentLinksListResponseDTO,
} from '../types';

export async function listPaymentLinksAction(
  rawInput?: unknown
): Promise<ActionResult<PaymentLinksListResponseDTO>> {
  try {
    const parsed = listPaymentLinksQuerySchema.safeParse(rawInput ?? {});
    if (!parsed.success) {
      return {
        ok: false,
        error:
          parsed.error.issues[0]?.message || 'Invalid payment link query.',
      };
    }

    const { context } = await requireFinanceContext(
      'finance.paymentLinks.view',
      parsed.data.workspaceId
    );
    const profile = await getOrInitializeFinanceProfile(context.workspaceId);
    const data = await listPaymentLinksForWorkspace(
      context,
      profile,
      parsed.data
    );
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to load payment links.'),
    };
  }
}

export async function createPaymentLinkAction(
  rawInput: unknown
): Promise<ActionResult<FinancePaymentLinkDTO>> {
  try {
    const parsed = createPaymentLinkSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error:
          parsed.error.issues[0]?.message || 'Invalid payment link payload.',
      };
    }

    const { user, context } = await requireFinanceContext(
      'finance.paymentLinks.create',
      parsed.data.workspaceId
    );
    const profile = await getOrInitializeFinanceProfile(context.workspaceId);
    const created = await createPaymentLinkForInstallment(
      user,
      context,
      profile,
      parsed.data
    );

    revalidatePath('/finance/overview');
    revalidatePath('/finance/payment-links');
    revalidatePath('/finance/installments');
    return { ok: true, data: created };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to create payment link.'),
    };
  }
}

export async function cancelPaymentLinkAction(
  rawInput: unknown
): Promise<ActionResult<FinancePaymentLinkDTO>> {
  try {
    const parsed = cancelPaymentLinkSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error:
          parsed.error.issues[0]?.message || 'Invalid cancel link request.',
      };
    }

    const { user, context } = await requireFinanceContext(
      'finance.paymentLinks.cancel',
      parsed.data.workspaceId
    );
    const profile = await getOrInitializeFinanceProfile(context.workspaceId);
    const updated = await cancelPaymentLink(user, context, profile, parsed.data);

    revalidatePath('/finance/overview');
    revalidatePath('/finance/payment-links');
    return { ok: true, data: updated };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to cancel payment link.'),
    };
  }
}

export async function sharePaymentLinkAction(
  rawInput: unknown
): Promise<
  ActionResult<{ link: FinancePaymentLinkDTO; deliveryMessage: string }>
> {
  try {
    const parsed = sharePaymentLinkSchema.safeParse(rawInput);
    if (!parsed.success) {
      return { ok: false, error: 'Invalid share request.' };
    }

    const { user, context } = await requireFinanceContext(
      'finance.paymentLinks.view',
      parsed.data.workspaceId
    );
    const profile = await getOrInitializeFinanceProfile(context.workspaceId);
    const result = await recordPaymentLinkShare(
      user,
      context,
      profile,
      parsed.data
    );

    revalidatePath('/finance/payment-links');
    return { ok: true, data: result };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to record link delivery.'),
    };
  }
}
