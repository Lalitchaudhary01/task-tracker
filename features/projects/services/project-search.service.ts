import { measurePerf } from '@/lib/perf';
import type { AuthUser } from '@/lib/rbac';
import type { ActionResult } from '@/types';
import type {
  ProjectSearchInput,
  ProjectSearchResult,
} from '../types/project.types';
import { listProjectsService } from './project.service';

export async function searchProjectsService(
  user: AuthUser,
  filters: ProjectSearchInput
): Promise<ActionResult<ProjectSearchResult>> {
  return measurePerf(
    'projects:search',
    async () => {
      const result = await listProjectsService(user, filters);
      return { ok: true, data: result };
    },
    'action'
  );
}
