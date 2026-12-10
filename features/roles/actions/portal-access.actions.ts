'use server';

import { revalidatePath } from 'next/cache';
import { getActionErrorMessage, requireAdmin } from '@/lib/rbac';
import type { ActionResult } from '@/types';
import {
  assignUserPortalAccessService,
  getPortalAccessManagementService,
  getPortalAccessQuerySchema,
  revokeUserPortalAccessService,
  type PortalAccessDomain,
  type PortalAccessManagementDTO,
} from '../services/portal-access.service';

export async function getPortalAccessManagementAction(
  domain: PortalAccessDomain
): Promise<ActionResult<PortalAccessManagementDTO>> {
  try {
    const actor = await requireAdmin();
    const parsed = getPortalAccessQuerySchema().safeParse({ domain });
    if (!parsed.success) {
      return { ok: false, error: 'Invalid portal access domain.' };
    }
    return await getPortalAccessManagementService(actor, parsed.data.domain);
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Unable to load portal access data.'),
    };
  }
}

export async function assignUserPortalAccessAction(input: {
  domain: PortalAccessDomain;
  userId: string;
  target: string;
  notes?: string;
}): Promise<ActionResult<{ userId: string; userName: string; roleName: string }>> {
  try {
    const actor = await requireAdmin();
    const res = await assignUserPortalAccessService(actor, input);
    if (res.ok) {
      revalidatePath(
        input.domain === 'hr' ? '/admin/hr-access' : '/admin/marketing-access'
      );
    }
    return res;
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Unable to assign portal access.'),
    };
  }
}

export async function revokeUserPortalAccessAction(input: {
  domain: PortalAccessDomain;
  userId: string;
  reason?: string;
}): Promise<ActionResult> {
  try {
    const actor = await requireAdmin();
    const res = await revokeUserPortalAccessService(actor, input);
    if (res.ok) {
      revalidatePath(
        input.domain === 'hr' ? '/admin/hr-access' : '/admin/marketing-access'
      );
    }
    return res;
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Unable to revoke portal access.'),
    };
  }
}
