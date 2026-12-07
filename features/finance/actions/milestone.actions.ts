'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { getActionErrorMessage, requireAuth } from '@/lib/rbac';
import type { ActionResult } from '@/types';
import { requireFinanceContext } from '../lib/authorization';
import {
  createMilestoneSchema,
  listMilestonesQuerySchema,
  milestoneIdQuerySchema,
  updateMilestoneSchema,
} from '../schemas/milestone.schema';
import { getOrInitializeFinanceProfile } from '../services/finance-profile.service';
import {
  createProjectMilestone,
  getMilestoneDetail,
  listMilestonesForWorkspace,
  loadProjectSideMilestones,
  updateProjectMilestone,
} from '../services/milestone.service';
import type {
  MilestonesListResponseDTO,
  ProjectMilestoneDetailDTO,
  ProjectSideMilestonesResponseDTO,
} from '../types';

export async function listMilestonesAction(
  rawInput?: unknown
): Promise<ActionResult<MilestonesListResponseDTO>> {
  try {
    const parsed = listMilestonesQuerySchema.safeParse(rawInput ?? {});
    if (!parsed.success) {
      return {
        ok: false,
        error:
          parsed.error.issues[0]?.message || 'Invalid milestone filter.',
      };
    }

    const { context } = await requireFinanceContext(
      'finance.milestones.view',
      parsed.data.workspaceId
    );
    const profile = await getOrInitializeFinanceProfile(context.workspaceId);
    const data = await listMilestonesForWorkspace(
      context,
      profile,
      parsed.data
    );
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to load milestones.'),
    };
  }
}

export async function getMilestoneDetailAction(
  rawInput: unknown
): Promise<ActionResult<ProjectMilestoneDetailDTO>> {
  try {
    const parsed = milestoneIdQuerySchema.safeParse(rawInput);
    if (!parsed.success) {
      return { ok: false, error: 'Invalid milestone ID query.' };
    }

    const { context } = await requireFinanceContext(
      'finance.milestones.view',
      parsed.data.workspaceId
    );
    const profile = await getOrInitializeFinanceProfile(context.workspaceId);
    const data = await getMilestoneDetail(
      context,
      profile,
      parsed.data.milestoneId
    );
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to load milestone details.'),
    };
  }
}

export async function createMilestoneAction(
  rawInput: unknown
): Promise<ActionResult<ProjectMilestoneDetailDTO>> {
  try {
    const parsed = createMilestoneSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error:
          parsed.error.issues[0]?.message || 'Invalid milestone payload.',
      };
    }

    const { user, context } = await requireFinanceContext(
      'finance.milestones.create',
      parsed.data.workspaceId
    );
    const profile = await getOrInitializeFinanceProfile(context.workspaceId);
    const created = await createProjectMilestone(
      user,
      context,
      profile,
      parsed.data
    );

    revalidatePath('/finance/overview');
    revalidatePath('/finance/milestones');
    revalidatePath(`/dashboard/projects/${created.projectId}`);
    return { ok: true, data: created };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to create milestone.'),
    };
  }
}

export async function updateMilestoneAction(
  rawInput: unknown
): Promise<ActionResult<ProjectMilestoneDetailDTO>> {
  try {
    const parsed = updateMilestoneSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error:
          parsed.error.issues[0]?.message || 'Invalid milestone update.',
      };
    }

    const { user, context } = await requireFinanceContext(
      'finance.milestones.update',
      parsed.data.workspaceId
    );
    const profile = await getOrInitializeFinanceProfile(context.workspaceId);
    const updated = await updateProjectMilestone(
      user,
      context,
      profile,
      parsed.data
    );

    revalidatePath('/finance/overview');
    revalidatePath('/finance/milestones');
    revalidatePath(`/dashboard/projects/${updated.projectId}`);
    return { ok: true, data: updated };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to update milestone.'),
    };
  }
}

const projectSideIdSchema = z.string().trim().min(1, 'Project ID is required.').max(80);

export async function getProjectSideMilestonesAction(
  projectId: string
): Promise<ActionResult<ProjectSideMilestonesResponseDTO>> {
  try {
    const parsedId = projectSideIdSchema.safeParse(projectId);
    if (!parsedId.success) {
      return {
        ok: false,
        error: parsedId.error.issues[0]?.message || 'Project ID is required.',
      };
    }
    const user = await requireAuth();
    const data = await loadProjectSideMilestones(user, parsedId.data);
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to load project milestones.'),
    };
  }
}
