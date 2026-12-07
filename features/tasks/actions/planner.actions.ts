'use server';

import { prisma } from '@/lib/prisma';
import {
  getActionErrorMessage,
  invalidateAuthCache,
  isSelfAssignedTask,
  requireAuth,
} from '@/lib/rbac';
import { serializeTask } from '@/lib/serializers';
import { recordAuditLog } from '@/lib/audit';
import { nowIsoLocal, todayYmdLocal } from '@/lib/domain-helpers';
import { TASK_ATTACHMENT_METADATA_SELECT } from '../lib/attachments';
import {
  carryForwardTasksSchema,
  myDaySummaryQuerySchema,
} from '../schemas/tasks.schemas';
import type { ActionResult, Task } from '@/types';

const TASK_INCLUDE = {
  attachments: {
    select: TASK_ATTACHMENT_METADATA_SELECT,
  },
  comments: {
    include: {
      author: {
        select: { name: true, loginRole: true, role: { select: { name: true } } },
      },
      replies: {
        include: {
          author: {
            select: { name: true, loginRole: true, role: { select: { name: true } } },
          },
        },
        orderBy: { createdAt: 'asc' as const },
      },
    },
    orderBy: { createdAt: 'asc' as const },
  },
  history: { orderBy: { timestamp: 'asc' as const } },
};

export interface DailyPlanHistoryRow {
  date: string;
  plannedCount: number;
  completedCount: number;
  pendingCount: number;
  carryForwardCount: number;
  selfCreatedCount: number;
  adminAssignedCount: number;
  completionRate: number;
}

export interface MyDaySummaryDTO {
  employeeId: string;
  employeeName: string;
  date: string;
  todayStats: {
    totalPlanned: number;
    completedCount: number;
    pendingCount: number;
    overdueCount: number;
    completionRate: number;
    selfCreatedCount: number;
    adminAssignedCount: number;
  };
  historyByDate: DailyPlanHistoryRow[];
  weeklySummary: Array<{
    date: string;
    label: string;
    completedCount: number;
    plannedCount: number;
  }>;
}

function getEffectivePlanDate(task: {
  plannedDate: string | null;
  startDate: string;
  createdAt: string;
}): string {
  return task.plannedDate || task.startDate || task.createdAt.slice(0, 10);
}

function getPastDates(anchorYmd: string, days: number): string[] {
  const base = new Date(`${anchorYmd}T00:00:00Z`);
  const list: string[] = [];
  for (let i = days - 1; i >= 0; i -= 1) {
    const d = new Date(base);
    d.setUTCDate(base.getUTCDate() - i);
    list.push(d.toISOString().slice(0, 10));
  }
  return list;
}

/**
 * Carries unfinished self-assigned tasks forward to `targetDate` inside a transaction
 * while preserving the original task records and previous day's history untouched.
 */
