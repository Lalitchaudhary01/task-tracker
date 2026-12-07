'use server';

import type { ActionResult, Project } from '@/types';
import type {
  CreateProjectInputAction,
  ProjectByIdResult,
  UpdateProjectInputAction,
} from '../types/project.types';
import {
  createProjectAction as _createProjectAction,
  deleteProjectAction as _deleteProjectAction,
  getProjectByIdAction as _getProjectByIdAction,
  updateProjectAction as _updateProjectAction,
} from './project.actions';
import {
  addProjectMemberAction as _addProjectMemberAction,
  removeProjectMemberAction as _removeProjectMemberAction,
} from './project-members.actions';

export type { CreateProjectInputAction } from '../types/project.types';

export async function createProjectAction(
  input: CreateProjectInputAction
): Promise<ActionResult<Project>> {
  return _createProjectAction(input);
}

export async function updateProjectAction(
  projectId: string,
  updates: UpdateProjectInputAction
): Promise<ActionResult<Project>> {
  return _updateProjectAction(projectId, updates);
}

export async function deleteProjectAction(
  projectId: string
): Promise<ActionResult> {
  return _deleteProjectAction(projectId);
}

export async function addProjectMemberAction(
  projectId: string,
  userId: string,
  projectRole = 'MEMBER'
): Promise<ActionResult<Project>> {
  return _addProjectMemberAction(projectId, userId, projectRole);
}

export async function getProjectByIdAction(
  projectId: string
): Promise<ProjectByIdResult> {
  return _getProjectByIdAction(projectId);
}

export async function removeProjectMemberAction(
  projectId: string,
  userId: string
): Promise<ActionResult<Project>> {
  return _removeProjectMemberAction(projectId, userId);
}
