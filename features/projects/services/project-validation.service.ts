import { canAccessProject, isUserAssignable, type AuthUser } from '@/lib/rbac';
import {
  findProjectAccessById,
  findUsersForProjectAssignment,
  type AssignableProjectUserRow,
} from '../repositories/project.repository';
import type { ProjectAccessRow } from '../types/project.types';
import {
  buildOperationalMemberList,
  buildProjectScopeTarget,
  isProjectRowInWorkspace,
} from '../utils/project.utils';

export function findInactiveOrMissingUserErrorFromRows(
  userIds: string[],
  usersById: Map<string, AssignableProjectUserRow>,
  errorMessage: string
): string | null {
  for (const id of userIds) {
    if (!id) continue;
    if (!isUserAssignable(usersById.get(id))) {
      return errorMessage;
    }
  }
  return null;
}

export async function findInactiveOrMissingUserError(
  userIds: string[],
  workspaceId: string,
  errorMessage: string
): Promise<string | null> {
  const uniqueIds = Array.from(new Set(userIds.filter(Boolean)));
  if (uniqueIds.length === 0) return null;

  const users = await findUsersForProjectAssignment(uniqueIds, workspaceId);
  const byId = new Map(users.map((u) => [u.id, u]));
  return findInactiveOrMissingUserErrorFromRows(uniqueIds, byId, errorMessage);
}

export function resolveValidatedProjectAssigneesFromRows(input: {
  ownerId: string;
  candidateMemberIds: string[];
  users: AssignableProjectUserRow[];
  requireOwnerActive?: boolean;
  ownerErrorMessage?: string;
  memberErrorMessage?: string;
}):
  | { ok: true; memberIds: string[] }
  | { ok: false; error: string } {
  const byId = new Map(input.users.map((u) => [u.id, u]));

  if (input.requireOwnerActive !== false) {
    const ownerErr = findInactiveOrMissingUserErrorFromRows(
      [input.ownerId],
      byId,
      input.ownerErrorMessage ?? 'Project owner must be an active employee account.'
    );
    if (ownerErr) {
      return { ok: false, error: ownerErr };
    }
  }

  const memberErr = findInactiveOrMissingUserErrorFromRows(
    input.candidateMemberIds,
    byId,
    input.memberErrorMessage ?? 'Only active employees can be assigned to a project.'
  );
  if (memberErr) {
    return { ok: false, error: memberErr };
  }

  return {
    ok: true,
    memberIds: buildOperationalMemberList(
      input.ownerId,
      input.candidateMemberIds,
      input.users
    ),
  };
}

export async function authorizeProjectAccess(
  user: AuthUser,
  projectId: string
): Promise<
  | { ok: true; project: ProjectAccessRow }
  | { ok: false; status: 403 | 404; error: string }
> {
  const existing = await findProjectAccessById(projectId, user.workspaceId);
  if (!existing || !isProjectRowInWorkspace(existing, user.workspaceId)) {
    return { ok: false, status: 404, error: 'Project not found.' };
  }

  const allowed = canAccessProject(user, buildProjectScopeTarget(existing));
  if (!allowed) {
    return {
      ok: false,
      status: 403,
      error: 'Forbidden: outside authorized project scope.',
    };
  }

  return { ok: true, project: existing };
}