export async function carryForwardTasksAction(input: {
  taskIds: string[];
  targetDate: string;
}): Promise<ActionResult<{ carriedTasks: Task[]; skippedCount: number }>> {
  try {
    const user = await requireAuth();
    if (user.roleName === 'VIEWER') {
      return { ok: false, error: 'Forbidden: viewers have read-only access.' };
    }

    const parsed = carryForwardTasksSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid carry-forward request.',
      };
    }

    const { taskIds, targetDate } = parsed.data;
    const sources = await prisma.task.findMany({
      where: {
        id: { in: taskIds },
        assigneeId: user.id,
      },
      include: {
        project: { select: { id: true, code: true } },
      },
    });

    if (sources.length === 0) {
      return { ok: false, error: 'No matching unfinished tasks found.' };
    }

    // Only own unfinished self-assigned tasks can be carried forward by employees
    const eligible = sources.filter(
      (t) =>
        isSelfAssignedTask(
          {
            assigneeId: t.assigneeId,
            assignedById: t.assignedById,
            taskSource: t.taskSource,
          },
          user.id
        ) && t.status !== 'Completed'
    );

    if (eligible.length === 0) {
      return {
        ok: false,
        error:
          'Only your own pending self-assigned tasks can be carried forward.',
      };
    }

    // Avoid creating duplicate carry-forward records for the same source on targetDate
    const existingCarried = await prisma.task.findMany({
      where: {
        assigneeId: user.id,
        plannedDate: targetDate,
        carriedForwardFromId: { in: eligible.map((t) => t.id) },
      },
      select: { carriedForwardFromId: true },
    });
    const alreadyCarriedSet = new Set(
      existingCarried.map((t) => t.carriedForwardFromId).filter(Boolean)
    );

    const toCarry = eligible.filter(
      (t) =>
        !alreadyCarriedSet.has(t.id) &&
        getEffectivePlanDate(t) !== targetDate
    );

    if (toCarry.length === 0) {
      return {
        ok: true,
        data: { carriedTasks: [], skippedCount: eligible.length },
      };
    }

    const timestamp = nowIsoLocal();
    const projectIds = Array.from(new Set(toCarry.map((t) => t.projectId)));
    const existingCodesRows = await prisma.task.findMany({
      where: { projectId: { in: projectIds } },
      select: { projectId: true, code: true },
    });

    const codesByProject = new Map<string, Set<string>>();
    for (const row of existingCodesRows) {
      const set = codesByProject.get(row.projectId) ?? new Set<string>();
      set.add(row.code);
      codesByProject.set(row.projectId, set);
    }

    const createdRows = await prisma.$transaction(async (tx) => {
      const results = [];
      for (const src of toCarry) {
        const usedCodes = codesByProject.get(src.projectId) ?? new Set<string>();
        let seq = 101 + usedCodes.size;
        let nextCode = `${src.project.code}-${seq}`;
        while (usedCodes.has(nextCode)) {
          seq += 1;
          nextCode = `${src.project.code}-${seq}`;
        }
        usedCodes.add(nextCode);
        codesByProject.set(src.projectId, usedCodes);

        const prevDate = getEffectivePlanDate(src);
        const created = await tx.task.create({
          data: {
            code: nextCode,
            title: src.title,
            description: src.description,
            projectId: src.projectId,
            assignedById: user.id,
            assigneeId: user.id,
            priority: src.priority,
            status: 'Todo',
            startDate: targetDate,
            dueDate: targetDate,
            plannedDate: targetDate,
            taskSource: 'SELF_ASSIGNED',
            carriedForwardFromId: src.id,
            estimatedMinutes: src.estimatedMinutes,
            plannerNotes: src.plannerNotes,
            createdAt: src.createdAt, // Preserve original creation date
            history: {
              create: {
                actorId: user.id,
                action: `Carried forward from ${prevDate} to ${targetDate}`,
                timestamp,
              },
            },
          },
          include: TASK_INCLUDE,
        });

        await tx.taskHistory.create({
          data: {
            taskId: src.id,
            actorId: user.id,
            action: `Carried forward (${created.code}) to ${targetDate}`,
            timestamp,
          },
        });

        results.push(created);
      }
      return results;
    });

    await recordAuditLog({
      actor: user,
      action: 'TASK_CARRIED_FORWARD',
      targetType: 'TASK',
      targetId: createdRows[0]?.id ?? user.id,
      targetLabel: `Carried ${createdRows.length} task(s) to ${targetDate}`,
      metadata: {
        targetDate,
        sourceIds: toCarry.map((t) => t.id),
        newIds: createdRows.map((t) => t.id),
      },
    });

    invalidateAuthCache(user.id);
    return {
      ok: true,
      data: {
        carriedTasks: createdRows.map(serializeTask),
        skippedCount: sources.length - toCarry.length,
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to carry forward tasks.'),
    };
  }
}

/**
 * Loads DB-backed daily planner statistics, date history, and 7-day productivity.
 * Employees can view only their own records; Admins and direct Managers/Team Leads
 * may inspect authorized employee summaries.
 */
