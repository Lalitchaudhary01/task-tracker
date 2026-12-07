'use server';

import { getActionErrorMessage, requirePermission } from '@/lib/rbac';
import type { ActionResult, Project, ProjectStatus } from '@/types';
import { updateProjectStatusSchema } from '../schemas';
import { updateProjectStatusService } from '../services/project-status.service';

export async function updateProjectStatusAction(
  projectId: string,
  status: ProjectStatus
): Promise<ActionResult<Project>> {
  try {
    const user = await requirePermission('projects.edit');

    const parsed = updateProjectStatusSchema.safeParse({ projectId, status });
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid project status.',
      };
    }

    return await updateProjectStatusService(user, parsed.data);
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to update project status.'),
    };
  }
}
