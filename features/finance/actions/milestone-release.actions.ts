'use server';

import { revalidatePath } from 'next/cache';
import { getActionErrorMessage } from '@/lib/rbac';
import type { ActionResult } from '@/types';
import { requireFinanceContext } from '../lib/authorization';
import { milestoneReleaseActionSchema } from '../schemas/milestone.schema';
import { getOrInitializeFinanceProfile } from '../services/finance-profile.service';
import { executeMilestoneReleaseAction } from '../services/milestone-release.service';
import { getMilestoneDetail } from '../services/milestone.service';
import type { ProjectMilestoneDetailDTO } from '../types';

export async function runMilestoneReleaseAction(
  rawInput: unknown
): Promise<ActionResult<ProjectMilestoneDetailDTO>> {
  try {
    const parsed = milestoneReleaseActionSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error:
          parsed.error.issues[0]?.message ||
          'Invalid milestone release command.',
      };
    }

    const requiredCap =
      parsed.data.action === 'OVERRIDE'
        ? 'finance.milestones.override'
        : parsed.data.action === 'CANCEL'
          ? 'finance.milestones.cancel'
          : parsed.data.action === 'HOLD'
            ? 'finance.milestones.update'
            : 'finance.milestones.release';

    const { user, context } = await requireFinanceContext(
      requiredCap,
      parsed.data.workspaceId
    );
    const profile = await getOrInitializeFinanceProfile(context.workspaceId);

    await executeMilestoneReleaseAction(user, context, profile, parsed.data);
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
        'Failed to execute milestone release workflow.'
      ),
    };
  }
}
