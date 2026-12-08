import { recordAuditLog } from '@/lib/audit';
import { nowIsoLocal } from '@/lib/domain-helpers';
import { measurePerf } from '@/lib/perf';
import { runAfterResponseSafely } from '@/lib/server-after';
import { NotificationDispatcherService } from '@/features/notifications/services';
import {
  canAccessProject,
  invalidateAuthCacheForUsers,
  type AuthUser,
} from '@/lib/rbac';
import { serializeProject } from '@/lib/serializers';
import type { ActionResult, Project } from '@/types';
import {
  createProjectWithMembers,
  deleteProjectById,
  findProjectCodeExists,
  findProjectDtoById,
  findUsersForProjectAssignment,
  resolveDepartmentForCreate,
  resolveDepartmentForUpdate,
  searchScopedProjects,
  updateProjectAndSyncMembers,
} from '../repositories/project.repository';
import type {
  CreateProjectInputAction,
  ProjectByIdResult,
  ProjectSearchInput,
  ProjectSearchResult,
  UpdateProjectInputAction,
} from '../types/project.types';
import {
  buildOperationalMemberList,
  buildProjectScopeTarget,
  deriveBaseProjectCode,
  resolveUniqueProjectCode,
} from '../utils/project.utils';
import {
  authorizeProjectAccess,
  resolveValidatedProjectAssigneesFromRows,
} from './project-validation.service';

export async function createProjectService(
  user: AuthUser,
  input: CreateProjectInputAction
): Promise<ActionResult<Project>> {
  return measurePerf(
    'projects:create',
    async () => {
      const name = input.name.trim();
      const baseCode = deriveBaseProjectCode(input.code, name);
      const ownerId = input.ownerId || user.id;

      // Single parallel batch: check code collision, resolve workspace department,
      // and load all referenced users (owner + members) in one round-trip.
      const [hasCodeCollision, dept, fetchedUsers] = await Promise.all([
        findProjectCodeExists(baseCode),
        resolveDepartmentForCreate({
          workspaceId: user.workspaceId,
          isAdmin: user.isAdmin,
          actorDepartmentName: user.departmentName,
          departmentId: input.departmentId,
          departmentName: input.department,
        }),
        findUsersForProjectAssignment(
          [ownerId, ...input.memberIds],
          user.workspaceId
        ),
      ]);

      if (!dept) {
        return { ok: false, error: 'Department not found.' };
      }

      const assignees = resolveValidatedProjectAssigneesFromRows({
        ownerId,
        candidateMemberIds: input.memberIds,
        users: fetchedUsers,
        ownerErrorMessage: 'Project owner must be an active employee account.',
        memberErrorMessage: 'Only active employees can be assigned to a new project.',
      });
      if (!assignees.ok) {
        return assignees;
      }

      const code = resolveUniqueProjectCode(baseCode, hasCodeCollision);
      const created = await createProjectWithMembers({
        code,
        name,
        description: input.description.trim(),
        ownerId,
        departmentId: dept.id,
        status: input.status || 'Active',
        startDate: input.startDate,
        deadline: input.deadline,
        memberIds: assignees.memberIds,
      });

      const timestamp = nowIsoLocal();
      const notifyTargets = assignees.memberIds.filter((id) => id !== user.id);

      invalidateAuthCacheForUsers(assignees.memberIds);
      await runAfterResponseSafely('projects:create:postWrite', async () => {
        await Promise.all([
          notifyTargets.length > 0
            ? NotificationDispatcherService.dispatch({
                workspaceId: user.workspaceId,
                recipientIds: notifyTargets,
                actorId: user.id,
                category: 'PROJECTS',
                eventType: 'PROJECT_MEMBER_ADDED',
                severity: 'INFO',
                title: `Added to project ${created.code}`,
                message: `${user.name} added you to "${created.name}".`,
                timestamp,
                link: `/dashboard/projects/${created.id}`,
                targetId: created.id,
                targetType: 'project',
                skipRecipientUserValidation: true,
              })
            : Promise.resolve(),
          recordAuditLog({
            actor: user,
            action: 'PROJECT_CREATED',
            targetType: 'PROJECT',
            targetId: created.id,
            targetLabel: `${created.code} · ${created.name}`,
            metadata: {
              workspaceId: user.workspaceId,
              department: dept.name,
              memberCount: assignees.memberIds.length,
            },
          }),
        ]);
      });

      return { ok: true, data: serializeProject(created) };
    },
    'action'
  );
}

