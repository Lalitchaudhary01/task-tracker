'use server';

import { getActionErrorMessage } from '@/lib/rbac';
import type { ActionResult, EmploymentType, OnboardingStatus } from '@/types';
import { requireHrContext } from '../lib/authorization';
import {
  deactivateEmployeeSchema,
  employeeDirectoryQuerySchema,
  hrEntityIdSchema,
  restoreEmployeeSchema,
  softDeleteEmployeeSchema,
  updateEmployeeLifecycleSchema,
} from '../schemas/hr.schemas';
import {
  getEmployeeDependencySummary,
  queryEmployeesPaginated,
} from '../services/employee-directory.service';
import {
  activateEmployee,
  deactivateEmployee,
  restoreEmployee,
  revokeEmployeeSessions,
  softDeleteEmployee,
  updateEmployeeHrProfile,
} from '../services/employee-lifecycle.service';
import type {
  HrEmployeeDTO,
  HrEmployeeDependencySummaryDTO,
  PaginatedResult,
} from '../types';

export async function listHrEmployeesAction(input?: {
  search?: string;
  departmentId?: string;
  teamId?: string;
  roleId?: string;
  status?: 'ALL' | 'ACTIVE' | 'INACTIVE' | 'DELETED';
  employmentType?: 'ALL' | 'FULL_TIME' | 'PART_TIME' | 'CONTRACT' | 'INTERN';
  includeDeleted?: boolean;
  page?: number;
  pageSize?: number;
}): Promise<ActionResult<PaginatedResult<HrEmployeeDTO>>> {
  try {
    const { context } = await requireHrContext('hr.view');
    const parsed = employeeDirectoryQuerySchema.safeParse(input ?? {});
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid employee directory query.',
      };
    }
    const data = await queryEmployeesPaginated(context.workspaceId, parsed.data);
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to load HR employees.'),
    };
  }
}

export async function getEmployeeDependencySummaryAction(
  userId: string
): Promise<ActionResult<HrEmployeeDependencySummaryDTO>> {
  try {
    const { context } = await requireHrContext('hr.view');
    const parsed = hrEntityIdSchema.safeParse(userId);
    if (!parsed.success) {
      return { ok: false, error: 'Invalid employee ID.' };
    }
    const data = await getEmployeeDependencySummary(context.workspaceId, parsed.data);
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to inspect employee dependencies.'),
    };
  }
}

export async function updateEmployeeHrProfileAction(input: {
  userId: string;
  employeeCode?: string | null;
  employmentType?: EmploymentType;
  phone?: string;
  onboardingStatus?: OnboardingStatus;
  roleTitle?: string;
  departmentId?: string;
  teamId?: string | null;
  managerId?: string | null;
  teamLeadId?: string | null;
  location?: string;
  joinedDate?: string;
  bio?: string;
}): Promise<ActionResult<HrEmployeeDTO>> {
  try {
    const { user, context } = await requireHrContext('hr.manage_employees');
    const parsed = updateEmployeeLifecycleSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid employee HR update.',
      };
    }
    const data = await updateEmployeeHrProfile(
      user,
      context.workspaceId,
      parsed.data
    );
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to update employee HR profile.'),
    };
  }
}

export async function deactivateEmployeeAction(input: {
  userId: string;
  reassignToUserId?: string | null;
  reason?: string;
}): Promise<
  ActionResult<{
    employee: HrEmployeeDTO;
    summary: HrEmployeeDependencySummaryDTO;
    reassigned?: { movedProjects: number; movedOpenTasks: number };
  }>
> {
  try {
    const { user, context } = await requireHrContext('hr.manage_employees');
    const parsed = deactivateEmployeeSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid deactivation payload.',
      };
    }
    const data = await deactivateEmployee(user, context.workspaceId, parsed.data);
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to deactivate employee.'),
    };
  }
}

export async function activateEmployeeAction(
  userId: string
): Promise<ActionResult<HrEmployeeDTO>> {
  try {
    const { user, context } = await requireHrContext('hr.manage_employees');
    const parsed = hrEntityIdSchema.safeParse(userId);
    if (!parsed.success) {
      return { ok: false, error: 'Invalid employee ID.' };
    }
    const data = await activateEmployee(user, context.workspaceId, parsed.data);
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to activate employee.'),
    };
  }
}

export async function softDeleteEmployeeAction(input: {
  userId: string;
  reassignToUserId?: string | null;
  acknowledgeOutstanding?: boolean;
}): Promise<
  ActionResult<{
    employee: HrEmployeeDTO;
    reassigned?: { movedProjects: number; movedOpenTasks: number };
  }>
> {
  try {
    const { user, context } = await requireHrContext('hr.manage_employees');
    const parsed = softDeleteEmployeeSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid soft-delete payload.',
      };
    }
    const data = await softDeleteEmployee(user, context.workspaceId, parsed.data);
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to soft-delete employee.'),
    };
  }
}

export async function restoreEmployeeAction(input: {
  userId: string;
  activateImmediately?: boolean;
}): Promise<ActionResult<HrEmployeeDTO>> {
  try {
    const { user, context } = await requireHrContext('hr.manage_employees');
    const parsed = restoreEmployeeSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid restore payload.',
      };
    }
    const data = await restoreEmployee(
      user,
      context.workspaceId,
      parsed.data.userId,
      parsed.data.activateImmediately
    );
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to restore employee.'),
    };
  }
}

export async function revokeEmployeeSessionsAction(
  userId: string
): Promise<ActionResult<{ tokenVersion: number }>> {
  try {
    const { user, context } = await requireHrContext('hr.manage_employees');
    const parsed = hrEntityIdSchema.safeParse(userId);
    if (!parsed.success) {
      return { ok: false, error: 'Invalid employee ID.' };
    }
    const data = await revokeEmployeeSessions(
      user,
      context.workspaceId,
      parsed.data
    );
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to revoke sessions.'),
    };
  }
}
