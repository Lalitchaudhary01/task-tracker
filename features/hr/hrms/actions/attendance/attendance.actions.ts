'use server';

import { requireAuth, getActionErrorMessage } from '@/lib/rbac';
import { DEFAULT_HR_WORKSPACE_ID } from '@/features/hr/constants/navigation';
import { requireHrContext } from '@/features/hr/lib/authorization';
import type { ActionResult } from '@/types';
import {
  adminMarkAttendanceSchema,
  checkInSchema,
  checkOutSchema,
  reviewAttendanceCorrectionSchema,
  submitAttendanceCorrectionSchema,
} from '../../schemas';
import {
  adminMarkAttendance,
  checkInEmployee,
  checkOutEmployee,
  getTodayAttendanceForUser,
  getWorkspaceAttendanceSummaryStats,
  listMyAttendanceCalendarMonth,
  listMyAttendanceRecords,
  listPendingCorrections,
  listWorkspaceAttendanceRecords,
  reviewAttendanceCorrection,
  submitAttendanceCorrection,
} from '../../services/attendance/attendance.service';
import { getOrInitHrmsPolicy } from '../../services/attendance/policy.service';
import { getEmployeeBiometricStatus } from '../../services/biometric/biometric.service';
import {
  listHrmsDepartmentsLite,
  listHrmsEmployeesLite,
} from '../../services/shared.service';
import { formatDateKeyInTimezone } from '../../utils/dateTime';
import type {
  AttendanceCorrectionDTO,
  AttendanceRecordDTO,
  AttendanceStatus,
  AttendanceSummaryStatsDTO,
  BiometricStatusDTO,
  HrmsEmployeeLiteDTO,
  HrmsPolicySettingsDTO,
  PaginatedResult,
} from '../../types';

function resolveUserWorkspaceId(user: { workspaceId?: string }): string {
  return user.workspaceId || DEFAULT_HR_WORKSPACE_ID;
}

export async function getMyAttendanceWorkspaceAction(params?: {
  fromDateKey?: string;
  toDateKey?: string;
  monthKey?: string;
  page?: number;
  pageSize?: number;
}): Promise<
  ActionResult<{
    today: AttendanceRecordDTO | null;
    history: PaginatedResult<AttendanceRecordDTO>;
    calendarRecords: AttendanceRecordDTO[];
    policy: HrmsPolicySettingsDTO;
    biometricStatus: BiometricStatusDTO;
    todayDateKey: string;
  }>
> {
  try {
    const user = await requireAuth();
    const workspaceId = resolveUserWorkspaceId(user);
    const policy = await getOrInitHrmsPolicy(workspaceId);
    const todayDateKey = formatDateKeyInTimezone(new Date(), policy.timezone);
    const activeMonthKey = params?.monthKey || todayDateKey.slice(0, 7);

    const [today, history, calendarRecords, biometricStatus] = await Promise.all([
      getTodayAttendanceForUser(workspaceId, user.id),
      listMyAttendanceRecords({
        workspaceId,
        userId: user.id,
        fromDateKey: params?.fromDateKey,
        toDateKey: params?.toDateKey,
        page: params?.page,
        pageSize: params?.pageSize,
      }),
      listMyAttendanceCalendarMonth({
        workspaceId,
        userId: user.id,
        monthKey: activeMonthKey,
      }),
      getEmployeeBiometricStatus(workspaceId, user.id),
    ]);

    return {
      ok: true,
      data: {
        today,
        history,
        calendarRecords,
        policy,
        biometricStatus,
        todayDateKey,
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to load your attendance workspace.'),
    };
  }
}

export async function checkInAction(
  input: unknown
): Promise<ActionResult<AttendanceRecordDTO>> {
  try {
    const user = await requireAuth();
    const workspaceId = resolveUserWorkspaceId(user);
    const parsed = checkInSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid check-in payload.',
      };
    }

    const record = await checkInEmployee({
      actor: user,
      workspaceId,
      latitude: parsed.data.latitude,
      longitude: parsed.data.longitude,
      descriptor: parsed.data.descriptor,
      livenessTelemetry: parsed.data.livenessTelemetry,
      notes: parsed.data.notes,
    });
    return { ok: true, data: record };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Check-in failed.'),
    };
  }
}

