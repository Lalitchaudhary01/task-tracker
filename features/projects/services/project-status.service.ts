import { recordAuditLog } from '@/lib/audit';
import { measurePerf } from '@/lib/perf';
import { runAfterResponseSafely } from '@/lib/server-after';
import { NotificationDispatcherService } from '@/features/notifications/services';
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

      const isCompleted = input.status === 'Completed';
      const teamRecipientIds = [
        updated.ownerId,
        ...updated.members.map((m) => m.userId),
      ];

      await runAfterResponseSafely('projects:updateStatus:postWrite', async () => {
        await Promise.all([
          NotificationDispatcherService.dispatch({
            workspaceId: user.workspaceId,
            recipientIds: teamRecipientIds,
            actorId: user.id,
            category: 'PROJECTS',
            eventType: isCompleted
              ? 'PROJECT_COMPLETED'
              : 'PROJECT_STATUS_CHANGED',
            severity: isCompleted ? 'SUCCESS' : 'INFO',
            title: isCompleted
              ? `Project completed: ${updated.code}`
              : `Project status updated: ${updated.code}`,
            message: `${user.name} moved project "${updated.name}" from ${previousStatus} to ${input.status}.`,
            link: `/dashboard/projects/${updated.id}`,
            targetId: updated.id,
            targetType: 'project',
            metadata: { previousStatus, nextStatus: input.status },
          }),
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
          }),
        ]);
      });

      return { ok: true, data: serializeProject(updated) };
    },
    'action'
  );
}
