import {
  canAccessProject,
  canAccessTask,
  hasPermission,
  invalidateAuthCache,
  isUserAssignable,
  type AuthUser,
} from '@/lib/rbac';
import {
  findAssignableUserInWorkspace,
  findOrCreatePersonalProjectForUser,
  findProjectForTaskAccess,
  findTaskAccessById,
  findTaskCodeSeedForProject,
} from '../repositories/task.repository';
import type {
  ProjectForTaskAccess,
  TaskAccessRow,
} from '../types/task.types';
import {
  buildTaskProjectScopeTarget,
  buildTaskScopeTarget,
} from '../utils/task.utils';

export async function authorizeTaskAccess(
  user: AuthUser,
  taskId: string,
  errorMessage = 'Forbidden: task outside your scope.'
): Promise<
  | {
      ok: true;
      task: TaskAccessRow;
      taskTarget: ReturnType<typeof buildTaskScopeTarget>;
      projectTarget: ReturnType<typeof buildTaskProjectScopeTarget>;
    }
  | { ok: false; status: 403 | 404; error: string }
> {
  const existing = await findTaskAccessById(taskId, user.workspaceId);
  if (!existing) {
    return { ok: false, status: 404, error: 'Task not found.' };
  }

  const taskTarget = buildTaskScopeTarget(existing);
  const projectTarget = buildTaskProjectScopeTarget(existing.project);
  const allowed = canAccessTask(user, taskTarget, projectTarget);
  if (!allowed) {
    return { ok: false, status: 403, error: errorMessage };
  }

  return { ok: true, task: existing, taskTarget, projectTarget };
}

export async function prepareProjectAndAssigneeForCreate(input: {
  user: AuthUser;
  requestedProjectId: string;
  requestedAssigneeId: string;
  canAssignOthers: boolean;
  todayYmd: string;
  timestamp: string;
}): Promise<
  | {
      ok: true;
      project: ProjectForTaskAccess;
      assigneeId: string;
      existingCodes: Set<string>;
      seedCount: number;
    }
  | { ok: false; error: string }
> {
  const {
    user,
    requestedProjectId,
    requestedAssigneeId,
    canAssignOthers,
    todayYmd,
    timestamp,
  } = input;

  if (requestedProjectId === '__personal__') {
    const personal = await findOrCreatePersonalProjectForUser(
      user,
      todayYmd,
      timestamp
    );
    if (personal.created) {
      invalidateAuthCache(user.id);
    }
    const projectAssigneeIds = new Set<string>([
      personal.project.ownerId,
      ...personal.project.members.map((m) => m.userId),
    ]);
    const assigneeId = canAssignOthers
      ? requestedAssigneeId ||
        (projectAssigneeIds.has(user.id) ? user.id : personal.project.ownerId)
      : user.id;

    if (canAssignOthers && !projectAssigneeIds.has(assigneeId)) {
      return {
        ok: false,
        error: 'Selected assignee must be assigned to this project first.',
      };
    }

    // Current authenticated user is already verified active during requireAuth()
    const [codeSeed, assigneeRow] = await Promise.all([
      findTaskCodeSeedForProject(personal.project.id),
      assigneeId === user.id
        ? Promise.resolve({
            id: user.id,
            name: user.name,
            status: user.status,
            deletedAt: user.deletedAt,
          })
        : findAssignableUserInWorkspace(assigneeId, user.workspaceId),
    ]);

    if (!isUserAssignable(assigneeRow)) {
      return {
        ok: false,
        error: 'Inactive or deleted employees cannot be assigned new tasks.',
      };
    }

    return {
      ok: true,
      project: personal.project,
      assigneeId,
      existingCodes: new Set(codeSeed.recentCodes),
      seedCount: codeSeed.totalCount,
    };
  }

  const candidateAssigneeToPreload = canAssignOthers
    ? requestedAssigneeId || null
    : user.id;

  const [project, codeSeed, preloadedAssignee] = await Promise.all([
    findProjectForTaskAccess(requestedProjectId, user.workspaceId),
    findTaskCodeSeedForProject(requestedProjectId),
    candidateAssigneeToPreload === user.id
      ? Promise.resolve({
          id: user.id,
          name: user.name,
          status: user.status,
          deletedAt: user.deletedAt,
        })
      : candidateAssigneeToPreload
        ? findAssignableUserInWorkspace(
            candidateAssigneeToPreload,
            user.workspaceId
          )
        : Promise.resolve(null),
  ]);

  if (!project) {
    return { ok: false, error: 'Project not found.' };
  }

  const allowed =
    project.ownerId === user.id ||
    canAccessProject(user, buildTaskProjectScopeTarget(project));
  if (!allowed) {
    return { ok: false, error: 'Forbidden: project outside your scope.' };
  }

  const projectAssigneeIds = new Set<string>([
    project.ownerId,
    ...project.members.map((m) => m.userId),
  ]);
  const assigneeId = canAssignOthers
    ? requestedAssigneeId ||
      (projectAssigneeIds.has(user.id) ? user.id : project.ownerId)
    : user.id;

  if (canAssignOthers && !projectAssigneeIds.has(assigneeId)) {
    return {
      ok: false,
      error: 'Selected assignee must be assigned to this project first.',
    };
  }

  const assigneeRow =
    assigneeId === candidateAssigneeToPreload
      ? preloadedAssignee
      : assigneeId === user.id
        ? {
            id: user.id,
            name: user.name,
            status: user.status,
            deletedAt: user.deletedAt,
          }
        : await findAssignableUserInWorkspace(assigneeId, user.workspaceId);

  if (!isUserAssignable(assigneeRow)) {
    return {
      ok: false,
      error: 'Inactive or deleted employees cannot be assigned new tasks.',
    };
  }

  return {
    ok: true,
    project,
    assigneeId,
    existingCodes: new Set(codeSeed.recentCodes),
    seedCount: codeSeed.totalCount,
  };
}