export async function getMyDaySummaryAction(input?: {
  date?: string;
  employeeId?: string;
}): Promise<ActionResult<MyDaySummaryDTO>> {
  try {
    const actor = await requireAuth();
    const parsed = myDaySummaryQuerySchema.safeParse(input ?? {});
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid planner query.',
      };
    }

    const todayYmd = parsed.data.date ?? todayYmdLocal();
    const requestedEmployeeId = parsed.data.employeeId ?? actor.id;

    if (requestedEmployeeId !== actor.id) {
      const canInspectReport =
        actor.isAdmin ||
        actor.roleName === 'ADMIN' ||
        actor.directLeadReportIds.has(requestedEmployeeId) ||
        actor.directManagerReportIds.has(requestedEmployeeId);

      if (!canInspectReport) {
        return {
          ok: false,
          error:
            'Forbidden: you cannot access another employee’s private daily plan.',
        };
      }
    }

    const [targetUser, tasks] = await Promise.all([
      prisma.user.findUnique({
        where: { id: requestedEmployeeId },
        select: { id: true, name: true },
      }),
      prisma.task.findMany({
        where: { assigneeId: requestedEmployeeId },
        select: {
          id: true,
          status: true,
          taskSource: true,
          assignedById: true,
          assigneeId: true,
          startDate: true,
          dueDate: true,
          plannedDate: true,
          carriedForwardFromId: true,
          completedAt: true,
          createdAt: true,
        },
        orderBy: [{ createdAt: 'desc' }],
      }),
    ]);

    if (!targetUser) {
      return { ok: false, error: 'Employee not found.' };
    }

    const byDate = new Map<string, DailyPlanHistoryRow>();
    const ensureDay = (date: string): DailyPlanHistoryRow => {
      const existing = byDate.get(date);
      if (existing) return existing;
      const fresh: DailyPlanHistoryRow = {
        date,
        plannedCount: 0,
        completedCount: 0,
        pendingCount: 0,
        carryForwardCount: 0,
        selfCreatedCount: 0,
        adminAssignedCount: 0,
        completionRate: 0,
      };
      byDate.set(date, fresh);
      return fresh;
    };

    let todayPlanned = 0;
    let todayCompleted = 0;
    let todayPending = 0;
    let todayOverdue = 0;
    let todaySelf = 0;
    let todayAdmin = 0;

    for (const t of tasks) {
      const planDate = getEffectivePlanDate(t);
      const bucket = ensureDay(planDate);
      const isDone = t.status === 'Completed';
      const isSelf = isSelfAssignedTask(
        {
          assigneeId: t.assigneeId,
          assignedById: t.assignedById,
          taskSource: t.taskSource,
        },
        requestedEmployeeId
      );

      bucket.plannedCount += 1;
      if (isDone) bucket.completedCount += 1;
      else bucket.pendingCount += 1;
      if (t.carriedForwardFromId) bucket.carryForwardCount += 1;
      if (isSelf) bucket.selfCreatedCount += 1;
      else bucket.adminAssignedCount += 1;

      const inTodayView =
        planDate === todayYmd ||
        t.dueDate === todayYmd ||
        (!isDone && t.dueDate < todayYmd);

      if (inTodayView) {
        todayPlanned += 1;
        if (isDone) todayCompleted += 1;
        else {
          todayPending += 1;
          if (t.dueDate < todayYmd) todayOverdue += 1;
        }
        if (isSelf) todaySelf += 1;
        else todayAdmin += 1;
      }
    }

    for (const row of byDate.values()) {
      row.completionRate =
        row.plannedCount > 0
          ? Math.round((row.completedCount / row.plannedCount) * 100)
          : 0;
    }

    const historyByDate = Array.from(byDate.values()).sort((a, b) =>
      b.date.localeCompare(a.date)
    );

    const last7Dates = getPastDates(todayYmd, 7);
    const weeklySummary = last7Dates.map((d) => {
      const row = byDate.get(d);
      const dt = new Date(`${d}T00:00:00Z`);
      const label = dt.toLocaleDateString('en-US', {
        weekday: 'short',
        timeZone: 'UTC',
      });
      return {
        date: d,
        label,
        completedCount: row?.completedCount ?? 0,
        plannedCount: row?.plannedCount ?? 0,
      };
    });

    return {
      ok: true,
      data: {
        employeeId: targetUser.id,
        employeeName: targetUser.name,
        date: todayYmd,
        todayStats: {
          totalPlanned: todayPlanned,
          completedCount: todayCompleted,
          pendingCount: todayPending,
          overdueCount: todayOverdue,
          completionRate:
            todayPlanned > 0
              ? Math.round((todayCompleted / todayPlanned) * 100)
              : 0,
          selfCreatedCount: todaySelf,
          adminAssignedCount: todayAdmin,
        },
        historyByDate,
        weeklySummary,
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to load daily planner summary.'),
    };
  }
}
