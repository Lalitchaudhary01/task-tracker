import { todayYmdLocal } from '@/lib/domain-helpers';
import { measurePerf } from '@/lib/perf';
import type { AuthUser } from '@/lib/rbac';
import { serializeProject } from '@/lib/serializers';
import type { ActionResult } from '@/types';
import { aggregateProjectDashboardData } from '../repositories/project.repository';
import type { ProjectDashboardSummary } from '../types/project.types';

export async function getProjectDashboardSummaryService(
  user: AuthUser
): Promise<ActionResult<ProjectDashboardSummary>> {
  return measurePerf(
    'projects:dashboardSummary',
    async () => {
      const todayYmd = todayYmdLocal();
      const raw = await aggregateProjectDashboardData(user, todayYmd);

      const statusCounts = new Map<string, number>();
      let totalProjects = 0;
      for (const row of raw.statusGroups) {
        statusCounts.set(row.status, row._count._all);
        totalProjects += row._count._all;
      }

      const deptNameById = new Map(
        raw.departments.map((d) => [d.id, d.name])
      );

      const completionRate =
        raw.taskTotals > 0
          ? Math.round((raw.completedTasks / raw.taskTotals) * 100)
          : 0;

      return {
        ok: true,
        data: {
          totalProjects,
          activeProjects: statusCounts.get('Active') ?? 0,
          planningProjects: statusCounts.get('Planning') ?? 0,
          onHoldProjects: statusCounts.get('On Hold') ?? 0,
          completedProjects: statusCounts.get('Completed') ?? 0,
          totalTasks: raw.taskTotals,
          completedTasks: raw.completedTasks,
          overdueTasks: raw.overdueTasks,
          completionRate,
          byStatus: raw.statusGroups.map((row) => ({
            status: row.status,
            count: row._count._all,
          })),
          byDepartment: raw.deptGroups.map((row) => ({
            departmentId: row.departmentId,
            departmentName:
              deptNameById.get(row.departmentId) ?? 'Unassigned',
            count: row._count._all,
          })),
          recentProjects: raw.recentProjects.map(serializeProject),
        },
      };
    },
    'action'
  );
}