export async function resolveNoteTargetsService(
  user: AuthUser,
  input: {
    projectId?: string | null;
    taskId?: string | null;
    mentionedUserId?: string | null;
  }
): Promise<
  | {
      ok: true;
      projectId: string | null | undefined;
      taskId: string | null | undefined;
      mentionedUserId: string | null | undefined;
      projectName?: string;
      taskCode?: string;
    }
  | { ok: false; error: string }
> {
  const resolvedTaskId = input.taskId;
  const requestedProjectId = input.projectId;
  const resolvedMentionedId = input.mentionedUserId;

  const [taskAccess, projectAccess, mentionedUser] = await Promise.all([
    resolvedTaskId
      ? findTaskAccessById(resolvedTaskId, user.workspaceId)
      : Promise.resolve(null),
    !resolvedTaskId && requestedProjectId
      ? findProjectForTaskAccess(requestedProjectId, user.workspaceId)
      : Promise.resolve(null),
    resolvedMentionedId
      ? findAssignableUserInWorkspace(resolvedMentionedId, user.workspaceId)
      : Promise.resolve(null),
  ]);

  let resolvedProjectId = requestedProjectId;
  let projectName: string | undefined;
  let taskCode: string | undefined;

  if (resolvedTaskId) {
    if (!taskAccess) {
      return { ok: false, error: 'Selected task not found.' };
    }
    const allowed = canAccessTask(
      user,
      buildTaskScopeTarget(taskAccess),
      buildTaskProjectScopeTarget(taskAccess.project)
    );
    if (!allowed) {
      return {
        ok: false,
        error: 'Forbidden: you do not have access to the selected task.',
      };
    }
    resolvedProjectId = taskAccess.projectId;
    projectName = taskAccess.project.name;
    taskCode = taskAccess.code;
  } else if (requestedProjectId) {
    if (!projectAccess) {
      return { ok: false, error: 'Selected project not found.' };
    }
    const allowed = canAccessProject(
      user,
      buildTaskProjectScopeTarget(projectAccess)
    );
    if (!allowed) {
      return {
        ok: false,
        error: 'Forbidden: you do not have access to the selected project.',
      };
    }
    projectName = projectAccess.name;
  }

  if (resolvedMentionedId && !isUserAssignable(mentionedUser)) {
    return {
      ok: false,
      error: 'Mentioned user is not an active workspace member.',
    };
  }

  return {
    ok: true,
    projectId: resolvedProjectId,
    taskId: resolvedTaskId,
    mentionedUserId: resolvedMentionedId,
    projectName,
    taskCode,
  };
}

export function canUserAssignOthers(user: AuthUser): boolean {
  return hasPermission(user, 'tasks.assign');
}