export async function updateProjectService(
  user: AuthUser,
  projectId: string,
  updates: UpdateProjectInputAction
): Promise<ActionResult<Project>> {
  return measurePerf(
    'projects:update',
    async () => {
      const access = await authorizeProjectAccess(user, projectId);
      if (!access.ok) {
        return { ok: false, error: access.error };
      }
      const existing = access.project;
      const nextOwnerId = updates.ownerId ?? existing.ownerId;

      const existingMemberSet = new Set([
        existing.ownerId,
        ...existing.members.map((m) => m.userId),
      ]);
      const newlyAddedMemberIds =
        updates.memberIds !== undefined
          ? updates.memberIds.filter((id) => !existingMemberSet.has(id))
          : [];

      const ownerChanged =
        updates.ownerId !== undefined && updates.ownerId !== existing.ownerId;
      const candidateUserIdsToFetch = Array.from(
        new Set([
          ...(ownerChanged ? [updates.ownerId!] : []),
          ...(updates.memberIds !== undefined
            ? [nextOwnerId, ...updates.memberIds]
            : []),
        ])
      );

      // Parallelize department resolution & user verification
      const [resolvedDept, fetchedUsers] = await Promise.all([
        (updates.departmentId || updates.department) && user.isAdmin
          ? resolveDepartmentForUpdate({
              workspaceId: user.workspaceId,
              isAdmin: user.isAdmin,
              departmentId: updates.departmentId,
              departmentName: updates.department,
            })
          : Promise.resolve(null),
        candidateUserIdsToFetch.length > 0
          ? findUsersForProjectAssignment(
              candidateUserIdsToFetch,
              user.workspaceId
            )
          : Promise.resolve([]),
      ]);

      const nextDepartmentId = resolvedDept?.id ?? existing.departmentId;

      let nextMemberIds: string[] | undefined;
      if (ownerChanged || updates.memberIds !== undefined) {
        const usersById = new Map(fetchedUsers.map((u) => [u.id, u]));
        if (ownerChanged) {
          const ownerCheck = resolveValidatedProjectAssigneesFromRows({
            ownerId: updates.ownerId!,
            candidateMemberIds: [],
            users: fetchedUsers,
            requireOwnerActive: true,
            ownerErrorMessage: 'New project owner must be an active employee account.',
          });
          if (!ownerCheck.ok) {
            return ownerCheck;
          }
        }
        if (updates.memberIds !== undefined) {
          if (newlyAddedMemberIds.length > 0) {
            const addedUsers = newlyAddedMemberIds
              .map((id) => usersById.get(id))
              .filter((u): u is NonNullable<typeof u> => Boolean(u));
            const newCheck = resolveValidatedProjectAssigneesFromRows({
              ownerId: nextOwnerId,
              candidateMemberIds: newlyAddedMemberIds,
              users: addedUsers,
              requireOwnerActive: false,
              memberErrorMessage:
                'Inactive or deleted employees cannot be newly added to a project.',
            });
            if (!newCheck.ok) {
              return newCheck;
            }
          }
          nextMemberIds = buildOperationalMemberList(
            nextOwnerId,
            updates.memberIds,
            fetchedUsers
          );
        }
      }

      const updated = await updateProjectAndSyncMembers({
        projectId,
        nextOwnerId,
        existingMembers: existing.members,
        nextMemberIds,
        data: {
          ...(updates.name !== undefined && { name: updates.name.trim() }),
          ...(updates.code !== undefined && {
            code: updates.code.trim().toUpperCase(),
          }),
          ...(updates.description !== undefined && {
            description: updates.description.trim(),
          }),
          ...(updates.ownerId !== undefined && { ownerId: updates.ownerId }),
          ...(nextDepartmentId !== existing.departmentId && {
            departmentId: nextDepartmentId,
          }),
          ...(updates.status !== undefined && { status: updates.status }),
          ...(updates.startDate !== undefined && { startDate: updates.startDate }),
          ...(updates.deadline !== undefined && { deadline: updates.deadline }),
        },
      });

      invalidateAuthCacheForUsers([
        access.project.ownerId,
        ...access.project.members.map((m) => m.userId),
        updated.ownerId,
        ...updated.members.map((m) => m.userId),
      ]);

      const updatedMemberSet = new Set([
        updated.ownerId,
        ...updated.members.map((m) => m.userId),
      ]);
      const removedMemberIds =
        nextMemberIds !== undefined
          ? existing.members
              .map((m) => m.userId)
              .filter((id) => !updatedMemberSet.has(id))
          : [];
      const statusChanged = Boolean(
        updates.status && updates.status !== existing.status
      );
      const deadlineChanged = updates.deadline !== undefined;
      const teamRecipientIds = Array.from(updatedMemberSet);

      await runAfterResponseSafely('projects:update:postWrite', async () => {
        const notifications: Promise<unknown>[] = [];

        if (newlyAddedMemberIds.length > 0) {
          notifications.push(
            NotificationDispatcherService.dispatch({
              workspaceId: user.workspaceId,
              recipientIds: newlyAddedMemberIds,
              actorId: user.id,
              category: 'PROJECTS',
              eventType: 'PROJECT_MEMBER_ADDED',
              severity: 'INFO',
              title: `Added to ${updated.code}`,
              message: `${user.name} added you to project "${updated.name}".`,
              link: `/dashboard/projects/${updated.id}`,
              targetId: updated.id,
              targetType: 'project',
              skipRecipientUserValidation: true,
            })
          );
        }

        if (removedMemberIds.length > 0) {
          notifications.push(
            NotificationDispatcherService.dispatch({
              workspaceId: user.workspaceId,
              recipientIds: removedMemberIds,
              actorId: user.id,
              category: 'PROJECTS',
              eventType: 'PROJECT_MEMBER_REMOVED',
              severity: 'WARNING',
              title: `Removed from ${updated.code}`,
              message: `${user.name} removed you from project "${updated.name}".`,
              link: '/dashboard/projects',
              targetId: updated.id,
              targetType: 'project',
            })
          );
        }

        if (ownerChanged) {
          notifications.push(
            NotificationDispatcherService.dispatch({
              workspaceId: user.workspaceId,
              recipientIds: [updated.ownerId, existing.ownerId],
              actorId: user.id,
              category: 'PROJECTS',
              eventType: 'PROJECT_OWNER_CHANGED',
              severity: 'INFO',
              title: `Project ownership updated: ${updated.code}`,
              message: `${user.name} transferred ownership of project "${updated.name}".`,
              link: `/dashboard/projects/${updated.id}`,
              targetId: updated.id,
              targetType: 'project',
            })
          );
        }

        if (statusChanged && teamRecipientIds.length > 0) {
          const isCompleted = updated.status === 'Completed';
          notifications.push(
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
              message: `${user.name} changed status of "${updated.name}" to ${updated.status}.`,
              link: `/dashboard/projects/${updated.id}`,
              targetId: updated.id,
              targetType: 'project',
            })
          );
        }

        if (deadlineChanged && teamRecipientIds.length > 0) {
          notifications.push(
            NotificationDispatcherService.dispatch({
              workspaceId: user.workspaceId,
              recipientIds: teamRecipientIds,
              actorId: user.id,
              category: 'PROJECTS',
              eventType: 'PROJECT_UPDATED',
              severity: 'INFO',
              title: `Project deadline updated: ${updated.code}`,
              message: `${user.name} updated deadline of "${updated.name}" to ${updated.deadline || 'unset'}.`,
              link: `/dashboard/projects/${updated.id}`,
              targetId: updated.id,
              targetType: 'project',
            })
          );
        }

        await Promise.all([
          ...notifications,
          recordAuditLog({
            actor: user,
            action: 'PROJECT_UPDATED',
            targetType: 'PROJECT',
            targetId: updated.id,
            targetLabel: `${updated.code} · ${updated.name}`,
            metadata: { workspaceId: user.workspaceId },
          }),
        ]);
      });

      return { ok: true, data: serializeProject(updated) };
    },
    'action'
  );
}

