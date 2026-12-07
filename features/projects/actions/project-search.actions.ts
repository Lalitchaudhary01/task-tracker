'use server';

import { getActionErrorMessage, requirePermission } from '@/lib/rbac';
import type { ActionResult } from '@/types';
import { projectSearchSchema } from '../schemas';
import { searchProjectsService } from '../services/project-search.service';
import type {
  ProjectSearchInput,
  ProjectSearchResult,
} from '../types/project.types';

export async function searchProjectsAction(
  input: ProjectSearchInput = {}
): Promise<ActionResult<ProjectSearchResult>> {
  try {
    const user = await requirePermission('projects.view');

    const parsed = projectSearchSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error:
          parsed.error.issues[0]?.message ?? 'Invalid project search filters.',
      };
    }

    return await searchProjectsService(user, parsed.data);
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to search projects.'),
    };
  }
}
