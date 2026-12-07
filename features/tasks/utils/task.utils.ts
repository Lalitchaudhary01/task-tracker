import { isSelfAssignedTask } from '@/lib/rbac';
import type {
  DailyPlanHistoryRow,
  MyDaySummaryDTO,
  PlannerTaskRow,
  ProjectForTaskAccess,
  TaskAccessRow,
} from '../types/task.types';

export function buildTaskScopeTarget(row: TaskAccessRow) {
  return {
    id: row.id,
    projectId: row.projectId,
    assigneeId: row.assigneeId,
    assignedById: row.assignedById,
    taskSource: row.taskSource,
  };
}

export function buildTaskProjectScopeTarget(project: ProjectForTaskAccess) {
  return {
    id: project.id,
    ownerId: project.ownerId,
    departmentId: project.departmentId,
    memberIds: project.members.map((m) => m.userId),
  };
}

export function generateNextTaskCode(
  projectCode: string,
  existingCodes: Set<string>,
  seedCount = existingCodes.size
): string {
  let nextSeq = 101 + seedCount;
  let code = `${projectCode}-${nextSeq}`;
  while (existingCodes.has(code)) {
    nextSeq += 1;
    code = `${projectCode}-${nextSeq}`;
  }
  existingCodes.add(code);
  return code;
}

export function getEffectivePlanDate(task: {
  plannedDate: string | null;
  startDate: string;
  createdAt: string;
}): string {
  return task.plannedDate || task.startDate || task.createdAt.slice(0, 10);
}

export function getPastDates(anchorYmd: string, days: number): string[] {
  const base = new Date(`${anchorYmd}T00:00:00Z`);
  const list: string[] = [];
  for (let i = days - 1; i >= 0; i -= 1) {
    const d = new Date(base);
    d.setUTCDate(base.getUTCDate() - i);
    list.push(d.toISOString().slice(0, 10));
  }
  return list;
}

export function computeMyDaySummaryDTO(
  employeeId: string,
  employeeName: string,
  todayYmd: string,
  tasks: PlannerTaskRow[]
): MyDaySummaryDTO {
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
      employeeId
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
    employeeId,
    employeeName,
    date: todayYmd,
    todayStats: {
      totalPlanned: todayPlanned,
      completedCount: todayCompleted,
      pendingCount: todayPending,
      overdueCount: todayOverdue,
      completionRate:
        todayPlanned > 0 ? Math.round((todayCompleted / todayPlanned) * 100) : 0,
      selfCreatedCount: todaySelf,
      adminAssignedCount: todayAdmin,
    },
    historyByDate,
    weeklySummary,
  };
}
