'use server';

import { requireAuth, getActionErrorMessage } from '@/lib/rbac';
import { DEFAULT_HR_WORKSPACE_ID } from '@/features/hr/constants/navigation';
import {
  resolveOptionalHrContextForCurrentUser,
  requireHrContext,
} from '@/features/hr/lib/authorization';
import type { ActionResult } from '@/types';
import {
  applyLeaveSchema,
  reviewLeaveSchema,
  updateLeaveBalanceSchema,
} from '../../schemas';
import {
  applyForLeave,
  cancelLeaveRequest,
  getOrInitLeaveBalance,
  listMyLeaveRequests,
  listWorkspaceLeaveBalances,
  listWorkspaceLeaveRequests,
  reviewLeaveRequest,
  updateLeaveQuotaBalance,
} from '../../services/leave/leave.service';
import { getOrInitHrmsPolicy } from '../../services/attendance/policy.service';
import { listHolidays } from '../../services/holidays-events.service';
import {
  listHrmsDepartmentsLite,
  listHrmsEmployeesLite,
} from '../../services/shared.service';
import { isDirectManagerUser } from '../../utils/authorization';
import { getCurrentYearInTimezone } from '../../utils/dateTime';
import type {
  HolidayDTO,
  HrmsEmployeeLiteDTO,
  LeaveBalanceDTO,
  LeaveRequestDTO,
  LeaveStatus,
  LeaveType,
  PaginatedResult,
} from '../../types';

export async function getMyLeavesWorkspaceAction(params?: {
  page?: number;
  pageSize?: number;
}): Promise<
  ActionResult<{
    balance: LeaveBalanceDTO;
    requests: PaginatedResult<LeaveRequestDTO>;
    holidays: HolidayDTO[];
    canApproveDirectTeam: boolean;
  }>
> {
  try {
    const user = await requireAuth();
    const workspaceId = user.workspaceId || DEFAULT_HR_WORKSPACE_ID;
    const policy = await getOrInitHrmsPolicy(workspaceId);
    const year = getCurrentYearInTimezone(policy.timezone);

    const [balance, requests, holidays] = await Promise.all([
      getOrInitLeaveBalance(workspaceId, user.id, year),
      listMyLeaveRequests(workspaceId, user.id, {
        page: params?.page,
        pageSize: params?.pageSize,
      }),
      listHolidays(workspaceId, year),
    ]);

    return {
      ok: true,
      data: {
        balance,
        requests,
        holidays,
        canApproveDirectTeam: isDirectManagerUser(user),
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to load your leave workspace.'),
    };
  }
}

export async function applyLeaveAction(
  input: unknown
): Promise<ActionResult<LeaveRequestDTO>> {
  try {
    const user = await requireAuth();
    const workspaceId = user.workspaceId || DEFAULT_HR_WORKSPACE_ID;
    const parsed = applyLeaveSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid leave request input.',
      };
    }

    const created = await applyForLeave({
      actor: user,
      workspaceId,
      leaveType: parsed.data.leaveType,
      fromDateKey: parsed.data.fromDateKey,
      toDateKey: parsed.data.toDateKey,
      isHalfDay: parsed.data.isHalfDay,
      reason: parsed.data.reason,
    });
    return { ok: true, data: created };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to apply for leave.'),
    };
  }
}

export async function cancelLeaveAction(
  leaveId: string
): Promise<ActionResult<LeaveRequestDTO>> {
  try {
    const user = await requireAuth();
    const workspaceId = user.workspaceId || DEFAULT_HR_WORKSPACE_ID;
    const hrRes = await resolveOptionalHrContextForCurrentUser(workspaceId);
    const allowHrOverride = Boolean(
      hrRes.context &&
        (hrRes.context.isMainAdmin ||
          hrRes.context.grantedPermissions.includes('hr.leaves.approve'))
    );

    const updated = await cancelLeaveRequest({
      actor: user,
      workspaceId,
      leaveId,
      allowHrOverride,
    });
    return { ok: true, data: updated };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to cancel leave request.'),
    };
  }
}

/**
 * HR-wide leave dashboard: requires explicit `hr.leaves.view` or `hr.leaves.approve` (never generic `hr.view`).
 */
export async function getHrLeavesWorkspaceAction(params?: {
  status?: LeaveStatus | 'ALL';
  leaveType?: LeaveType | 'ALL';
  departmentId?: string;
  search?: string;
  page?: number;
  pageSize?: number;
  balancesPage?: number;
  balancesPageSize?: number;
}): Promise<
  ActionResult<{
    requests: PaginatedResult<LeaveRequestDTO>;
    balances: PaginatedResult<LeaveBalanceDTO>;
    employees: HrmsEmployeeLiteDTO[];
    departments: Array<{ id: string; name: string }>;
  }>
