import { recordAuditLog } from '@/lib/audit';
import { measurePerf } from '@/lib/perf';
import { runAfterResponseSafely } from '@/lib/server-after';
import type { AuthUser } from '@/lib/rbac';
import { serializeProject } from '@/lib/serializers';
import type { ActionResult, Project, ProjectStatus } from '@/types';
import {
  findProjectDtoById,
  updateProjectAndSyncMembers,
} from '../repositories/project.repository';
import { authorizeProjectAccess } from './project-validation.service';

export async function updateProjectStatusService(
  user: AuthUser,
  input: { projectId: string; status: ProjectStatus }
): Promise<ActionResult<Project>> {
  return measurePerf(
    'projects:updateStatus',
    async () => {
      const access = await authorizeProjectAccess(user, input.projectId);
      if (!access.ok) {
        return { ok: false, error: access.error };
      }

      const previousStatus = access.project.status;
      if (previousStatus === input.status) {
        const unchanged = await findProjectDtoById(
          input.projectId,
          user.workspaceId
        );
        if (!unchanged) {
          return { ok: false, error: 'Project not found.' };
        }
        return { ok: true, data: serializeProject(unchanged) };
      }

      const updated = await updateProjectAndSyncMembers({
        projectId: input.projectId,
        nextOwnerId: access.project.ownerId,
        existingMembers: access.project.members,
        data: { status: input.status },
      });

      await runAfterResponseSafely('projects:updateStatus:postWrite', () =>
        recordAuditLog({
          actor: user,
          action: 'PROJECT_STATUS_UPDATED',
          targetType: 'PROJECT',
          targetId: updated.id,
          targetLabel: `${updated.code} · ${updated.name}`,
          metadata: {
            workspaceId: user.workspaceId,
            previousStatus,
            nextStatus: input.status,
          },
        })
      );

      return { ok: true, data: serializeProject(updated) };
    },
    'action'
  );
}
