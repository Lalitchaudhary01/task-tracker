'use server';

import { revalidatePath } from 'next/cache';
import { getActionErrorMessage } from '@/lib/rbac';
import type { ActionResult } from '@/types';
import { requireFinanceContext } from '../lib/authorization';
import {
  cancelPaymentScheduleSchema,
  createPaymentScheduleSchema,
  listSchedulesQuerySchema,
  scheduleIdQuerySchema,
  updatePaymentScheduleSchema,
} from '../schemas/payment-schedule.schema';
import { getOrInitializeFinanceProfile } from '../services/finance-profile.service';
import {
  activateDraftPaymentSchedule,
  cancelPaymentSchedule,
  createPaymentSchedule,
  getPaymentScheduleDetail,
  listPaymentSchedulesForWorkspace,
  updatePaymentSchedule,
} from '../services/payment-schedule.service';
import type {
  PaymentScheduleDetailDTO,
  PaymentSchedulesListResponseDTO,
} from '../types';

export async function listPaymentSchedulesAction(
  rawInput?: unknown
): Promise<ActionResult<PaymentSchedulesListResponseDTO>> {
  try {
    const parsed = listSchedulesQuerySchema.safeParse(rawInput ?? {});
    if (!parsed.success) {
      return {
        ok: false,
        error:
          parsed.error.issues[0]?.message || 'Invalid schedule filter query.',
      };
    }

    const { context } = await requireFinanceContext(
      'finance.schedules.view',
      parsed.data.workspaceId
    );
    const profile = await getOrInitializeFinanceProfile(context.workspaceId);
    const data = await listPaymentSchedulesForWorkspace(
      context,
      profile,
      parsed.data
    );
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to load payment schedules.'),
    };
  }
}

export async function getPaymentScheduleDetailAction(
  rawInput: unknown
): Promise<ActionResult<PaymentScheduleDetailDTO>> {
  try {
    const parsed = scheduleIdQuerySchema.safeParse(rawInput);
    if (!parsed.success) {
      return { ok: false, error: 'Invalid schedule ID query.' };
    }

    const { context } = await requireFinanceContext(
      'finance.schedules.view',
      parsed.data.workspaceId
    );
    const profile = await getOrInitializeFinanceProfile(context.workspaceId);
    const data = await getPaymentScheduleDetail(
      context,
      profile,
      parsed.data.scheduleId
    );
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(
        err,
        'Failed to load payment schedule details.'
      ),
    };
  }
}

export async function createPaymentScheduleAction(
  rawInput: unknown
): Promise<ActionResult<PaymentScheduleDetailDTO>> {
  try {
    const parsed = createPaymentScheduleSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error:
          parsed.error.issues[0]?.message ||
          'Invalid payment schedule input.',
      };
    }

    const { user, context } = await requireFinanceContext(
      'finance.schedules.create',
      parsed.data.workspaceId
    );
    const profile = await getOrInitializeFinanceProfile(context.workspaceId);
    const detail = await createPaymentSchedule(
      user,
      context,
      profile,
      parsed.data
    );

    revalidatePath('/finance/overview');
    revalidatePath('/finance/schedules');
    revalidatePath('/finance/installments');
    return { ok: true, data: detail };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to create payment schedule.'),
    };
  }
}

export async function activatePaymentScheduleAction(
  rawInput: unknown
): Promise<ActionResult<PaymentScheduleDetailDTO>> {
  try {
    const parsed = scheduleIdQuerySchema.safeParse(rawInput);
    if (!parsed.success) {
      return { ok: false, error: 'Invalid schedule activation request.' };
    }

    const { user, context } = await requireFinanceContext(
      'finance.schedules.update',
      parsed.data.workspaceId
    );
    const profile = await getOrInitializeFinanceProfile(context.workspaceId);
    const detail = await activateDraftPaymentSchedule(
      user,
      context,
      profile,
      parsed.data.scheduleId
    );

    revalidatePath('/finance/overview');
    revalidatePath('/finance/schedules');
    revalidatePath('/finance/installments');
    return { ok: true, data: detail };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(
        err,
        'Failed to activate payment schedule.'
      ),
    };
  }
}

export async function updatePaymentScheduleAction(
  rawInput: unknown
): Promise<ActionResult<PaymentScheduleDetailDTO>> {
  try {
    const parsed = updatePaymentScheduleSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error:
          parsed.error.issues[0]?.message ||
          'Invalid payment schedule update.',
      };
    }

    const { user, context } = await requireFinanceContext(
      'finance.schedules.update',
      parsed.data.workspaceId
    );
    const profile = await getOrInitializeFinanceProfile(context.workspaceId);
    const detail = await updatePaymentSchedule(
      user,
      context,
      profile,
      parsed.data
    );

    revalidatePath('/finance/overview');
    revalidatePath('/finance/schedules');
    revalidatePath('/finance/installments');
    return { ok: true, data: detail };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to update payment schedule.'),
    };
  }
}

export async function cancelPaymentScheduleAction(
  rawInput: unknown
): Promise<ActionResult<PaymentScheduleDetailDTO>> {
  try {
    const parsed = cancelPaymentScheduleSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error:
          parsed.error.issues[0]?.message || 'Cancellation reason required.',
      };
    }

    const { user, context } = await requireFinanceContext(
      'finance.schedules.cancel',
      parsed.data.workspaceId
    );
    const profile = await getOrInitializeFinanceProfile(context.workspaceId);
    const detail = await cancelPaymentSchedule(
      user,
      context,
      profile,
      parsed.data
    );

    revalidatePath('/finance/overview');
    revalidatePath('/finance/schedules');
    revalidatePath('/finance/installments');
    return { ok: true, data: detail };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to cancel payment schedule.'),
    };
  }
}
