'use server';

import { revalidatePath } from 'next/cache';
import { getActionErrorMessage, requireAdmin } from '@/lib/rbac';
import type { ActionResult } from '@/types';
import {
  financeAccessQuerySchema,
  grantFinanceAccessSchema,
  revokeFinanceAccessSchema,
  updateFinanceAccessRoleSchema,
} from '../schemas/finance-access.schema';
import {
  grantFinanceAccessForUser,
  loadFinanceAccessManagementData,
  revokeFinanceAccessForUser,
  updateFinanceAccessRoleForUser,
} from '../services/finance-access.service';
import type {
  FinanceAccessManagementDTO,
  FinanceAuthorizedMemberDTO,
} from '../types';

export async function getFinanceAccessManagementAction(
  rawInput?: unknown
): Promise<ActionResult<FinanceAccessManagementDTO>> {
  try {
    await requireAdmin();
    const parsed = financeAccessQuerySchema.safeParse(rawInput ?? {});
    if (!parsed.success) {
      return { ok: false, error: 'Invalid query parameters.' };
    }
    const data = await loadFinanceAccessManagementData(parsed.data.workspaceId);
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(
        err,
        'Failed to load Finance module access records.'
      ),
    };
  }
}

export async function grantFinanceAccessAction(
  rawInput: unknown
): Promise<ActionResult<FinanceAuthorizedMemberDTO>> {
  try {
    const actor = await requireAdmin();
    const parsed = grantFinanceAccessSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error:
          parsed.error.issues[0]?.message || 'Invalid Finance access request.',
      };
    }
    const created = await grantFinanceAccessForUser(actor, parsed.data);
    revalidatePath('/admin/finance-access');
    revalidatePath('/finance/settings');
    revalidatePath('/finance/overview');
    return { ok: true, data: created };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to grant Finance access.'),
    };
  }
}

export async function updateFinanceAccessRoleAction(
  rawInput: unknown
): Promise<ActionResult<FinanceAuthorizedMemberDTO>> {
  try {
    const actor = await requireAdmin();
    const parsed = updateFinanceAccessRoleSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error:
          parsed.error.issues[0]?.message || 'Invalid Finance role update.',
      };
    }
    const updated = await updateFinanceAccessRoleForUser(actor, parsed.data);
    revalidatePath('/admin/finance-access');
    revalidatePath('/finance/settings');
    revalidatePath('/finance/overview');
    return { ok: true, data: updated };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(
        err,
        'Failed to update user Finance role.'
      ),
    };
  }
}

export async function revokeFinanceAccessAction(
  rawInput: unknown
): Promise<ActionResult<FinanceAuthorizedMemberDTO>> {
  try {
    const actor = await requireAdmin();
    const parsed = revokeFinanceAccessSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error:
          parsed.error.issues[0]?.message || 'Invalid Finance revoke request.',
      };
    }
    const revoked = await revokeFinanceAccessForUser(actor, parsed.data);
    revalidatePath('/admin/finance-access');
    revalidatePath('/finance/settings');
    revalidatePath('/finance/overview');
    return { ok: true, data: revoked };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to revoke Finance access.'),
    };
  }
}
