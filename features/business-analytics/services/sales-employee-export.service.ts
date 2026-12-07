import { AuthError, type AuthUser } from '@/lib/rbac';
import { buildSafeCsv } from '@/lib/utils';
import { paiseToDecimalString } from '@/features/finance/services/payment-calculation.service';
import type {
  AnalyticsDateRange,
  AnalyticsPortalContextDTO,
  EmployeeAnalyticsDTO,
  Phase4ExportDataset,
  SalesAnalyticsDTO,
} from '../types';
import { queryEmployeeAnalytics } from './employee-analytics.service';
import { querySalesAnalytics } from './sales-analytics.service';

const SALES_EXPORT_DATASETS = new Set<Phase4ExportDataset>([
  'SALES_SUMMARY',
  'CLIENT_REVENUE_CONTRIBUTION',
  'PROJECT_REVENUE',
]);

const EMPLOYEE_EXPORT_DATASETS = new Set<Phase4ExportDataset>([
  'EMPLOYEE_PRODUCTIVITY',
  'DEPARTMENT_PERFORMANCE',
]);

export function buildPhase4CsvFromComputed(params: {
  dataset: Phase4ExportDataset;
  sales: SalesAnalyticsDTO | null;
  employees: EmployeeAnalyticsDTO | null;
}): {
  fileName: string;
  csvContent: string;
  rowCount: number;
} {
  const { dataset, sales, employees } = params;
  const stamp = new Date().toISOString().slice(0, 10);

  switch (dataset) {
    case 'SALES_SUMMARY': {
      if (!sales) throw new Error('Sales summary unavailable.');
      const headers = [
        'Metric',
        'Value',
        'Previous Period',
        'Status',
        'Description',
      ];
      const rows = sales.kpis.map((k) => [
        k.label,
        k.formattedValue,
        k.previousFormattedValue ?? 'N/A',
        k.status,
        k.description,
      ]);
      return {
        fileName: `arthovista-sales-summary-${stamp}.csv`,
        csvContent: buildSafeCsv(headers, rows),
        rowCount: rows.length,
      };
    }

    case 'CLIENT_REVENUE_CONTRIBUTION': {
      if (!sales) throw new Error('Client contribution data unavailable.');
      const headers = [
        'Client Code',
        'Client Name',
        'Status',
        'Industry',
        'Booked in Period (INR)',
        'Collected Net in Period (INR)',
        'Booked Share (%)',
        'Collected Share (%)',
        'Lifetime Booked (INR)',
        'Lifetime Collected (INR)',
        'Outstanding (INR)',
      ];
      const rows = sales.clientContributions.map((c) => [
        c.clientCode,
        c.clientName,
        c.clientStatus,
        c.industry,
        paiseToDecimalString(c.bookedInPeriodPaise),
        paiseToDecimalString(c.collectedNetInPeriodPaise),
        `${c.bookedSharePercent.toFixed(1)}%`,
        `${c.collectedSharePercent.toFixed(1)}%`,
        paiseToDecimalString(c.lifetimeBookedPaise),
        paiseToDecimalString(c.lifetimeCollectedNetPaise),
        paiseToDecimalString(c.outstandingPaise),
      ]);
      return {
        fileName: `arthovista-client-revenue-contribution-${stamp}.csv`,
        csvContent: buildSafeCsv(headers, rows),
        rowCount: rows.length,
      };
    }

    case 'PROJECT_REVENUE': {
      if (!sales) throw new Error('Project revenue data unavailable.');
      const headers = [
        'Project Code',
        'Project Name',
        'Status',
        'Booked in Period (INR)',
        'Net Collected in Period (INR)',
        'Outstanding (INR)',
        'Overdue (INR)',
        'Collection Rate (%)',
      ];
      const rows = sales.projectPerformance.map((p) => [
        p.projectCode,
        p.projectName,
        p.projectStatus,
        paiseToDecimalString(p.bookedPaise),
        paiseToDecimalString(p.collectedNetPaise),
        paiseToDecimalString(p.outstandingPaise),
        paiseToDecimalString(p.overduePaise),
        p.collectionRatePercent !== null
          ? `${p.collectionRatePercent.toFixed(1)}%`
          : 'Unavailable',
      ]);
      return {
        fileName: `arthovista-project-revenue-${stamp}.csv`,
        csvContent: buildSafeCsv(headers, rows),
        rowCount: rows.length,
      };
    }

    case 'EMPLOYEE_PRODUCTIVITY': {
      if (!employees) throw new Error('Employee productivity data unavailable.');
      const headers = [
        'Employee Code',
        'Employee Name',
        'Role Title',
        'Department',
        'Team',
        'Status',
        'Assigned Tasks',
        'Completed Tasks',
        'Pending Tasks',
        'Overdue Tasks',
        'Completion Rate (%)',
        'On-Time Rate (%)',
        'Avg Completion Days',
        'Project Count',
        'Last Task Activity',
        'Task Productivity Indicator',
      ];
      const rows = employees.employees.map((e) => [
        e.employeeCode ?? '',
        e.name,
        e.roleTitle,
        e.departmentName,
        e.teamName ?? '',
        e.status,
        e.assignedTasks,
        e.completedTasks,
        e.pendingTasks,
        e.overdueTasks,
        e.completionRatePercent !== null
          ? `${e.completionRatePercent.toFixed(1)}%`
          : 'Unavailable',
        e.onTimeCompletionRatePercent !== null
          ? `${e.onTimeCompletionRatePercent.toFixed(1)}%`
          : 'Unavailable',
        e.avgCompletionDays !== null
          ? e.avgCompletionDays.toFixed(1)
          : 'Unavailable',
        e.projectCount,
        e.lastTaskActivityIso ?? '',
        e.taskProductivityIndicator ?? 'N/A',
      ]);
      return {
        fileName: `arthovista-employee-productivity-${stamp}.csv`,
        csvContent: buildSafeCsv(headers, rows),
        rowCount: rows.length,
      };
    }

    case 'DEPARTMENT_PERFORMANCE': {
      if (!employees) throw new Error('Department performance data unavailable.');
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
      const rows = employees.departments.map((d) => [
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
        fileName: `arthovista-department-performance-${stamp}.csv`,
        csvContent: buildSafeCsv(headers, rows),
        rowCount: rows.length,
      };
    }
  }
}

export async function generatePhase4CsvExport(params: {
  user: AuthUser;
  context: AnalyticsPortalContextDTO;
  dataset: Phase4ExportDataset;
  dateRange: AnalyticsDateRange;
  departmentId?: string;
  teamId?: string;
}): Promise<{
  fileName: string;
  csvContent: string;
  rowCount: number;
}> {
  const { user, context, dataset, dateRange, departmentId, teamId } = params;

  if (!context.confidentialBoundaries.canExportReports) {
    throw new AuthError(
      'Forbidden: Missing analytics.reports.export permission.',
      403
    );
  }

  const permSet = new Set(context.grantedPermissions);
  const needsSales = SALES_EXPORT_DATASETS.has(dataset);
  const needsEmp = EMPLOYEE_EXPORT_DATASETS.has(dataset);

  if (needsSales && !context.isMainAdmin && !permSet.has('analytics.sales.view')) {
    throw new AuthError(
      'Forbidden: Exporting sales datasets requires analytics.sales.view.',
      403
    );
  }

  if (
    needsEmp &&
    !context.isMainAdmin &&
    !permSet.has('analytics.employee.view') &&
    !permSet.has('analytics.operations.view')
  ) {
    throw new AuthError(
      'Forbidden: Exporting employee datasets requires analytics.employee.view or analytics.operations.view.',
      403
    );
  }

  const [sales, employees] = await Promise.all([
    needsSales
      ? querySalesAnalytics({ user, context, dateRange })
      : Promise.resolve(null),
    needsEmp
      ? queryEmployeeAnalytics({
          user,
          context,
          dateRange,
          departmentId,
          teamId,
        })
      : Promise.resolve(null),
  ]);

  return buildPhase4CsvFromComputed({ dataset, sales, employees });
}