export async function checkOutAction(
  input: unknown
): Promise<ActionResult<AttendanceRecordDTO>> {
  try {
    const user = await requireAuth();
    const workspaceId = resolveUserWorkspaceId(user);
    const parsed = checkOutSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid check-out payload.',
      };
    }

    const record = await checkOutEmployee({
      actor: user,
      workspaceId,
      latitude: parsed.data.latitude,
      longitude: parsed.data.longitude,
      descriptor: parsed.data.descriptor,
      notes: parsed.data.notes,
    });
    return { ok: true, data: record };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Check-out failed.'),
    };
  }
}

export async function submitAttendanceCorrectionAction(
  input: unknown
): Promise<ActionResult<AttendanceCorrectionDTO>> {
  try {
    const user = await requireAuth();
    const workspaceId = resolveUserWorkspaceId(user);
    const parsed = submitAttendanceCorrectionSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid correction request.',
      };
    }

    const data = await submitAttendanceCorrection({
      actor: user,
      workspaceId,
      attendanceId: parsed.data.attendanceId,
      requestedCheckInTime: parsed.data.requestedCheckInTime,
      requestedCheckOutTime: parsed.data.requestedCheckOutTime,
      reason: parsed.data.reason,
    });
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to submit attendance correction.'),
    };
  }
}

export async function getHrAttendanceDashboardAction(params?: {
  dateKey?: string;
  fromDateKey?: string;
  toDateKey?: string;
  departmentId?: string;
  status?: AttendanceStatus;
  search?: string;
  page?: number;
  pageSize?: number;
  correctionStatus?: 'PENDING' | 'APPROVED' | 'REJECTED';
  correctionsPage?: number;
  correctionsPageSize?: number;
}): Promise<
  ActionResult<{
    stats: AttendanceSummaryStatsDTO;
    records: PaginatedResult<AttendanceRecordDTO>;
    corrections: PaginatedResult<AttendanceCorrectionDTO>;
    policy: HrmsPolicySettingsDTO;
    employees: HrmsEmployeeLiteDTO[];
    departments: Array<{ id: string; name: string }>;
  }>
> {
  try {
    const { context } = await requireHrContext([
      'hr.attendance.view',
      'hr.attendance.manage',
    ]);
    const workspaceId = context.workspaceId;

    const [stats, records, corrections, policy, employees, departments] =
      await Promise.all([
        getWorkspaceAttendanceSummaryStats(workspaceId),
        listWorkspaceAttendanceRecords({
          workspaceId,
          dateKey: params?.dateKey,
          fromDateKey: params?.fromDateKey,
          toDateKey: params?.toDateKey,
          departmentId: params?.departmentId,
          status: params?.status,
          search: params?.search,
          page: params?.page,
          pageSize: params?.pageSize,
        }),
        listPendingCorrections({
          workspaceId,
          status: params?.correctionStatus ?? 'PENDING',
          page: params?.correctionsPage,
          pageSize: params?.correctionsPageSize,
        }),
        getOrInitHrmsPolicy(workspaceId),
        listHrmsEmployeesLite(workspaceId),
        listHrmsDepartmentsLite(workspaceId),
      ]);

    return {
      ok: true,
      data: {
        stats,
        records,
        corrections,
        policy,
        employees,
        departments,
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to load HR attendance dashboard.'),
    };
  }
}

export async function reviewAttendanceCorrectionAction(
  input: unknown
): Promise<ActionResult<{ reviewed: boolean }>> {
  try {
    const { user, context } = await requireHrContext('hr.attendance.manage');
    const parsed = reviewAttendanceCorrectionSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid correction review input.',
      };
    }

    await reviewAttendanceCorrection({
      actor: user,
      workspaceId: context.workspaceId,
      correctionId: parsed.data.correctionId,
      decision: parsed.data.decision,
      reviewComment: parsed.data.reviewComment,
    });
    return { ok: true, data: { reviewed: true } };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to review correction.'),
    };
  }
}

export async function adminMarkAttendanceAction(
  input: unknown
): Promise<ActionResult<AttendanceRecordDTO>> {
  try {
    const { user, context } = await requireHrContext('hr.attendance.manage');
    const parsed = adminMarkAttendanceSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid attendance mark input.',
      };
    }

    const record = await adminMarkAttendance({
      actor: user,
      workspaceId: context.workspaceId,
      userId: parsed.data.userId,
      dateKey: parsed.data.dateKey,
      status: parsed.data.status,
      checkInTime: parsed.data.checkInTime,
      checkOutTime: parsed.data.checkOutTime,
      notes: parsed.data.notes,
    });
    return { ok: true, data: record };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to mark attendance.'),
    };
  }
}
