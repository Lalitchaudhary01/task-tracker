import { canAccessProject, canAccessTask, type AuthUser } from '@/lib/rbac';
import { todayYmdLocal } from '@/lib/domain-helpers';
import { measurePerf } from '@/lib/perf';
import { findAnalyticsWorkspaceSnapshot } from '../repositories/analytics.repository';

export interface AnalyticsActionPayload {
  summary: {
    totalProjects: number;
    totalTasks: number;
    completedTasks: number;
    inProgressTasks: number;
    blockedTasks: number;
    overdueTasks: number;
    completionRate: number;
  };
  statusBreakdown: Array<{ status: string; count: number }>;
  priorityBreakdown: Array<{ priority: string; count: number }>;
  projectHealth: Array<{
    id: string;
    code: string;
    name: string;
    department: string;
    status: string;
    deadline: string;
    totalTasks: number;
    completedTasks: number;
    overdueTasks: number;
    completionRate: number;
  }>;
  teamPerformance: Array<{
    userId: string;
    name: string;
    roleName: string;
    department: string;
    total: number;
    completed: number;
    overdue: number;
    completionRate: number;
  }>;
}

const TRACKED_STATUSES = ['Todo', 'In Progress', 'In Review', 'Completed', 'Blocked'] as const;
const TRACKED_PRIORITIES = ['Urgent', 'High', 'Medium', 'Low'] as const;

export async function getAnalyticsSummaryService(
  user: AuthUser
): Promise<AnalyticsActionPayload> {
  return measurePerf(
    'analytics:summary',
    async () => {
      const [allProjects, allTasks, allUsers] = await findAnalyticsWorkspaceSnapshot(user);

      const visibleProjects = allProjects.filter((p) =>
        canAccessProject(user, {
          id: p.id,
          ownerId: p.ownerId,
          departmentId: p.departmentId,
          memberIds: p.members.map((m) => m.userId),
        })
      );
      const projectMap = new Map(visibleProjects.map((p) => [p.id, p]));

      const visibleTasks = allTasks.filter((t) => {
        const proj = projectMap.get(t.projectId);
        return canAccessTask(
          user,
          {
            id: t.id,
            projectId: t.projectId,
            assigneeId: t.assigneeId,
            assignedById: t.assignedById,
          },
          proj
            ? {
                id: proj.id,
                ownerId: proj.ownerId,
                departmentId: proj.departmentId,
                memberIds: proj.members.map((m) => m.userId),
              }
            : undefined
        );
      });

  const today = todayYmdLocal();
  const statusCounts = new Map<string, number>();
  const priorityCounts = new Map<string, number>();
  const projectAgg = new Map<string, { total: number; completed: number; overdue: number }>();
  const userAgg = new Map<string, { total: number; completed: number; overdue: number }>();

  let completedTasks = 0;
  let inProgressTasks = 0;
  let blockedTasks = 0;
  let overdueTasks = 0;

  for (const t of visibleTasks) {
    statusCounts.set(t.status, (statusCounts.get(t.status) ?? 0) + 1);
    priorityCounts.set(t.priority, (priorityCounts.get(t.priority) ?? 0) + 1);

    const isDone = t.status === 'Completed';
    const isOverdue = !isDone && Boolean(t.dueDate && t.dueDate < today);
    if (isDone) completedTasks += 1;
    if (t.status === 'In Progress') inProgressTasks += 1;
    if (t.status === 'Blocked') blockedTasks += 1;
    if (isOverdue) overdueTasks += 1;

    const pEntry = projectAgg.get(t.projectId) ?? { total: 0, completed: 0, overdue: 0 };
    pEntry.total += 1;
    if (isDone) pEntry.completed += 1;
    if (isOverdue) pEntry.overdue += 1;
    projectAgg.set(t.projectId, pEntry);

    if (t.assigneeId) {
      const uEntry = userAgg.get(t.assigneeId) ?? { total: 0, completed: 0, overdue: 0 };
      uEntry.total += 1;
      if (isDone) uEntry.completed += 1;
      if (isOverdue) uEntry.overdue += 1;
      userAgg.set(t.assigneeId, uEntry);
    }
  }

  const projectHealth = visibleProjects.map((p) => {
    const s = projectAgg.get(p.id) ?? { total: 0, completed: 0, overdue: 0 };
    return {
      id: p.id,
      code: p.code,
      name: p.name,
      department: p.department.name,
      status: p.status,
      deadline: p.deadline,
      totalTasks: s.total,
      completedTasks: s.completed,
      overdueTasks: s.overdue,
      completionRate: s.total > 0 ? Math.round((s.completed / s.total) * 100) : 0,
    };
  });

  const teamPerformance = allUsers
    .map((u) => {
      const s = userAgg.get(u.id) ?? { total: 0, completed: 0, overdue: 0 };
      return {
        userId: u.id,
        name: u.name,
        roleName: u.role.name,
        department: u.department.name,
        total: s.total,
        completed: s.completed,
        overdue: s.overdue,
        completionRate: s.total > 0 ? Math.round((s.completed / s.total) * 100) : 0,
      };
    })
    .filter((row) => row.total > 0);

  return {
    summary: {
      totalProjects: visibleProjects.length,
      totalTasks: visibleTasks.length,
      completedTasks,
      inProgressTasks,
      blockedTasks,
      overdueTasks,
      completionRate:
        visibleTasks.length > 0
          ? Math.round((completedTasks / visibleTasks.length) * 100)
          : 0,
    },
    statusBreakdown: TRACKED_STATUSES.map((s) => ({
      status: s,
      count: statusCounts.get(s) ?? 0,
    })),
    priorityBreakdown: TRACKED_PRIORITIES.map((p) => ({
      priority: p,
      count: priorityCounts.get(p) ?? 0,
    })),
    projectHealth,
    teamPerformance,
  };
    },
    'action'
  );
}
