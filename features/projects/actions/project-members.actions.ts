'use server';

import { getActionErrorMessage, requirePermission } from '@/lib/rbac';
import type { ActionResult, Project } from '@/types';
import {
  addProjectMemberSchema,
  projectIdSchema,
  removeProjectMemberSchema,
  updateProjectMemberRoleSchema,
} from '../schemas';
import {
  addProjectMemberService,
  listProjectMembersService,
  removeProjectMemberService,
  updateProjectMemberRoleService,
} from '../services/project-members.service';
import type { ProjectMemberDetail } from '../types/project.types';

export async function addProjectMemberAction(
  projectId: string,
  userId: string,
  projectRole = 'MEMBER'
): Promise<ActionResult<Project>> {
  try {
    const user = await requirePermission([
      'projects.manage_members',
      'projects.edit',
    ]);

    const parsed = addProjectMemberSchema.safeParse({
      projectId,
      userId,
      projectRole,
    });
    if (!parsed.success) {
      return {
        ok: false,
        error:
          parsed.error.issues[0]?.message ?? 'Invalid project member input.',
      };
    }

    return await addProjectMemberService(user, parsed.data);
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to add member to project.'),
    };
  }
}

export async function updateProjectMemberRoleAction(
  projectId: string,
  userId: string,
  projectRole: string
): Promise<ActionResult<Project>> {
  try {
    const user = await requirePermission([
      'projects.manage_members',
      'projects.edit',
    ]);

    const parsed = updateProjectMemberRoleSchema.safeParse({
      projectId,
      userId,
      projectRole,
    });
    if (!parsed.success) {
      return {
        ok: false,
        error:
          parsed.error.issues[0]?.message ?? 'Invalid project member role.',
      };
    }

    return await updateProjectMemberRoleService(user, parsed.data);
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to update project member role.'),
    };
  }
}

export async function removeProjectMemberAction(
  projectId: string,
  userId: string
): Promise<ActionResult<Project>> {
  try {
    const user = await requirePermission([
      'projects.manage_members',
      'projects.edit',
    ]);

    const parsed = removeProjectMemberSchema.safeParse({ projectId, userId });
    if (!parsed.success) {
      return {
        ok: false,
        error:
          parsed.error.issues[0]?.message ?? 'Invalid project member input.',
      };
    }

    return await removeProjectMemberService(user, parsed.data);
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(
        err,
        'Failed to remove project member.'
      ),
    };
  }
}

export async function listProjectMembersAction(
  projectId: string
): Promise<ActionResult<ProjectMemberDetail[]>> {
  try {
    const user = await requirePermission('projects.view');

    const parsedId = projectIdSchema.safeParse(projectId);
    if (!parsedId.success) {
      return {
        ok: false,
        error: parsedId.error.issues[0]?.message ?? 'Invalid project ID.',
      };
    }

    return await listProjectMembersService(user, parsedId.data);
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to list project members.'),
    };
  }
}