export async function deleteProjectService(
  user: AuthUser,
  projectId: string
): Promise<ActionResult> {
  return measurePerf(
    'projects:delete',
    async () => {
      const access = await authorizeProjectAccess(user, projectId);
      if (!access.ok) {
        return {
          ok: false,
          error:
            access.status === 403
              ? 'Forbidden: outside project scope.'
              : access.error,
        };
      }

      await deleteProjectById(projectId);
      invalidateAuthCacheForUsers([
        access.project.ownerId,
        ...access.project.members.map((m) => m.userId),
      ]);

      await runAfterResponseSafely('projects:delete:postWrite', async () => {
        await Promise.all([
          NotificationDispatcherService.dispatch({
            workspaceId: user.workspaceId,
            recipientIds: [
              access.project.ownerId,
              ...access.project.members.map((m) => m.userId),
            ],
            actorId: user.id,
            category: 'PROJECTS',
            eventType: 'PROJECT_DELETED',
            severity: 'WARNING',
            title: `Project deleted: ${access.project.code}`,
            message: `${user.name} deleted project "${access.project.name}".`,
            link: '/dashboard/projects',
            targetId: access.project.id,
            targetType: 'project',
          }),
          recordAuditLog({
            actor: user,
            action: 'PROJECT_DELETED',
            targetType: 'PROJECT',
            targetId: access.project.id,
            targetLabel: `${access.project.code} · ${access.project.name}`,
            metadata: { workspaceId: user.workspaceId },
          }),
        ]);
      });

      return { ok: true, data: undefined };
    },
    'action'
  );
}

export async function getProjectByIdService(
  user: AuthUser,
  projectId: string
): Promise<ProjectByIdResult> {
  const existing = await findProjectDtoById(projectId, user.workspaceId);
  if (!existing) {
    return { ok: false, status: 404, error: 'Project not found.' };
  }

  const allowed = canAccessProject(
    user,
    buildProjectScopeTarget({
      ...existing,
      department: existing.department,
    })
  );
  if (!allowed) {
    return { ok: false, status: 403, error: 'Project access denied.' };
  }

  return { ok: true, data: serializeProject(existing) };
}

export async function listProjectsService(
  user: AuthUser,
  filters: Partial<ProjectSearchInput> = {}
): Promise<ProjectSearchResult> {
  const page = Math.max(1, filters.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, filters.pageSize ?? 24));
  const sortBy = filters.sortBy ?? 'createdAt';
  const sortOrder = filters.sortOrder ?? 'desc';

  const { rows, total } = await searchScopedProjects(user, {
    ...filters,
    page,
    pageSize,
    sortBy,
    sortOrder,
  });

  return {
    items: rows.map(serializeProject),
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}
