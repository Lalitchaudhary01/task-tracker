import { AuthError, type AuthUser } from '@/lib/rbac';
import { buildSafeCsv } from '@/lib/utils';
import { paiseToDecimalString } from '@/features/finance/services/payment-calculation.service';
import type {
  AnalyticsDateRange,
  AnalyticsPortalContextDTO,
  OperationsAnalyticsDTO,
  OperationsTrendGranularity,
  Phase5ExportDataset,
  ServiceAnalyticsDTO,
} from '../types';
import { queryOperationsAnalytics } from './operations-analytics.service';
import { queryServiceDeliveryAnalytics } from './service-delivery.service';

const SERVICE_EXPORT_DATASETS = new Set<Phase5ExportDataset>([
  'PROJECT_DELIVERY',
  'MILESTONE_REPORT',
  'CLIENT_SERVICE',
]);

const OPERATIONS_EXPORT_DATASETS = new Set<Phase5ExportDataset>([
  'TASK_PERFORMANCE',
  'DEPARTMENT_OPERATIONS',
]);

export function buildPhase5CsvFromComputed(params: {
  dataset: Phase5ExportDataset;
  service: ServiceAnalyticsDTO | null;
  operations: OperationsAnalyticsDTO | null;
}): {
  fileName: string;
  csvContent: string;
  rowCount: number;
} {
  const { dataset, service, operations } = params;
  const stamp = new Date().toISOString().slice(0, 10);

  switch (dataset) {
    case 'PROJECT_DELIVERY': {
      if (!service) throw new Error('Service project delivery data unavailable.');
      const headers = [
        'Project Code',
        'Project Name',
        'Department',
        'Linked Client',
        'Status',
        'Start Date',
        'Deadline',
        'Delayed',
        'Delay Days',
        'Delay Reason',
        'Total Milestones',
        'Completed Milestones',
        'Milestone Progress (%)',
        'Total Tasks',
        'Completed Tasks',
        'Overdue Tasks',
        'Task Completion (%)',
        'Latest Activity',
      ];
      const rows = service.projects.map((p) => [
        p.projectCode,
        p.projectName,
        p.departmentName,
        p.clientName ?? '',
        p.status,
        p.startDate,
        p.deadline,
        p.isDelayed ? 'YES' : 'NO',
        p.delayDays ?? 0,
        p.delayReason ?? '',
        p.totalMilestones,
        p.completedMilestones,
        p.milestoneProgressPercent !== null
          ? `${p.milestoneProgressPercent.toFixed(1)}%`
          : 'Unavailable',
        p.totalTasks,
        p.completedTasks,
        p.overdueTasks,
        p.taskCompletionPercent !== null
          ? `${p.taskCompletionPercent.toFixed(1)}%`
          : 'Unavailable',
        p.latestActivityIso ?? '',
      ]);
      return {
        fileName: `arthovista-project-delivery-${stamp}.csv`,
        csvContent: buildSafeCsv(headers, rows),
        rowCount: rows.length,
      };
    }

    case 'MILESTONE_REPORT': {
      if (!service) throw new Error('Milestone report data unavailable.');
      const headers = [
        'Milestone Ref',
        'Milestone Title',
        'Project Code',
        'Project Name',
        'Client Name',
        'Planned Due Date',
        'Completion Date',
        'Status',
        'Release State',
        'Overdue',
        'Delay Days',
        'Linked Installment Count',
        ...(service.hasFinancePortalAccess ? ['Associated Installment Ref'] : []),
      ];
      const rows = service.milestones.map((m) => [
        m.milestoneReference,
        m.name,
        m.projectCode,
        m.projectName,
        m.clientName ?? '',
        m.plannedCompletionDate ?? '',
        m.completedDateIso ?? '',
        m.status,
        m.releaseState,
        m.isOverdue ? 'YES' : 'NO',
        m.delayDays ?? 0,
        m.associatedInstallmentCount,
        ...(service.hasFinancePortalAccess
          ? [m.associatedInstallmentRef ?? '']
          : []),
      ]);
      return {
        fileName: `arthovista-milestone-report-${stamp}.csv`,
        csvContent: buildSafeCsv(headers, rows),
        rowCount: rows.length,
      };
    }

    case 'CLIENT_SERVICE': {
      if (!service) throw new Error('Client service data unavailable.');
      const headers = [
        'Client Code',
        'Client Name',
        'Active Projects',
        'Completed Projects',
        'Total Milestones',
        'Completed Milestones',
        'Pending Milestones',
        'Overdue Milestones',
        ...(service.hasFinancePortalAccess ? ['Outstanding (INR)'] : []),
        'Latest Project Activity',
      ];
      const rows = service.clients.map((c) => [
        c.clientCode,
        c.clientName,
        c.activeProjects,
        c.completedProjects,
        c.totalMilestones,
        c.completedMilestones,
        c.pendingMilestones,
        c.overdueMilestones,
        ...(service.hasFinancePortalAccess
          ? [
              c.outstandingPaise !== null
                ? paiseToDecimalString(c.outstandingPaise)
                : '0.00',
            ]
          : []),
        c.latestProjectActivityIso ?? '',
      ]);
      return {
        fileName: `arthovista-client-service-${stamp}.csv`,
        csvContent: buildSafeCsv(headers, rows),
        rowCount: rows.length,
      };
    }

    case 'TASK_PERFORMANCE': {
      if (!operations) throw new Error('Task performance data unavailable.');
      const headers = [
        'Project Code',
        'Project Name',
        'Department',
        'Status',
        'Deadline',
        'Total Cohort Tasks',
        'Completed Tasks',
        'Pending Tasks',
        'Overdue Tasks',
        'Completion Rate (%)',
      ];
      const rows = operations.projectPerformance.map((p) => [
        p.projectCode,
        p.projectName,
        p.departmentName,
        p.projectStatus,
        p.deadline,
        p.totalTasks,
        p.completedTasks,
        p.pendingTasks,
        p.overdueTasks,
        p.completionRatePercent !== null
          ? `${p.completionRatePercent.toFixed(1)}%`
          : 'Unavailable',
      ]);
      return {
        fileName: `arthovista-task-performance-${stamp}.csv`,
        csvContent: buildSafeCsv(headers, rows),
        rowCount: rows.length,
      };
    }

    case 'DEPARTMENT_OPERATIONS': {
      if (!operations) throw new Error('Department operations data unavailable.');
      const headers = [
        'Department',
        'Active Employees',
        'Total Cohort Tasks',
        'Completed Tasks',
        'Pending Tasks',
        'Overdue Tasks',
        'Completion Rate (%)',
        'Avg Tasks / Active Employee',
      ];
      const rows = operations.departments.map((d) => [
        d.departmentName,
        d.activeEmployees,
        d.totalTasks,
        d.completedTasks,
        d.pendingTasks,
        d.overdueTasks,
        d.completionRatePercent !== null
          ? `${d.completionRatePercent.toFixed(1)}%`
          : 'Unavailable',
        d.avgTasksPerActiveEmployee !== null
          ? d.avgTasksPerActiveEmployee.toFixed(1)
          : 'Unavailable',
      ]);
      return {
        fileName: `arthovista-department-operations-${stamp}.csv`,
        csvContent: buildSafeCsv(headers, rows),
        rowCount: rows.length,
      };
    }

    case 'OVERDUE_WORK': {
      if (!service && !operations) {
        throw new Error('Overdue work dataset unavailable.');
      }
      const headers = [
        'Category',
        'Reference',
        'Item Name',
        'Parent / Department',
        'Planned / Due Date',
        'Status',
        'Overdue Metric',
      ];
      const rows: Array<Array<string | number>> = [];
      if (service) {
        for (const p of service.delayedProjects) {
          rows.push([
            'DELAYED_PROJECT',
            p.projectCode,
            p.projectName,
            p.departmentName,
            p.deadline,
            p.status,
            p.delayReason ?? `${p.delayDays ?? 0}d delay`,
          ]);
        }
        for (const m of service.milestones) {
          if (!m.isOverdue) continue;
          rows.push([
            'OVERDUE_MILESTONE',
            m.milestoneReference,
            m.name,
            `${m.projectName}${m.clientName ? ` · ${m.clientName}` : ''}`,
            m.plannedCompletionDate ?? '',
            m.status,
            `${m.delayDays ?? 0}d overdue`,
          ]);
        }
      }
      if (operations) {
        for (const p of operations.projectPerformance) {
          if (p.overdueTasks <= 0) continue;
          rows.push([
            'PROJECT_OVERDUE_TASKS',
            p.projectCode,
            p.projectName,
            p.departmentName,
            p.deadline,
            p.projectStatus,
            `${p.overdueTasks} overdue tasks`,
          ]);
        }
      }
      return {
        fileName: `arthovista-overdue-work-${stamp}.csv`,
        csvContent: buildSafeCsv(headers, rows),
        rowCount: rows.length,
      };
    }
  }
}

