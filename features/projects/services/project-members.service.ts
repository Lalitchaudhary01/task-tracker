import { recordAuditLog } from '@/lib/audit';
import { invalidateAuthCache, isUserAssignable, type AuthUser } from '@/lib/rbac';
import { NotificationDispatcherService } from '@/features/notifications/services';
import { serializeProject } from '@/lib/serializers';
import type { ActionResult, Project } from '@/types';
import {
  findProjectMemberDetails,
  findUsersForProjectAssignment,
  removeMemberAndFetchProject,
  upsertMemberAndFetchProject,
} from '../repositories/project.repository';
import type { ProjectMemberDetail } from '../types/project.types';
import { authorizeProjectAccess } from './project-validation.service';

export async function addProjectMemberService(
  user: AuthUser,
  input: { projectId: string; userId: string; projectRole: string }
): Promise<ActionResult<Project>> {
  const { projectId, userId, projectRole } = input;

  // Fetch project access + candidate user concurrently in one round-trip
  const [access, matchedUsers] = await Promise.all([
    authorizeProjectAccess(user, projectId),
    findUsersForProjectAssignment([userId], user.workspaceId),
  ]);

  if (!access.ok) {
    return {
      ok: false,
      error:
        access.status === 403 ? 'Forbidden: outside project scope.' : access.error,
    };
  }

  const targetUser = matchedUsers[0];
  if (!targetUser) {
    return { ok: false, error: 'User not found.' };
  }
  if (!isUserAssignable(targetUser)) {
    return {
      ok: false,
      error: 'Inactive or deleted employees cannot be added to a project.',
    };
  }
  if (targetUser.role.isAdmin || targetUser.role.name === 'ADMIN') {
    return {
      ok: false,
      error:
        'Workspace Admin accounts have automatic access and do not need project member assignment.',
    };
  }

  const [updated] = await Promise.all([
    upsertMemberAndFetchProject({ projectId, userId, projectRole }),
    recordAuditLog({
      actor: user,
      action: 'PROJECT_MEMBER_ADDED',
      targetType: 'PROJECT',
      targetId: access.project.id,
      targetLabel: `${access.project.code} · ${access.project.name}`,
      metadata: {
        workspaceId: user.workspaceId,
        memberUserId: userId,
        projectRole,
      },
    }),
  ]);

  await NotificationDispatcherService.dispatch({
    workspaceId: user.workspaceId,
    recipientIds: [userId],
    actorId: user.id,
    category: 'PROJECTS',
    eventType: 'PROJECT_MEMBER_ADDED',
    severity: 'INFO',
    title: `Added to ${access.project.code}`,
    message: `${user.name} added you to project "${access.project.name}" (${projectRole}).`,
    link: `/dashboard/projects/${access.project.id}`,
    targetId: access.project.id,
    targetType: 'project',
    deduplicate: 'UNREAD_OR_SAME_DAY',
  });

  invalidateAuthCache(userId);
  return { ok: true, data: serializeProject(updated) };
}

export async function updateProjectMemberRoleService(
  user: AuthUser,
  input: { projectId: string; userId: string; projectRole: string }
): Promise<ActionResult<Project>> {
  const { projectId, userId, projectRole } = input;

  const access = await authorizeProjectAccess(user, projectId);
  if (!access.ok) {
    return { ok: false, error: access.error };
  }

  const existingMember = access.project.members.find((m) => m.userId === userId);
  if (!existingMember) {
    return { ok: false, error: 'User is not a member of this project.' };
  }

  if (access.project.ownerId === userId && projectRole !== 'OWNER') {
    return {
      ok: false,
      error: 'Transfer project ownership before changing the owner role.',
    };
  }

  const [updated] = await Promise.all([
    upsertMemberAndFetchProject({ projectId, userId, projectRole }),
    recordAuditLog({
      actor: user,
      action: 'PROJECT_MEMBER_ROLE_UPDATED',
      targetType: 'PROJECT',
      targetId: access.project.id,
      targetLabel: `${access.project.code} · ${access.project.name}`,
      metadata: {
        workspaceId: user.workspaceId,
        memberUserId: userId,
        previousRole: existingMember.projectRole,
        nextRole: projectRole,
      },
    }),
  ]);

  invalidateAuthCache(userId);
  return { ok: true, data: serializeProject(updated) };
}

export async function removeProjectMemberService(
  user: AuthUser,
  input: { projectId: string; userId: string }
): Promise<ActionResult<Project>> {
  const { projectId, userId } = input;

  const access = await authorizeProjectAccess(user, projectId);
  if (!access.ok) {
    return {
      ok: false,
      error:
        access.status === 403 ? 'Forbidden: outside project scope.' : access.error,
    };
  }

  if (access.project.ownerId === userId) {
    return { ok: false, error: 'Cannot remove the project owner.' };
  }

  const [updated] = await Promise.all([
    removeMemberAndFetchProject(projectId, userId),
    recordAuditLog({
      actor: user,
      action: 'PROJECT_MEMBER_REMOVED',
      targetType: 'PROJECT',
      targetId: access.project.id,
      targetLabel: `${access.project.code} · ${access.project.name}`,
      metadata: {
        workspaceId: user.workspaceId,
        memberUserId: userId,
      },
    }),
  ]);

  await NotificationDispatcherService.dispatch({
    workspaceId: user.workspaceId,
    recipientIds: [userId],
    actorId: user.id,
    category: 'PROJECTS',
    eventType: 'PROJECT_MEMBER_REMOVED',
    severity: 'WARNING',
    title: `Removed from ${access.project.code}`,
    message: `${user.name} removed you from project "${access.project.name}".`,
    link: '/dashboard/projects',
    targetId: access.project.id,
    targetType: 'project',
  });

  invalidateAuthCache(userId);
  return { ok: true, data: serializeProject(updated) };
}

export async function listProjectMembersService(
  user: AuthUser,
  projectId: string
): Promise<ActionResult<ProjectMemberDetail[]>> {
  const access = await authorizeProjectAccess(user, projectId);
  if (!access.ok) {
    return { ok: false, error: access.error };
  }

  const members = await findProjectMemberDetails(projectId);
  return { ok: true, data: members };
}
