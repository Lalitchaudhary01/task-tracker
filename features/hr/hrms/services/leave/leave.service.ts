import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { recordAuditLog } from '@/lib/audit';
import { AuthError, type AuthUser } from '@/lib/rbac';
import type { LeaveStatus, LeaveType } from '@prisma/client';
import {
  calculateLeaveBreakdown,
  formatDateKeyInTimezone,
  getCurrentYearInTimezone,
  parseZonedDateTime,
} from '../../utils/dateTime';
import { getOrInitHrmsPolicy } from '../attendance/policy.service';
import {
  dispatchHrmsNotificationToReviewersAndManager,
  dispatchHrmsNotificationToUsers,
} from '../notifications/hrms-notification.service';
import { buildPaginatedResponse, normalizePagination } from '../../utils/pagination';
import type { LeaveBalanceDTO, LeaveRequestDTO, PaginatedResult } from '../../types';

type DbClient = Prisma.TransactionClient | typeof prisma;

/** Pure policy check: verifies available quota after counting already used + pending days. */
export function assertLeaveQuotaSufficient(params: {
  leaveType: LeaveType;
  totalEntitlement: number;
  usedDays: number;
  pendingDays: number;
  requestedDays: number;
  year: number;
}): void {
  if (params.leaveType === 'LOP') return;
  const available = Number(
    (params.totalEntitlement - params.usedDays - params.pendingDays).toFixed(2)
  );
  if (available < params.requestedDays) {
    throw new AuthError(
      `Insufficient ${params.leaveType} balance for ${params.year}: requested ${params.requestedDays}d, available ${Math.max(0, available)}d (${params.pendingDays}d pending).`,
      400
    );
  }
}

/** Pure policy check: blocks employee self-cancellation once an approved leave has started/elapsed. */
export function assertLeaveCancellable(params: {
  status: LeaveStatus;
  fromDateKey: string;
  todayKey: string;
  allowHrOverride?: boolean;
}): void {
  if (params.status === 'CANCELLED' || params.status === 'REJECTED') {
    throw new AuthError('This leave request is already closed.', 409);
  }
  if (
    params.status === 'APPROVED' &&
    !params.allowHrOverride &&
    params.fromDateKey <= params.todayKey
  ) {
    throw new AuthError(
      'Approved leaves that have already started or elapsed cannot be self-cancelled. Contact HR for an override.',
      403
    );
  }
}

/** Pure conflict guard: never overwrite attendance rows that contain real employee punches. */
export function shouldPreserveAttendanceRecordOnLeaveApproval(rec: {
  checkInTime: Date | null;
  checkOutTime: Date | null;
} | null): boolean {
  if (!rec) return false;
  return rec.checkInTime !== null || rec.checkOutTime !== null;
}

function getBalanceFields(leaveType: LeaveType): {
  totalField: 'clTotal' | 'slTotal' | 'elTotal' | 'compOffTotal' | null;
  usedField: 'clUsed' | 'slUsed' | 'elUsed' | 'compOffUsed' | 'lopUsed';
} {
  switch (leaveType) {
    case 'CL':
      return { totalField: 'clTotal', usedField: 'clUsed' };
    case 'SL':
      return { totalField: 'slTotal', usedField: 'slUsed' };
    case 'EL':
      return { totalField: 'elTotal', usedField: 'elUsed' };
    case 'COMP_OFF':
      return { totalField: 'compOffTotal', usedField: 'compOffUsed' };
    case 'LOP':
      return { totalField: null, usedField: 'lopUsed' };
  }
}

function serializeLeaveBalance(row: {
  id: string;
  workspaceId: string;
  userId: string;
  year: number;
  clTotal: number;
  clUsed: number;
  slTotal: number;
  slUsed: number;
  elTotal: number;
  elUsed: number;
  compOffTotal: number;
  compOffUsed: number;
  lopUsed: number;
  user: {
    name: string;
    employeeCode: string | null;
    department: { name: string } | null;
  };
}): LeaveBalanceDTO {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    userId: row.userId,
    employeeName: row.user.name,
    employeeCode: row.user.employeeCode,
    departmentName: row.user.department?.name ?? null,
    year: row.year,
    clTotal: row.clTotal,
    clUsed: row.clUsed,
    clRemaining: Math.max(0, Number((row.clTotal - row.clUsed).toFixed(2))),
    slTotal: row.slTotal,
    slUsed: row.slUsed,
    slRemaining: Math.max(0, Number((row.slTotal - row.slUsed).toFixed(2))),
    elTotal: row.elTotal,
    elUsed: row.elUsed,
    elRemaining: Math.max(0, Number((row.elTotal - row.elUsed).toFixed(2))),
    compOffTotal: row.compOffTotal,
    compOffUsed: row.compOffUsed,
    compOffRemaining: Math.max(
      0,
      Number((row.compOffTotal - row.compOffUsed).toFixed(2))
    ),
    lopUsed: row.lopUsed,
  };
}

