'use server';

import { revalidatePath } from 'next/cache';
import { getActionErrorMessage } from '@/lib/rbac';
import type { ActionResult } from '@/types';
import { requireFinanceContext } from '../lib/authorization';
import { mapMilestoneInstallmentsSchema } from '../schemas/milestone.schema';
import { getOrInitializeFinanceProfile } from '../services/finance-profile.service';
import { mapInstallmentsToMilestone } from '../services/milestone-payment.service';
import { getMilestoneDetail } from '../services/milestone.service';
import type { ProjectMilestoneDetailDTO } from '../types';

export async function mapMilestoneInstallmentsAction(
  rawInput: unknown
): Promise<ActionResult<ProjectMilestoneDetailDTO>> {
  try {
    const parsed = mapMilestoneInstallmentsSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error:
          parsed.error.issues[0]?.message ||
          'Invalid installment mapping payload.',
      };
    }

    const { user, context } = await requireFinanceContext(
      'finance.milestones.mapPayments',
      parsed.data.workspaceId
    );
    const profile = await getOrInitializeFinanceProfile(context.workspaceId);

    await mapInstallmentsToMilestone(user, context, profile, parsed.data);
    const detail = await getMilestoneDetail(
      context,
      profile,
      parsed.data.milestoneId
    );

    revalidatePath('/finance/overview');
    revalidatePath('/finance/milestones');
    revalidatePath(`/dashboard/projects/${detail.projectId}`);
    return { ok: true, data: detail };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(
        err,
        'Failed to map payment installments to milestone.'
      ),
    };
  }
}