> {
  try {
    const { context } = await requireHrContext([
      'hr.leaves.view',
      'hr.leaves.approve',
    ]);
    const policy = await getOrInitHrmsPolicy(context.workspaceId);
    const year = getCurrentYearInTimezone(policy.timezone);

    const [requests, balances, employees, departments] = await Promise.all([
      listWorkspaceLeaveRequests({
        workspaceId: context.workspaceId,
        status: params?.status,
        leaveType: params?.leaveType,
        departmentId: params?.departmentId,
        search: params?.search,
        page: params?.page,
        pageSize: params?.pageSize,
      }),
      listWorkspaceLeaveBalances(context.workspaceId, year, {
        departmentId: params?.departmentId,
        search: params?.search,
        page: params?.balancesPage,
        pageSize: params?.balancesPageSize,
      }),
      listHrmsEmployeesLite(context.workspaceId),
      listHrmsDepartmentsLite(context.workspaceId),
    ]);

    return {
      ok: true,
      data: { requests, balances, employees, departments },
    };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to load HR leave dashboard.'),
    };
  }
}

/**
 * Direct-Manager team leave scope: independent of `hr.*` permissions, strictly restricted
 * to employees whose `managerId === user.id`. Never exposes workspace-wide employees or balances.
 */
export async function getManagerTeamLeavesAction(params?: {
  status?: LeaveStatus | 'ALL';
  leaveType?: LeaveType | 'ALL';
  search?: string;
  page?: number;
  pageSize?: number;
  balancesPage?: number;
  balancesPageSize?: number;
}): Promise<
  ActionResult<{
    requests: PaginatedResult<LeaveRequestDTO>;
    balances: PaginatedResult<LeaveBalanceDTO>;
    employees: HrmsEmployeeLiteDTO[];
    departments: Array<{ id: string; name: string }>;
  }>
> {
  try {
    const user = await requireAuth();
    if (!isDirectManagerUser(user)) {
      return {
        ok: false,
        error: 'Only managers with direct reportees can access team leave approvals.',
      };
    }

    const workspaceId = user.workspaceId || DEFAULT_HR_WORKSPACE_ID;
    const policy = await getOrInitHrmsPolicy(workspaceId);
    const year = getCurrentYearInTimezone(policy.timezone);

    const [requests, balances, employees] = await Promise.all([
      listWorkspaceLeaveRequests({
        workspaceId,
        status: params?.status,
        leaveType: params?.leaveType,
        search: params?.search,
        managerOnlyUserId: user.id,
        page: params?.page,
        pageSize: params?.pageSize,
      }),
      listWorkspaceLeaveBalances(workspaceId, year, {
        managerId: user.id,
        search: params?.search,
        page: params?.balancesPage,
        pageSize: params?.balancesPageSize,
      }),
      listHrmsEmployeesLite(workspaceId, { managerId: user.id }),
    ]);

    const deptIds = Array.from(
      new Set(employees.map((e) => e.departmentId).filter((d): d is string => Boolean(d)))
    );
    const departments =
      deptIds.length > 0
        ? await listHrmsDepartmentsLite(workspaceId, { departmentIds: deptIds })
        : [];

    return {
      ok: true,
      data: { requests, balances, employees, departments },
    };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to load direct-report leave queue.'),
    };
  }
}

/**
 * HR-wide leave decision: strictly requires `hr.leaves.approve`.
 * Read-only `hr.leaves.view` NEVER grants approval/rejection capability.
 */
export async function reviewLeaveAction(
  input: unknown
): Promise<ActionResult<LeaveRequestDTO>> {
  try {
    const { user, context } = await requireHrContext('hr.leaves.approve');
    const parsed = reviewLeaveSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid review decision.',
      };
    }

    const updated = await reviewLeaveRequest({
      actor: user,
      workspaceId: context.workspaceId,
      leaveId: parsed.data.leaveId,
      decision: parsed.data.decision,
      reviewComment: parsed.data.reviewComment,
      enforceDirectManagerOnly: false,
    });
    return { ok: true, data: updated };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to review leave request.'),
    };
  }
}

/**
 * Direct-Manager leave approval/rejection: strictly limited to direct reportees (`managerId === actor.id`)
 * and blocks self-approval.
 */
export async function reviewDirectReportLeaveAction(
  input: unknown
): Promise<ActionResult<LeaveRequestDTO>> {
  try {
    const user = await requireAuth();
    if (!isDirectManagerUser(user)) {
      return {
        ok: false,
        error: 'You are not authorized to approve direct-report leave requests.',
      };
    }
    const parsed = reviewLeaveSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid review decision.',
      };
    }

    const workspaceId = user.workspaceId || DEFAULT_HR_WORKSPACE_ID;
    const updated = await reviewLeaveRequest({
      actor: user,
      workspaceId,
      leaveId: parsed.data.leaveId,
      decision: parsed.data.decision,
      reviewComment: parsed.data.reviewComment,
      enforceDirectManagerOnly: true,
    });
    return { ok: true, data: updated };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to review direct-report leave request.'),
    };
  }
}

export async function updateLeaveBalanceAction(
  input: unknown
): Promise<ActionResult<LeaveBalanceDTO>> {
  try {
    const { user, context } = await requireHrContext('hr.leaves.approve');
    const parsed = updateLeaveBalanceSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid leave quota input.',
      };
    }

    const updated = await updateLeaveQuotaBalance({
      actor: user,
      workspaceId: context.workspaceId,
      userId: parsed.data.userId,
      year: parsed.data.year,
      clTotal: parsed.data.clTotal,
      slTotal: parsed.data.slTotal,
      elTotal: parsed.data.elTotal,
      compOffTotal: parsed.data.compOffTotal,
    });
    return { ok: true, data: updated };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to update leave quota.'),
    };
  }
}
