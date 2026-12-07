'use server';

import { getActionErrorMessage } from '@/lib/rbac';
import type { ActionResult } from '@/types';
import { requireHrContext } from '../lib/authorization';
import {
  createDepartmentSchema,
  deleteDepartmentSchema,
  departmentListQuerySchema,
  toggleDepartmentStatusSchema,
  updateDepartmentSchema,
} from '../schemas/hr.schemas';
import {
  createDepartment,
  deleteDepartment,
  listDepartments,
  toggleDepartmentStatus,
  updateDepartment,
} from '../services/department.service';
import type { HrDepartmentDTO, PaginatedResult } from '../types';

export async function listDepartmentsAction(input?: {
  search?: string;
  status?: 'ALL' | 'ACTIVE' | 'INACTIVE';
  page?: number;
  pageSize?: number;
}): Promise<ActionResult<PaginatedResult<HrDepartmentDTO>>> {
  try {
    const { context } = await requireHrContext('hr.view');
    const parsed = departmentListQuerySchema.safeParse(input ?? {});
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid department query.',
      };
    }
    const data = await listDepartments(context.workspaceId, parsed.data);
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to load departments.'),
    };
  }
}

export async function createDepartmentAction(input: {
  name: string;
  description?: string;
  headId?: string | null;
  isActive?: boolean;
}): Promise<ActionResult<HrDepartmentDTO>> {
  try {
    const { user, context } = await requireHrContext('hr.manage_departments');
    const parsed = createDepartmentSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid department details.',
      };
    }
    const data = await createDepartment(user, context.workspaceId, parsed.data);
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to create department.'),
    };
  }
}

export async function updateDepartmentAction(input: {
  id: string;
  name?: string;
  description?: string;
  headId?: string | null;
  isActive?: boolean;
}): Promise<ActionResult<HrDepartmentDTO>> {
  try {
    const { user, context } = await requireHrContext('hr.manage_departments');
    const parsed = updateDepartmentSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid department update.',
      };
    }
    const data = await updateDepartment(user, context.workspaceId, parsed.data);
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to update department.'),
    };
  }
}

export async function toggleDepartmentStatusAction(input: {
  id: string;
  isActive: boolean;
}): Promise<ActionResult<HrDepartmentDTO>> {
  try {
    const { user, context } = await requireHrContext('hr.manage_departments');
    const parsed = toggleDepartmentStatusSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid department status payload.',
      };
    }
    const data = await toggleDepartmentStatus(
      user,
      context.workspaceId,
      parsed.data.id,
      parsed.data.isActive
    );
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to toggle department status.'),
    };
  }
}

export async function deleteDepartmentAction(input: {
  id: string;
  reassignDepartmentId?: string | null;
}): Promise<ActionResult> {
  try {
    const { user, context } = await requireHrContext('hr.manage_departments');
    const parsed = deleteDepartmentSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid delete department request.',
      };
    }
    await deleteDepartment(
      user,
      context.workspaceId,
      parsed.data.id,
      parsed.data.reassignDepartmentId
    );
    return { ok: true, data: undefined };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to delete department.'),
    };
  }
}
