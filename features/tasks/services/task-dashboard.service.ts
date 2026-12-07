import { recordAuditLog } from '@/lib/audit';
import { nowIsoLocal, todayYmdLocal } from '@/lib/domain-helpers';
import { measurePerf } from '@/lib/perf';
import { runAfterResponseSafely } from '@/lib/server-after';
import { invalidateAuthCache, isSelfAssignedTask, type AuthUser } from '@/lib/rbac';
import { serializeTask } from '@/lib/serializers';
import type { ActionResult, Task } from '@/types';
import {
  aggregateTaskDashboardSummary,
  executeCarryForwardBatchInTx,
  findCarryForwardConflictsAndCodes,
  findCarryForwardSources,
  findPlannerSummaryData,
} from '../repositories/task.repository';
import type {
  MyDaySummaryDTO,
  TaskDashboardSummary,
} from '../types/task.types';
import {
  computeMyDaySummaryDTO,
  generateNextTaskCode,
  getEffectivePlanDate,
} from '../utils/task.utils';

export async function carryForwardTasksService(
  user: AuthUser,
  input: { taskIds: string[]; targetDate: string }
): Promise<ActionResult<{ carriedTasks: Task[]; skippedCount: number }>> {
  return measurePerf(
    'tasks:carryForward',
    async () => {
      const { taskIds, targetDate } = input;
      const sources = await findCarryForwardSources(
        taskIds,
        user.id,
        user.workspaceId
      );
      if (sources.length === 0) {
        return { ok: false, error: 'No matching unfinished tasks found.' };
      }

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

      const projectIds = Array.from(new Set(eligible.map((t) => t.projectId)));
      const { existingCarried, existingCodesRows } =
        await findCarryForwardConflictsAndCodes(
          user.id,
          targetDate,
          eligible.map((t) => t.id),
          projectIds
        );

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

      const codesByProject = new Map<string, Set<string>>();
      for (const row of existingCodesRows) {
        const set = codesByProject.get(row.projectId) ?? new Set<string>();
        set.add(row.code);
        codesByProject.set(row.projectId, set);
      }

      const timestamp = nowIsoLocal();
      const batchPayload = toCarry.map((src) => {
        const usedCodes =
          codesByProject.get(src.projectId) ?? new Set<string>();
        const nextCode = generateNextTaskCode(src.project.code, usedCodes);
        codesByProject.set(src.project.code, usedCodes);

        return {
          sourceId: src.id,
          code: nextCode,
          title: src.title,
          description: src.description,
          projectId: src.projectId,
          priority: src.priority,
          estimatedMinutes: src.estimatedMinutes,
          plannerNotes: src.plannerNotes,
          createdAt: src.createdAt,
          prevDate: getEffectivePlanDate(src),
        };
      });

      const createdRows = await executeCarryForwardBatchInTx(
        user.id,
        timestamp,
        targetDate,
        batchPayload
      );

      invalidateAuthCache(user.id);
      await runAfterResponseSafely('tasks:carryForward:postWrite', () =>
        recordAuditLog({
          actor: user,
          action: 'TASK_CARRIED_FORWARD',
          targetType: 'TASK',
          targetId: createdRows[0]?.id ?? user.id,
          targetLabel: `Carried ${createdRows.length} task(s) to ${targetDate}`,
          metadata: {
            workspaceId: user.workspaceId,
            targetDate,
            sourceIds: toCarry.map((t) => t.id),
            newIds: createdRows.map((t) => t.id),
          },
        })
      );

      return {
        ok: true,
        data: {
          carriedTasks: createdRows.map(serializeTask),
          skippedCount: sources.length - toCarry.length,
        },
      };
    },
    'action'
  );
}

export async function getMyDaySummaryService(
  actor: AuthUser,
  input: { date?: string; employeeId?: string } = {}
): Promise<ActionResult<MyDaySummaryDTO>> {
  return measurePerf(
    'tasks:myDaySummary',
    async () => {
      const todayYmd = input.date ?? todayYmdLocal();
      const requestedEmployeeId = input.employeeId ?? actor.id;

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

      const { targetUser, tasks } = await findPlannerSummaryData(
        requestedEmployeeId,
        actor.workspaceId
      );
      if (!targetUser) {
        return { ok: false, error: 'Employee not found.' };
      }

      return {
        ok: true,
        data: computeMyDaySummaryDTO(
          targetUser.id,
          targetUser.name,
          todayYmd,
          tasks
        ),
      };
    },
    'action'
  );
}

export async function getTaskDashboardSummaryService(
  user: AuthUser
): Promise<ActionResult<TaskDashboardSummary>> {
  return measurePerf(
    'tasks:dashboardSummary',
    async () => {
      const todayYmd = todayYmdLocal();
      const raw = await aggregateTaskDashboardSummary(user, todayYmd);

      const statusCounts = new Map<string, number>();
      let totalTasks = 0;
      for (const row of raw.statusGroups) {
        statusCounts.set(row.status, row._count._all);
        totalTasks += row._count._all;
      }

      const completedTasks = statusCounts.get('Completed') ?? 0;
      const completionRate =
        totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

      return {
        ok: true,
        data: {
          totalTasks,
          todoTasks: statusCounts.get('Todo') ?? 0,
          inProgressTasks: statusCounts.get('In Progress') ?? 0,
          inReviewTasks: statusCounts.get('In Review') ?? 0,
          blockedTasks: statusCounts.get('Blocked') ?? 0,
          completedTasks,
          overdueTasks: raw.overdueTasks,
          completionRate,
          byStatus: raw.statusGroups.map((r) => ({
            status: r.status,
            count: r._count._all,
          })),
          byPriority: raw.priorityGroups.map((r) => ({
            priority: r.priority,
            count: r._count._all,
          })),
          recentTasks: raw.recentTasks.map(serializeTask),
        },
      };
    },
    'action'
  );
}