export async function generatePhase5CsvExport(params: {
  user: AuthUser;
  context: AnalyticsPortalContextDTO;
  dataset: Phase5ExportDataset;
  dateRange: AnalyticsDateRange;
  granularity: OperationsTrendGranularity;
  departmentId?: string;
  projectId?: string;
  clientId?: string;
}): Promise<{
  fileName: string;
  csvContent: string;
  rowCount: number;
}> {
  const {
    user,
    context,
    dataset,
    dateRange,
    granularity,
    departmentId,
    projectId,
    clientId,
  } = params;

  if (!context.confidentialBoundaries.canExportReports) {
    throw new AuthError(
      'Forbidden: Missing analytics.reports.export permission.',
      403
    );
  }

  const permSet = new Set(context.grantedPermissions);
  const canService =
    context.isMainAdmin || permSet.has('analytics.service.view');
  const canOperations =
    context.isMainAdmin || permSet.has('analytics.operations.view');

  if (SERVICE_EXPORT_DATASETS.has(dataset) && !canService) {
    throw new AuthError(
      'Forbidden: Exporting service datasets requires analytics.service.view.',
      403
    );
  }

  if (OPERATIONS_EXPORT_DATASETS.has(dataset) && !canOperations) {
    throw new AuthError(
      'Forbidden: Exporting operations datasets requires analytics.operations.view.',
      403
    );
  }

  if (dataset === 'OVERDUE_WORK' && !canService && !canOperations) {
    throw new AuthError(
      'Forbidden: Exporting overdue work requires analytics.service.view or analytics.operations.view.',
      403
    );
  }

  const needService =
    SERVICE_EXPORT_DATASETS.has(dataset) ||
    (dataset === 'OVERDUE_WORK' && canService);
  const needOps =
    OPERATIONS_EXPORT_DATASETS.has(dataset) ||
    (dataset === 'OVERDUE_WORK' && canOperations);

  const [service, operations] = await Promise.all([
    needService
      ? queryServiceDeliveryAnalytics({
          user,
          context,
          dateRange,
          clientId,
          departmentId,
        })
      : Promise.resolve(null),
    needOps
      ? queryOperationsAnalytics({
          user,
          context,
          dateRange,
          granularity,
          departmentId,
          projectId,
        })
      : Promise.resolve(null),
  ]);

  return buildPhase5CsvFromComputed({ dataset, service, operations });
}
