'use server';

import { getActionErrorMessage, requirePermission } from '@/lib/rbac';
import type { ActionResult, Project } from '@/types';
import {
  createProjectSchema,
  projectIdSchema,
  projectSearchSchema,
  updateProjectSchema,
} from '../schemas';
import {
  createProjectService,
  deleteProjectService,
  getProjectByIdService,
  listProjectsService,
  updateProjectService,
} from '../services/project.service';
import type {
  CreateProjectInputAction,
  ProjectByIdResult,
  ProjectSearchInput,
  ProjectSearchResult,
  UpdateProjectInputAction,
} from '../types/project.types';

export type { CreateProjectInputAction } from '../types/project.types';

export async function createProjectAction(
  input: CreateProjectInputAction
): Promise<ActionResult<Project>> {
  try {
    const user = await requirePermission('projects.create');

    const parsed = createProjectSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Project name is required.',
      };
    }

    return await createProjectService(user, parsed.data);
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to create project.'),
    };
  }
}

export async function updateProjectAction(
  projectId: string,
  updates: UpdateProjectInputAction
): Promise<ActionResult<Project>> {
  try {
    const canManageMembersOnly =
      updates.memberIds !== undefined && Object.keys(updates).length === 1;

    const user = await requirePermission(
      canManageMembersOnly
        ? ['projects.manage_members', 'projects.edit']
        : 'projects.edit'
    );

    const parsedId = projectIdSchema.safeParse(projectId);
    const parsedUpdates = updateProjectSchema.safeParse(updates);
    if (!parsedId.success || !parsedUpdates.success) {
      return {
        ok: false,
        error:
          parsedId.error?.issues[0]?.message ??
          parsedUpdates.error?.issues[0]?.message ??
          'Invalid project update payload.',
      };
    }

    return await updateProjectService(user, parsedId.data, parsedUpdates.data);
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to update project.'),
    };
  }
}

export async function deleteProjectAction(
  projectId: string
): Promise<ActionResult> {
  try {
    const user = await requirePermission('projects.delete');

    const parsedId = projectIdSchema.safeParse(projectId);
    if (!parsedId.success) {
      return {
        ok: false,
        error: parsedId.error.issues[0]?.message ?? 'Invalid project ID.',
      };
    }

    return await deleteProjectService(user, parsedId.data);
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to delete project.'),
    };
  }
}

export async function getProjectByIdAction(
  projectId: string
): Promise<ProjectByIdResult> {
  try {
    const user = await requirePermission('projects.view');

    const parsedId = projectIdSchema.safeParse(projectId);
    if (!parsedId.success) {
      return {
        ok: false,
        status: 400,
        error: parsedId.error.issues[0]?.message ?? 'Invalid project ID.',
      };
    }

    return await getProjectByIdService(user, parsedId.data);
  } catch (err) {
    return {
      ok: false,
      status: 403,
      error: getActionErrorMessage(err, 'Project access denied.'),
    };
  }
}

export async function listProjectsAction(
  input: ProjectSearchInput = {}
): Promise<ActionResult<ProjectSearchResult>> {
  try {
    const user = await requirePermission('projects.view');

    const parsed = projectSearchSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error:
          parsed.error.issues[0]?.message ?? 'Invalid project list parameters.',
      };
    }

    const result = await listProjectsService(user, parsed.data);
    return { ok: true, data: result };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to load projects.'),
    };
  }
}
