import { recordAuditLog } from '@/lib/audit';
import { measurePerf } from '@/lib/perf';
import { runAfterResponseSafely } from '@/lib/server-after';
import { canAccessProject, canAccessTask, type AuthUser } from '@/lib/rbac';
import { buildSafeCsv } from '@/lib/utils';
import { findAuthorizedTasksReportData } from '../repositories/reports.repository';

export async function generateAuthorizedTasksReportCsvService(
  user: AuthUser
): Promise<{ filename: string; csvContent: string; rowCount: number }> {
  return measurePerf(
    'reports:exportCsv',
    async () => {
      const [projects, tasks] = await findAuthorizedTasksReportData(user);

      const visibleProjects = projects.filter((p) =>
        canAccessProject(user, {
          id: p.id,
          ownerId: p.ownerId,
          departmentId: p.departmentId,
          memberIds: p.members.map((m) => m.userId),
        })
      );
      const projectMap = new Map(visibleProjects.map((p) => [p.id, p]));

      const visibleTasks = tasks.filter((t) => {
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

      const csvContent = buildSafeCsv(
        [
          'Code',
          'Title',
          'Project',
          'Assigned By',
          'Assigned To',
          'Priority',
          'Status',
          'Due Date',
        ],
        visibleTasks.map((t) => [
          t.code,
          t.title,
          projectMap.get(t.projectId)?.name ?? 'General',
          t.assignedBy?.name ?? 'System',
          t.assignee?.name ?? 'Unassigned',
          t.priority,
          t.status,
          t.dueDate,
        ])
      );

      await runAfterResponseSafely('reports:exportCsv:audit', () =>
        recordAuditLog({
          actor: user,
          action: 'REPORT_EXPORTED',
          targetType: 'TASK',
          targetId: user.workspaceId,
          targetLabel: `Authorized Tasks CSV Report (${visibleTasks.length} rows)`,
          metadata: { rowCount: visibleTasks.length },
        })
      );

      return {
        filename: 'arthovista-authorized-report.csv',
        csvContent,
        rowCount: visibleTasks.length,
      };
    },
    'action'
  );
}
