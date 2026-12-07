'use server';

import { revalidatePath } from 'next/cache';
import { getActionErrorMessage } from '@/lib/rbac';
import type { ActionResult } from '@/types';
import { requireFinanceContext } from '../lib/authorization';
import { financeWorkspaceQuerySchema } from '../schemas/finance-settings.schema';
import {
  listRemindersQuerySchema,
  reminderJobActionSchema,
  reminderRuleSchema,
  runReminderBatchSchema,
  sendManualReminderSchema,
  toggleReminderRuleSchema,
} from '../schemas/reminder.schema';
import { getOrInitializeFinanceProfile } from '../services/finance-profile.service';
import {
  runReminderJobAction,
  sendManualReminderNow,
} from '../services/reminder-dispatch.service';
import {
  initializeRecommendedReminderRules,
  listRemindersData,
  runReminderSchedulerBatch,
  saveReminderRule,
  toggleReminderRule,
} from '../services/reminder-scheduler.service';
import type {
  FinanceReminderRuleDTO,
  RemindersManagementResponseDTO,
} from '../types';

export async function listRemindersDataAction(
  rawInput?: unknown
): Promise<ActionResult<RemindersManagementResponseDTO>> {
  try {
    const parsed = listRemindersQuerySchema.safeParse(rawInput ?? {});
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message || 'Invalid reminder filter parameters.',
      };
    }

    const { context } = await requireFinanceContext(
      'finance.reminders.view',
      parsed.data.workspaceId
    );
    const profile = await getOrInitializeFinanceProfile(context.workspaceId);
    const data = await listRemindersData(context, profile, parsed.data);
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Unable to load payment reminders.'),
    };
  }
}

export async function saveReminderRuleAction(
  rawInput: unknown
): Promise<ActionResult<FinanceReminderRuleDTO>> {
  try {
    const parsed = reminderRuleSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message || 'Invalid reminder rule input.',
      };
    }

    const { user: actor, context } = await requireFinanceContext(
      'finance.reminders.configure',
      parsed.data.workspaceId
    );
    const rule = await saveReminderRule(actor, context, parsed.data);
    revalidatePath('/finance/collections/reminders');
    return { ok: true, data: rule };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Unable to save reminder rule.'),
    };
  }
}

export async function toggleReminderRuleAction(
  rawInput: unknown
): Promise<ActionResult<FinanceReminderRuleDTO>> {
  try {
    const parsed = toggleReminderRuleSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message || 'Invalid rule toggle request.',
      };
    }

    const { user: actor, context } = await requireFinanceContext(
      'finance.reminders.configure',
      parsed.data.workspaceId
    );
    const rule = await toggleReminderRule(actor, context, parsed.data);
    revalidatePath('/finance/collections/reminders');
    return { ok: true, data: rule };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Unable to toggle reminder rule.'),
    };
  }
}

export async function initializeRecommendedRulesAction(
  workspaceId?: string
): Promise<ActionResult<{ createdCount: number }>> {
  try {
    const parsed = financeWorkspaceQuerySchema.safeParse({
      workspaceId,
    });
    if (!parsed.success) {
      return { ok: false, error: 'Invalid workspace identifier.' };
    }
    const { user: actor, context } = await requireFinanceContext(
      'finance.reminders.configure',
      parsed.data.workspaceId
    );
    const res = await initializeRecommendedReminderRules(actor, context);
    revalidatePath('/finance/collections/reminders');
    return { ok: true, data: res };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Unable to load recommended rules.'),
    };
  }
}

export async function sendManualReminderAction(
  rawInput: unknown
): Promise<
  ActionResult<{ results: Array<{ channel: string; outcome: string; message: string }> }>
> {
  try {
    const parsed = sendManualReminderSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message || 'Invalid manual reminder request.',
      };
    }

    const { user: actor, context } = await requireFinanceContext(
      'finance.reminders.send',
      parsed.data.workspaceId
    );
    const profile = await getOrInitializeFinanceProfile(context.workspaceId);
    const res = await sendManualReminderNow(actor, context, profile, parsed.data);
    revalidatePath('/finance/collections');
    revalidatePath('/finance/collections/reminders');
    revalidatePath('/finance/collections/activity');
    revalidatePath('/finance/overview');
    return { ok: true, data: res };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Unable to send manual reminder.'),
    };
  }
}

export async function runReminderJobActionAction(
  rawInput: unknown
): Promise<ActionResult<{ status: string; message: string }>> {
  try {
    const parsed = reminderJobActionSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message || 'Invalid reminder job action.',
      };
    }

    const requiredCap =
      parsed.data.action === 'CANCEL'
        ? 'finance.reminders.cancel'
        : 'finance.reminders.retry';

    const { user: actor, context } = await requireFinanceContext(
      requiredCap,
      parsed.data.workspaceId
    );
    const profile = await getOrInitializeFinanceProfile(context.workspaceId);
    const res = await runReminderJobAction(actor, context, profile, parsed.data);
    revalidatePath('/finance/collections/reminders');
    revalidatePath('/finance/collections/activity');
    revalidatePath('/finance/collections');
    return { ok: true, data: res };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Unable to execute reminder action.'),
    };
  }
}

export async function runReminderSchedulerNowAction(
  rawInput?: unknown
): Promise<ActionResult<{ summaryMessage: string }>> {
  try {
    const parsed = runReminderBatchSchema.safeParse(rawInput ?? {});
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message || 'Invalid scheduler batch input.',
      };
    }

    const { user: actor, context } = await requireFinanceContext(
      'finance.reminders.configure',
      parsed.data.workspaceId
    );
    const profile = await getOrInitializeFinanceProfile(context.workspaceId);
    const res = await runReminderSchedulerBatch({
      workspaceId: context.workspaceId,
      actor,
      contextForLinkCreation: context,
      profile,
      dryRun: parsed.data.dryRun,
      ignoreEnabledFlag: true,
    });
    revalidatePath('/finance/collections/reminders');
    revalidatePath('/finance/collections/settings');
    revalidatePath('/finance/collections');
    revalidatePath('/finance/overview');
    return { ok: true, data: { summaryMessage: res.summaryMessage } };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Unable to run reminder batch processor.'),
    };
  }
}