function serializeLeaveRequest(row: {
  id: string;
  workspaceId: string;
  userId: string;
  leaveType: LeaveType;
  fromDate: Date;
  toDate: Date;
  fromDateKey: string;
  toDateKey: string;
  totalDays: number;
  isHalfDay: boolean;
  reason: string;
  status: LeaveStatus;
  reviewedById: string | null;
  reviewedBy: { name: string } | null;
  reviewComment: string;
  reviewedAt: Date | null;
  cancelledAt: Date | null;
  createdAt: Date;
  user: {
    name: string;
    email: string;
    employeeCode: string | null;
    departmentId: string | null;
    managerId: string | null;
    department: { name: string } | null;
  };
}): LeaveRequestDTO {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    userId: row.userId,
    employeeName: row.user.name,
    employeeEmail: row.user.email,
    employeeCode: row.user.employeeCode,
    departmentId: row.user.departmentId,
    departmentName: row.user.department?.name ?? null,
    managerId: row.user.managerId,
    leaveType: row.leaveType,
    fromDate: row.fromDate.toISOString(),
    toDate: row.toDate.toISOString(),
    fromDateKey: row.fromDateKey,
    toDateKey: row.toDateKey,
    totalDays: row.totalDays,
    isHalfDay: row.isHalfDay,
    reason: row.reason,
    status: row.status,
    reviewedById: row.reviewedById,
    reviewedByName: row.reviewedBy?.name ?? null,
    reviewComment: row.reviewComment,
    reviewedAt: row.reviewedAt ? row.reviewedAt.toISOString() : null,
    cancelledAt: row.cancelledAt ? row.cancelledAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

const LEAVE_INCLUDE = {
  user: {
    select: {
      name: true,
      email: true,
      employeeCode: true,
      departmentId: true,
      managerId: true,
      department: { select: { name: true } },
    },
  },
  reviewedBy: { select: { name: true } },
};

async function fetchExcludedHolidayDateKeys(
  db: DbClient,
  workspaceId: string,
  fromDateKey: string,
  toDateKey: string
): Promise<Set<string>> {
  const rows = await db.holiday.findMany({
    where: {
      workspaceId,
      dateKey: { gte: fromDateKey, lte: toDateKey },
      isOptional: false,
    },
    select: { dateKey: true },
  });
  return new Set(rows.map((r) => r.dateKey));
}

export async function getOrInitLeaveBalance(
  workspaceId: string,
  userId: string,
  year: number = getCurrentYearInTimezone(),
  db: DbClient = prisma
): Promise<LeaveBalanceDTO> {
  const policy = await getOrInitHrmsPolicy(workspaceId);
  const row = await db.leaveBalance.upsert({
    where: {
      workspaceId_userId_year: { workspaceId, userId, year },
    },
    update: {},
    create: {
      workspaceId,
      userId,
      year,
      clTotal: policy.defaultClQuota,
      slTotal: policy.defaultSlQuota,
      elTotal: policy.defaultElQuota,
      compOffTotal: policy.defaultCompOffQuota,
    },
    include: {
      user: {
        select: {
          name: true,
          employeeCode: true,
          department: { select: { name: true } },
        },
      },
    },
  });

  return serializeLeaveBalance(row);
}

export async function listWorkspaceLeaveBalances(
  workspaceId: string,
  year: number = getCurrentYearInTimezone(),
  options?: {
    managerId?: string;
    departmentId?: string;
    search?: string;
    page?: number;
    pageSize?: number;
  }
): Promise<PaginatedResult<LeaveBalanceDTO>> {
  const { page, pageSize, skip, take } = normalizePagination({
    page: options?.page,
    pageSize: options?.pageSize,
  });

  const where = {
    workspaceId,
    year,
    user: {
      deletedAt: null,
      ...(options?.managerId ? { managerId: options.managerId } : {}),
      ...(options?.departmentId ? { departmentId: options.departmentId } : {}),
      ...(options?.search?.trim()
        ? {
            OR: [
              { name: { contains: options.search.trim(), mode: 'insensitive' as const } },
              { employeeCode: { contains: options.search.trim(), mode: 'insensitive' as const } },
              { email: { contains: options.search.trim(), mode: 'insensitive' as const } },
            ],
          }
        : {}),
    },
  };

  const [total, rows] = await Promise.all([
    prisma.leaveBalance.count({ where }),
    prisma.leaveBalance.findMany({
      where,
      include: {
        user: {
          select: {
            name: true,
            employeeCode: true,
            department: { select: { name: true } },
          },
        },
      },
      orderBy: { user: { name: 'asc' } },
      skip,
      take,
    }),
  ]);

  return buildPaginatedResponse({
    items: rows.map(serializeLeaveBalance),
    total,
    page,
    pageSize,
  });
}

export async function updateLeaveQuotaBalance(params: {
  actor: AuthUser;
  workspaceId: string;
  userId: string;
  year: number;
  clTotal: number;
  slTotal: number;
  elTotal: number;
  compOffTotal: number;
}): Promise<LeaveBalanceDTO> {
  const target = await prisma.user.findFirst({
    where: { id: params.userId, workspaceId: params.workspaceId, deletedAt: null },
    select: { id: true, name: true },
  });
  if (!target) {
    throw new AuthError('Employee not found in this workspace.', 404);
  }

  const updated = await prisma.leaveBalance.upsert({
    where: {
      workspaceId_userId_year: {
        workspaceId: params.workspaceId,
        userId: target.id,
        year: params.year,
      },
    },
    update: {
      clTotal: params.clTotal,
      slTotal: params.slTotal,
      elTotal: params.elTotal,
      compOffTotal: params.compOffTotal,
    },
    create: {
      workspaceId: params.workspaceId,
      userId: target.id,
      year: params.year,
      clTotal: params.clTotal,
      slTotal: params.slTotal,
      elTotal: params.elTotal,
      compOffTotal: params.compOffTotal,
    },
    include: {
      user: {
        select: {
          name: true,
          employeeCode: true,
          department: { select: { name: true } },
        },
      },
    },
  });

  await recordAuditLog({
    actor: params.actor,
    action: 'LEAVE_QUOTA_UPDATED',
    targetType: 'LEAVE_BALANCE',
    targetId: updated.id,
    targetLabel: `${target.name} (${params.year})`,
    metadata: {
      clTotal: params.clTotal,
      slTotal: params.slTotal,
      elTotal: params.elTotal,
      compOffTotal: params.compOffTotal,
    },
  });

  return serializeLeaveBalance(updated);
}

export async function applyForLeave(params: {
  actor: AuthUser;
  workspaceId: string;
  leaveType: LeaveType;
  fromDateKey: string;
  toDateKey: string;
  isHalfDay?: boolean;
  reason: string;
}): Promise<LeaveRequestDTO> {
  if (params.fromDateKey > params.toDateKey) {
    throw new AuthError('End date must be on or after start date.', 400);
  }

  const policy = await getOrInitHrmsPolicy(params.workspaceId);
  const holidaysInRange = await fetchExcludedHolidayDateKeys(
    prisma,
    params.workspaceId,
    params.fromDateKey,
    params.toDateKey
  );

  const breakdown = calculateLeaveBreakdown({
    fromDateKey: params.fromDateKey,
    toDateKey: params.toDateKey,
    isHalfDay: params.isHalfDay,
    workingDaysCsv: policy.workingDaysCsv,
    excludedHolidayDateKeys: holidaysInRange,
    timeZone: policy.timezone,
  });

  if (breakdown.totalDays <= 0) {
    throw new AuthError(
      'Selected range contains no eligible working days (weekends and workspace holidays are excluded).',
      400
    );
  }

  const created = await prisma.$transaction(async (tx) => {
    const overlap = await tx.leaveRequest.findFirst({
      where: {
        workspaceId: params.workspaceId,
        userId: params.actor.id,
        status: { in: ['PENDING', 'APPROVED'] },
        fromDateKey: { lte: params.toDateKey },
        toDateKey: { gte: params.fromDateKey },
      },
      select: { id: true, fromDateKey: true, toDateKey: true },
    });

    if (overlap) {
      throw new AuthError(
        `Overlapping leave request exists (${overlap.fromDateKey} to ${overlap.toDateKey}).`,
        409
      );
    }

    if (params.leaveType !== 'LOP') {
      const pendingRequests = await tx.leaveRequest.findMany({
        where: {
          workspaceId: params.workspaceId,
          userId: params.actor.id,
          leaveType: params.leaveType,
          status: 'PENDING',
        },
        select: { fromDateKey: true, toDateKey: true, isHalfDay: true },
      });

      const pendingDaysByYear = new Map<number, number>();
      if (pendingRequests.length > 0) {
        const minPendingFrom = pendingRequests.reduce(
          (min, r) => (r.fromDateKey < min ? r.fromDateKey : min),
          pendingRequests[0].fromDateKey
        );
        const maxPendingTo = pendingRequests.reduce(
          (max, r) => (r.toDateKey > max ? r.toDateKey : max),
          pendingRequests[0].toDateKey
        );
        const pendingHolidays = await fetchExcludedHolidayDateKeys(
          tx,
          params.workspaceId,
          minPendingFrom,
          maxPendingTo
        );

        for (const req of pendingRequests) {
          const bd = calculateLeaveBreakdown({
            fromDateKey: req.fromDateKey,
            toDateKey: req.toDateKey,
            isHalfDay: req.isHalfDay,
            workingDaysCsv: policy.workingDaysCsv,
            excludedHolidayDateKeys: pendingHolidays,
            timeZone: policy.timezone,
          });
          for (const [yr, bucket] of bd.daysByYear.entries()) {
            pendingDaysByYear.set(yr, (pendingDaysByYear.get(yr) ?? 0) + bucket.days);
          }
        }
      }

      const { totalField, usedField } = getBalanceFields(params.leaveType);
      for (const [year, bucket] of breakdown.daysByYear.entries()) {
        const balRow = await tx.leaveBalance.upsert({
          where: {
            workspaceId_userId_year: {
              workspaceId: params.workspaceId,
              userId: params.actor.id,
              year,
            },
          },
          update: {},
          create: {
            workspaceId: params.workspaceId,
            userId: params.actor.id,
            year,
            clTotal: policy.defaultClQuota,
            slTotal: policy.defaultSlQuota,
            elTotal: policy.defaultElQuota,
            compOffTotal: policy.defaultCompOffQuota,
          },
        });

        assertLeaveQuotaSufficient({
          leaveType: params.leaveType,
          totalEntitlement: totalField ? balRow[totalField] : 365,
          usedDays: balRow[usedField],
          pendingDays: pendingDaysByYear.get(year) ?? 0,
          requestedDays: bucket.days,
          year,
        });
      }
    }

    return tx.leaveRequest.create({
      data: {
        workspaceId: params.workspaceId,
        userId: params.actor.id,
        leaveType: params.leaveType,
        fromDate: parseZonedDateTime(params.fromDateKey, '00:00', policy.timezone),
        toDate: parseZonedDateTime(params.toDateKey, '23:59', policy.timezone),
        fromDateKey: params.fromDateKey,
        toDateKey: params.toDateKey,
        totalDays: breakdown.totalDays,
        isHalfDay: Boolean(params.isHalfDay && params.fromDateKey === params.toDateKey),
        reason: params.reason.trim(),
        status: 'PENDING',
      },
      include: LEAVE_INCLUDE,
    });
  });

  await recordAuditLog({
    actor: params.actor,
    action: 'LEAVE_APPLIED',
    targetType: 'LEAVE_REQUEST',
    targetId: created.id,
    targetLabel: `${params.actor.name} (${params.leaveType}, ${breakdown.totalDays}d)`,
    metadata: {
      fromDateKey: params.fromDateKey,
      toDateKey: params.toDateKey,
      totalDays: breakdown.totalDays,
    },
  });

  await dispatchHrmsNotificationToReviewersAndManager({
    workspaceId: params.workspaceId,
    actorId: params.actor.id,
    managerId: created.user.managerId,
    eventType: 'HR_LEAVE_APPLIED',
    severity: 'INFO',
    title: `Leave request from ${params.actor.name}`,
    message: `${params.actor.name} requested ${breakdown.totalDays} day(s) of ${params.leaveType} (${params.fromDateKey} to ${params.toDateKey}).`,
    link: '/hr/leaves',
    targetId: created.id,
    targetType: 'leave_request',
  });

  return serializeLeaveRequest(created);
}

export async function listMyLeaveRequests(
  workspaceId: string,
  userId: string,
  options?: { page?: number; pageSize?: number }
): Promise<PaginatedResult<LeaveRequestDTO>> {
  const { page, pageSize, skip, take } = normalizePagination({
    page: options?.page,
    pageSize: options?.pageSize,
  });

  const where = { workspaceId, userId };
  const [total, rows] = await Promise.all([
    prisma.leaveRequest.count({ where }),
    prisma.leaveRequest.findMany({
      where,
      include: LEAVE_INCLUDE,
      orderBy: { createdAt: 'desc' },
      skip,
      take,
    }),
  ]);

  return buildPaginatedResponse({
    items: rows.map(serializeLeaveRequest),
    total,
    page,
    pageSize,
  });
}

export async function listWorkspaceLeaveRequests(params: {
  workspaceId: string;
  status?: LeaveStatus | 'ALL';
  departmentId?: string;
  leaveType?: LeaveType | 'ALL';
  managerOnlyUserId?: string;
  search?: string;
  page?: number;
  pageSize?: number;
}): Promise<PaginatedResult<LeaveRequestDTO>> {
  const { page, pageSize, skip, take } = normalizePagination({
    page: params.page,
    pageSize: params.pageSize,
  });

  const where = {
    workspaceId: params.workspaceId,
    ...(params.status && params.status !== 'ALL' ? { status: params.status } : {}),
    ...(params.leaveType && params.leaveType !== 'ALL'
      ? { leaveType: params.leaveType }
      : {}),
    user: {
      deletedAt: null,
      ...(params.departmentId ? { departmentId: params.departmentId } : {}),
      ...(params.managerOnlyUserId ? { managerId: params.managerOnlyUserId } : {}),
      ...(params.search?.trim()
        ? {
            OR: [
              { name: { contains: params.search.trim(), mode: 'insensitive' as const } },
              { employeeCode: { contains: params.search.trim(), mode: 'insensitive' as const } },
              { email: { contains: params.search.trim(), mode: 'insensitive' as const } },
            ],
          }
        : {}),
    },
  };

  const [total, rows] = await Promise.all([
    prisma.leaveRequest.count({ where }),
    prisma.leaveRequest.findMany({
      where,
      include: LEAVE_INCLUDE,
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
      skip,
      take,
    }),
  ]);

  return buildPaginatedResponse({
    items: rows.map(serializeLeaveRequest),
    total,
    page,
    pageSize,
  });
}

export async function reviewLeaveRequest(params: {
  actor: AuthUser;
  workspaceId: string;
  leaveId: string;
  decision: 'APPROVED' | 'REJECTED';
  reviewComment?: string;
  enforceDirectManagerOnly?: boolean;
}): Promise<LeaveRequestDTO> {
  const policy = await getOrInitHrmsPolicy(params.workspaceId);

  const { updated, preservedPunchedDates } = await prisma.$transaction(async (tx) => {
    const leave = await tx.leaveRequest.findFirst({
      where: { id: params.leaveId, workspaceId: params.workspaceId },
      include: LEAVE_INCLUDE,
    });

    if (!leave) {
      throw new AuthError('Leave request not found.', 404);
    }
    if (leave.status !== 'PENDING') {
      throw new AuthError('Only pending leave requests can be reviewed.', 409);
    }
    if (leave.userId === params.actor.id) {
      throw new AuthError('You cannot approve or reject your own leave request.', 403);
    }
    if (params.enforceDirectManagerOnly && leave.user.managerId !== params.actor.id) {
      throw new AuthError(
        'You can only review leave requests for your direct reportees.',
        403
      );
    }

    const claimed = await tx.leaveRequest.updateMany({
      where: { id: leave.id, status: 'PENDING' },
      data: {
        status: params.decision,
        reviewedById: params.actor.id,
        reviewComment: params.reviewComment?.trim() ?? '',
        reviewedAt: new Date(),
      },
    });
    if (claimed.count !== 1) {
      throw new AuthError('This leave request was already processed.', 409);
    }

    const skippedDates: string[] = [];

    if (params.decision === 'APPROVED') {
      const holidays = await fetchExcludedHolidayDateKeys(
        tx,
        params.workspaceId,
        leave.fromDateKey,
        leave.toDateKey
      );
      const breakdown = calculateLeaveBreakdown({
        fromDateKey: leave.fromDateKey,
        toDateKey: leave.toDateKey,
        isHalfDay: leave.isHalfDay,
        workingDaysCsv: policy.workingDaysCsv,
        excludedHolidayDateKeys: holidays,
        timeZone: policy.timezone,
      });

      const { totalField, usedField } = getBalanceFields(leave.leaveType);

      for (const [year, bucket] of breakdown.daysByYear.entries()) {
        const balRow = await tx.leaveBalance.upsert({
          where: {
            workspaceId_userId_year: {
              workspaceId: params.workspaceId,
              userId: leave.userId,
              year,
            },
          },
          update: {},
          create: {
            workspaceId: params.workspaceId,
            userId: leave.userId,
            year,
            clTotal: policy.defaultClQuota,
            slTotal: policy.defaultSlQuota,
            elTotal: policy.defaultElQuota,
            compOffTotal: policy.defaultCompOffQuota,
          },
        });

        assertLeaveQuotaSufficient({
          leaveType: leave.leaveType,
          totalEntitlement: totalField ? balRow[totalField] : 365,
          usedDays: balRow[usedField],
          pendingDays: 0,
          requestedDays: bucket.days,
          year,
        });

        await tx.leaveBalance.update({
          where: { id: balRow.id },
          data: {
            [usedField]: { increment: bucket.days },
          },
        });
      }

      const existingAttendanceRows = await tx.attendanceRecord.findMany({
        where: {
          workspaceId: params.workspaceId,
          userId: leave.userId,
          dateKey: { in: breakdown.dateKeys },
        },
        select: { dateKey: true, checkInTime: true, checkOutTime: true },
      });
      const existingMap = new Map(
        existingAttendanceRows.map((row) => [row.dateKey, row])
      );

      for (const dk of breakdown.dateKeys) {
        const existingRec = existingMap.get(dk) ?? null;
        if (shouldPreserveAttendanceRecordOnLeaveApproval(existingRec)) {
          skippedDates.push(dk);
          continue;
        }

        await tx.attendanceRecord.upsert({
          where: {
            workspaceId_userId_dateKey: {
              workspaceId: params.workspaceId,
              userId: leave.userId,
              dateKey: dk,
            },
          },
          update: {
            status: 'ON_LEAVE',
            checkInMethod: 'ADMIN_MARKED',
            notes: `Approved ${leave.leaveType} leave`,
          },
          create: {
            workspaceId: params.workspaceId,
            userId: leave.userId,
            dateKey: dk,
            status: 'ON_LEAVE',
            checkInMethod: 'ADMIN_MARKED',
            notes: `Approved ${leave.leaveType} leave`,
          },
        });
      }
    }

    const finalRow = await tx.leaveRequest.findUniqueOrThrow({
      where: { id: leave.id },
      include: LEAVE_INCLUDE,
    });
    return { updated: finalRow, preservedPunchedDates: skippedDates };
  });

  await recordAuditLog({
    actor: params.actor,
    action: `LEAVE_${params.decision}`,
    targetType: 'LEAVE_REQUEST',
    targetId: updated.id,
    targetLabel: `${updated.user.name} (${updated.leaveType})`,
    metadata: {
      totalDays: updated.totalDays,
      reviewComment: params.reviewComment ?? '',
      preservedPunchedDates,
    },
  });

  await dispatchHrmsNotificationToUsers({
    workspaceId: params.workspaceId,
    actorId: params.actor.id,
    recipientIds: [updated.userId],
    eventType: 'HR_LEAVE_DECIDED',
    severity: params.decision === 'APPROVED' ? 'SUCCESS' : 'WARNING',
    title: `Leave request ${params.decision.toLowerCase()}`,
    message: `Your ${updated.leaveType} request (${updated.fromDateKey} to ${updated.toDateKey}) was ${params.decision.toLowerCase()}.`,
    link: '/dashboard/my-leaves',
    targetId: updated.id,
    targetType: 'leave_request',
  });

  return serializeLeaveRequest(updated);
}

export async function cancelLeaveRequest(params: {
  actor: AuthUser;
  workspaceId: string;
  leaveId: string;
  allowHrOverride?: boolean;
}): Promise<LeaveRequestDTO> {
  const policy = await getOrInitHrmsPolicy(params.workspaceId);
  const todayKey = formatDateKeyInTimezone(new Date(), policy.timezone);

  const { updated, wasApproved } = await prisma.$transaction(async (tx) => {
    const leave = await tx.leaveRequest.findFirst({
      where: { id: params.leaveId, workspaceId: params.workspaceId },
      include: LEAVE_INCLUDE,
    });

    if (!leave) {
      throw new AuthError('Leave request not found.', 404);
    }
    if (!params.allowHrOverride && leave.userId !== params.actor.id) {
      throw new AuthError('You can only cancel your own leave requests.', 403);
    }

    assertLeaveCancellable({
      status: leave.status,
      fromDateKey: leave.fromDateKey,
      todayKey,
      allowHrOverride: params.allowHrOverride,
    });

    const prevStatus = leave.status;
    const claimed = await tx.leaveRequest.updateMany({
      where: {
        id: leave.id,
        status: prevStatus,
      },
      data: {
        status: 'CANCELLED',
        cancelledAt: new Date(),
      },
    });
    if (claimed.count !== 1) {
      throw new AuthError('This leave request was already cancelled or updated.', 409);
    }

    if (prevStatus === 'APPROVED') {
      const holidays = await fetchExcludedHolidayDateKeys(
        tx,
        params.workspaceId,
        leave.fromDateKey,
        leave.toDateKey
      );
      const breakdown = calculateLeaveBreakdown({
        fromDateKey: leave.fromDateKey,
        toDateKey: leave.toDateKey,
        isHalfDay: leave.isHalfDay,
        workingDaysCsv: policy.workingDaysCsv,
        excludedHolidayDateKeys: holidays,
        timeZone: policy.timezone,
      });

      const { usedField } = getBalanceFields(leave.leaveType);
      for (const [year, bucket] of breakdown.daysByYear.entries()) {
        const balanceRow = await tx.leaveBalance.findUnique({
          where: {
            workspaceId_userId_year: {
              workspaceId: params.workspaceId,
              userId: leave.userId,
              year,
            },
          },
        });
        if (balanceRow) {
          const currentVal = balanceRow[usedField];
          await tx.leaveBalance.update({
            where: { id: balanceRow.id },
            data: {
              [usedField]: Math.max(0, Number((currentVal - bucket.days).toFixed(2))),
            },
          });
        }
      }

      await tx.attendanceRecord.deleteMany({
        where: {
          workspaceId: params.workspaceId,
          userId: leave.userId,
          dateKey: { in: breakdown.dateKeys },
          status: 'ON_LEAVE',
          checkInMethod: 'ADMIN_MARKED',
          checkInTime: null,
          checkOutTime: null,
        },
      });
    }

    const finalRow = await tx.leaveRequest.findUniqueOrThrow({
      where: { id: leave.id },
      include: LEAVE_INCLUDE,
    });
    return { updated: finalRow, wasApproved: prevStatus === 'APPROVED' };
  });

  await recordAuditLog({
    actor: params.actor,
    action: 'LEAVE_CANCELLED',
    targetType: 'LEAVE_REQUEST',
    targetId: updated.id,
    targetLabel: `${updated.user.name} (${updated.leaveType})`,
    metadata: { wasApproved, totalDays: updated.totalDays },
  });

  await dispatchHrmsNotificationToUsers({
    workspaceId: params.workspaceId,
    actorId: params.actor.id,
    recipientIds: [updated.userId],
    eventType: 'HR_LEAVE_CANCELLED',
    severity: 'INFO',
    title: 'Leave request cancelled',
    message: `Leave request (${updated.fromDateKey} to ${updated.toDateKey}) has been cancelled.`,
    link: '/dashboard/my-leaves',
    targetId: updated.id,
    targetType: 'leave_request',
  });

  return serializeLeaveRequest(updated);
}
