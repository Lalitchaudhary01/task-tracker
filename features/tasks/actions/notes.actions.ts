'use server';

import type { ActionResult, WorkspaceNote } from '@/types';
import type { CreateNoteInput, UpdateNoteInput } from '../types/task.types';
import {
  createNoteAction as _createNoteAction,
  deleteNoteAction as _deleteNoteAction,
  updateNoteAction as _updateNoteAction,
} from './task-notes.actions';

export async function createNoteAction(
  input: CreateNoteInput
): Promise<ActionResult<WorkspaceNote>> {
  return _createNoteAction(input);
}

export async function updateNoteAction(
  noteId: string,
  updates: UpdateNoteInput
): Promise<ActionResult<WorkspaceNote>> {
  return _updateNoteAction(noteId, updates);
}

export async function deleteNoteAction(noteId: string): Promise<ActionResult> {
  return _deleteNoteAction(noteId);
}
