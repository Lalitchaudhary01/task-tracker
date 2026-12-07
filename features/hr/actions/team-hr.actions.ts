'use server';

import { getActionErrorMessage } from '@/lib/rbac';
import type { ActionResult } from '@/types';
import { requireHrContext } from '../lib/authorization';
import {
  createTeamSchema,
  deleteTeamSchema,
  teamListQuerySchema,
  toggleTeamStatusSchema,
  updateTeamSchema,
} from '../schemas/hr.schemas';
import {
  createTeam,
  deleteTeam,
  listTeams,
  toggleTeamStatus,
  updateTeam,
} from '../services/team.service';
import type { HrTeamDTO, PaginatedResult } from '../types';

export async function listTeamsAction(input?: {
  search?: string;
  departmentId?: string;
  status?: 'ALL' | 'ACTIVE' | 'INACTIVE';
  page?: number;
  pageSize?: number;
}): Promise<ActionResult<PaginatedResult<HrTeamDTO>>> {
  try {
    const { context } = await requireHrContext('hr.view');
    const parsed = teamListQuerySchema.safeParse(input ?? {});
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid team query.',
      };
    }
    const data = await listTeams(context.workspaceId, parsed.data);
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to load teams.'),
    };
  }
}

export async function createTeamAction(input: {
  name: string;
  description?: string;
  departmentId: string;
  leadId?: string | null;
  isActive?: boolean;
}): Promise<ActionResult<HrTeamDTO>> {
  try {
    const { user, context } = await requireHrContext('hr.manage_teams');
    const parsed = createTeamSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid team details.',
      };
    }
    const data = await createTeam(user, context.workspaceId, parsed.data);
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to create team.'),
    };
  }
}

export async function updateTeamAction(input: {
  id: string;
  name?: string;
  description?: string;
  departmentId?: string;
  leadId?: string | null;
  isActive?: boolean;
}): Promise<ActionResult<HrTeamDTO>> {
  try {
    const { user, context } = await requireHrContext('hr.manage_teams');
    const parsed = updateTeamSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid team update.',
      };
    }
    const data = await updateTeam(user, context.workspaceId, parsed.data);
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to update team.'),
    };
  }
}

export async function toggleTeamStatusAction(input: {
  id: string;
  isActive: boolean;
}): Promise<ActionResult<HrTeamDTO>> {
  try {
    const { user, context } = await requireHrContext('hr.manage_teams');
    const parsed = toggleTeamStatusSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid team status payload.',
      };
    }
    const data = await toggleTeamStatus(
      user,
      context.workspaceId,
      parsed.data.id,
      parsed.data.isActive
    );
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to update team status.'),
    };
  }
}

export async function deleteTeamAction(input: {
  id: string;
  reassignToTeamId?: string | null;
}): Promise<ActionResult> {
  try {
    const { user, context } = await requireHrContext('hr.manage_teams');
    const parsed = deleteTeamSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid delete team request.',
      };
    }
    await deleteTeam(
      user,
      context.workspaceId,
      parsed.data.id,
      parsed.data.reassignToTeamId
    );
    return { ok: true, data: undefined };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to delete team.'),
    };
  }
}
