'use server';

import { revalidatePath } from 'next/cache';
import { recordAuditLog } from '@/lib/audit';
import { prisma } from '@/lib/prisma';
import { getActionErrorMessage } from '@/lib/rbac';
import type { ActionResult } from '@/types';
import { requireFinanceContext } from '../lib/authorization';
import {
  financeWorkspaceQuerySchema,
  updateFinanceProfileSchema,
} from '../schemas/finance-settings.schema';
import { listAuthorizedFinanceMembers } from '../services/finance-access.service';
import {
  getOrInitializeFinanceProfile,
  saveFinanceProfileSettings,
} from '../services/finance-profile.service';
import {
  inspectRazorpayConfig,
  testRazorpayGatewayConnection,
} from '../services/razorpay.service';
import type {
  FinanceProfileDTO,
  FinanceSettingsPayloadDTO,
  RazorpayConfigStatusDTO,
} from '../types';

export async function getFinanceSettingsAction(
  rawInput?: unknown
): Promise<ActionResult<FinanceSettingsPayloadDTO>> {
  try {
    const parsed = financeWorkspaceQuerySchema.safeParse(rawInput ?? {});
    if (!parsed.success) {
      return { ok: false, error: 'Invalid workspace query parameters.' };
    }
    const { context } = await requireFinanceContext(
      'finance.settings.view',
      parsed.data.workspaceId
    );

    const [profile, authorizedMembers] = await Promise.all([
      getOrInitializeFinanceProfile(parsed.data.workspaceId),
      context.capabilities.includes('finance.users.view')
        ? listAuthorizedFinanceMembers(parsed.data.workspaceId, true)
        : Promise.resolve([]),
    ]);

    return {
      ok: true,
      data: {
        context,
        profile,
        razorpayConfigStatus: inspectRazorpayConfig(),
        authorizedMembers,
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to load Finance settings.'),
    };
  }
}

export async function updateFinanceProfileAction(
  rawInput: unknown
): Promise<ActionResult<FinanceProfileDTO>> {
  try {
    const parsed = updateFinanceProfileSchema.safeParse(rawInput);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      return {
        ok: false,
        error: firstIssue?.message || 'Invalid Finance settings payload.',
      };
    }

    const { user } = await requireFinanceContext(
      'finance.settings.manage',
      parsed.data.workspaceId
    );

    const updated = await saveFinanceProfileSettings(user, parsed.data);
    revalidatePath('/finance/overview');
    revalidatePath('/finance/settings');
    return { ok: true, data: updated };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to update Finance settings.'),
    };
  }
}

export async function testRazorpayConnectionAction(
  rawInput?: unknown
): Promise<
  ActionResult<{
    reachable: boolean;
    message: string;
    configStatus: RazorpayConfigStatusDTO;
  }>
> {
  try {
    const parsed = financeWorkspaceQuerySchema.safeParse(rawInput ?? {});
    if (!parsed.success) {
      return { ok: false, error: 'Invalid workspace query.' };
    }
    const { user, context } = await requireFinanceContext(
      'finance.gateway.manage',
      parsed.data.workspaceId
    );

    const result = await testRazorpayGatewayConnection();

    await prisma.financeProfile.updateMany({
      where: { workspaceId: context.workspaceId },
      data: { razorpayStatus: result.status },
    });

    await recordAuditLog({
      actor: user,
      action: 'finance.gateway.connection_tested',
      targetType: 'PAYMENT_GATEWAY',
      targetId: context.workspaceId,
      targetLabel: `Razorpay status check: ${result.status}`,
      metadata: {
        workspaceId: context.workspaceId,
        status: result.status,
        reachable: result.reachable,
      },
    });

    revalidatePath('/finance/settings');
    revalidatePath('/finance/overview');
    revalidatePath('/finance/payment-links');

    return {
      ok: true,
      data: {
        reachable: result.reachable,
        message: result.message,
        configStatus: result.config,
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(
        err,
        'Failed to test Razorpay gateway configuration.'
      ),
    };
  }
}
