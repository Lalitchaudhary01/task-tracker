import { prisma } from '@/lib/prisma';
import { AuthError, type AuthUser } from '@/lib/rbac';
import { buildSafeCsv } from '@/lib/utils';
import type {
  AnalyticsDateRange,
  AnalyticsPortalContextDTO,
  MisReportColumnDTO,
  MisReportExecutionResultDTO,
  MisReportKey,
} from '../types';
import { formatInrCurrencyPaise } from '../utils';
import { resolveAnalyticsWorkspaceDefaults } from './analytics-workspace.service';
import { queryCollectionsAnalytics } from './collections-analytics.service';
import { queryEmployeeAnalytics } from './employee-analytics.service';
import { queryExecutiveDashboardBundle } from './executive-dashboard.service';
import { queryMarketingIntegrationReadiness } from './integration-readiness.service';
import { findMisCatalogDefinition } from './mis-report-registry.service';
import { queryOperationsAnalytics } from './operations-analytics.service';
import { queryRevenueAnalytics } from './revenue-analytics.service';
import { checkUserFinancePortalAccess } from './revenue-collections-dataset.service';
import { querySalesAnalytics } from './sales-analytics.service';
import { queryServiceDeliveryAnalytics } from './service-delivery.service';

export interface MisReportFilterParams {
  departmentId?: string;
  clientId?: string;
  projectId?: string;
  employeeId?: string;
  status?: string;
}

export function checkUserHrPortalReadAccess(user: AuthUser): boolean {
  return Boolean(
    user.isAdmin ||
      user.roleName === 'ADMIN' ||
      user.permissions.includes('hr.view')
  );
}

export async function executeMisReport(params: {
  user: AuthUser;
  context: AnalyticsPortalContextDTO;
  reportKey: MisReportKey;
  dateRange: AnalyticsDateRange;
  filters?: MisReportFilterParams;
}): Promise<MisReportExecutionResultDTO> {
  const { user, context, reportKey, dateRange, filters = {} } = params;
  const def = findMisCatalogDefinition(reportKey);
  if (!def) {
    throw new AuthError('Unknown MIS report key.', 400);
  }

  const permSet = new Set(context.grantedPermissions);
  if (!context.isMainAdmin && !permSet.has('analytics.reports.view')) {
    throw new AuthError(
      'Forbidden: Missing analytics.reports.view permission.',
      403
    );
  }
  if (!context.isMainAdmin && !permSet.has(def.requiredPermission)) {
    throw new AuthError(
      `Forbidden: Executing "${def.name}" requires ${def.requiredPermission}.`,
      403
    );
  }

  const [hasFinancePortalAccess, hasHrPortalAccess, defaults] =
    await Promise.all([
      checkUserFinancePortalAccess(user),
      Promise.resolve(checkUserHrPortalReadAccess(user)),
      resolveAnalyticsWorkspaceDefaults(context.workspaceId),
    ]);

  if (def.requiresFinanceAccess && !hasFinancePortalAccess) {
    throw new AuthError(
      `Forbidden: "${def.name}" requires Finance module authorization.`,
      403
    );
  }
  if (def.requiresHrAccess && !hasHrPortalAccess) {
    throw new AuthError(
      `Forbidden: "${def.name}" requires HR access (hr.view).`,
      403
    );
  }

  const currency = defaults.defaultCurrency;
  const generatedAt = new Date().toISOString();
  const canExportReports = context.confidentialBoundaries.canExportReports;

  const makeResult = (payload: {
    availability?: MisReportExecutionResultDTO['availability'];
    unavailableReason?: string | null;
    summaryCards?: MisReportExecutionResultDTO['summaryCards'];
    columns: MisReportColumnDTO[];
    rows: Array<Record<string, string | number | null>>;
    notes?: string[];
  }): MisReportExecutionResultDTO => ({
    reportKey: def.reportKey,
    name: def.name,
    category: def.category,
    description: def.description,
    dataSource: def.dataSource,
    requiredPermission: def.requiredPermission,
    availability: payload.availability ?? def.availability,
    unavailableReason: payload.unavailableReason ?? null,
    generatedAt,
    dateRange,
    summaryCards: payload.summaryCards ?? [],
    columns: payload.columns,
    rows: payload.rows,
    totalRows: payload.rows.length,
    canExportReports,
    notes: payload.notes ?? (def.availabilityNote ? [def.availabilityNote] : []),
  });

  switch (reportKey) {
    case 'EXECUTIVE_BUSINESS_SUMMARY':
    case 'BUSINESS_GROWTH_REPORT': {
      const exec = await queryExecutiveDashboardBundle(context, dateRange);
      const visibleCards = exec.kpis.cards.filter((c) => c.status !== 'RESTRICTED');
      return makeResult({
        summaryCards: visibleCards.slice(0, 4).map((c) => ({
          label: c.label,
          value: c.formattedValue,
        })),
        columns: [
          { key: 'metric', label: 'Executive KPI', dataType: 'STRING' },
          { key: 'value', label: 'Current Value', dataType: 'STRING' },
          { key: 'previous', label: 'Previous Period', dataType: 'STRING' },
          { key: 'delta', label: 'Change (%)', dataType: 'STRING' },
          { key: 'status', label: 'Availability', dataType: 'STRING' },
        ],
        rows: exec.kpis.cards.map((c) => ({
          metric: c.label,
          value: c.formattedValue,
          previous: c.previousFormattedValue ?? 'N/A',
          delta:
            c.comparison?.deltaPercent !== null &&
            c.comparison?.deltaPercent !== undefined
              ? `${c.comparison.deltaPercent > 0 ? '+' : ''}${c.comparison.deltaPercent.toFixed(1)}%`
              : 'N/A',
          status: c.status,
        })),
      });
    }

    case 'MONTHLY_BUSINESS_PERFORMANCE': {
      const exec = await queryExecutiveDashboardBundle(context, dateRange);
      const acqByMonth = new Map(
        (exec.clientOverview?.acquisitionTrend ?? []).map((pt) => [
          pt.monthKey,
          pt,
        ])
      );
      const revPoints = exec.revenueTrend?.points ?? [];
      const monthKeys = Array.from(
        new Set([...revPoints.map((p) => p.monthKey), ...acqByMonth.keys()])
      ).sort();
      return makeResult({
        columns: [
          { key: 'month', label: 'Month', dataType: 'STRING' },
          { key: 'newClients', label: 'New Clients', dataType: 'NUMBER' },
          { key: 'booked', label: 'Revenue Booked', dataType: 'CURRENCY' },
          { key: 'collected', label: 'Net Collected', dataType: 'CURRENCY' },
          { key: 'refunds', label: 'Refunds', dataType: 'CURRENCY' },
        ],
        rows: monthKeys.map((mk) => {
          const r = revPoints.find((p) => p.monthKey === mk);
          const a = acqByMonth.get(mk);
          return {
            month: r?.monthLabel ?? a?.monthLabel ?? mk,
            newClients: a?.newClients ?? 0,
            booked: r
              ? formatInrCurrencyPaise(r.bookedPaise, currency)
              : 'Restricted',
            collected: r
              ? formatInrCurrencyPaise(r.collectedNetPaise, currency)
              : 'Restricted',
            refunds: r
              ? formatInrCurrencyPaise(r.refundsProcessedPaise, currency)
              : 'Restricted',
          };
        }),
      });
    }

    case 'QUARTERLY_BUSINESS_PERFORMANCE': {
      const rev = await queryRevenueAnalytics({
        user,
        context,
        dateRange,
        granularity: 'QUARTERLY',
      });
      return makeResult({
        summaryCards: rev.kpis.slice(0, 4).map((k) => ({
          label: k.label,
          value: k.formattedValue,
        })),
        columns: [
          { key: 'quarter', label: 'Quarter', dataType: 'STRING' },
          { key: 'booked', label: 'Booked', dataType: 'CURRENCY' },
          { key: 'gross', label: 'Gross Collected', dataType: 'CURRENCY' },
          { key: 'refunds', label: 'Refunds', dataType: 'CURRENCY' },
          { key: 'net', label: 'Net Collected', dataType: 'CURRENCY' },
        ],
        rows: rev.trendPoints.map((t) => ({
          quarter: t.label,
          booked: formatInrCurrencyPaise(t.bookedPaise, currency),
          gross: formatInrCurrencyPaise(t.collectedGrossPaise, currency),
          refunds: formatInrCurrencyPaise(t.refundsProcessedPaise, currency),
          net: formatInrCurrencyPaise(t.collectedNetPaise, currency),
        })),
      });
    }

    case 'FINANCIAL_YEAR_PERFORMANCE': {
      const rev = await queryRevenueAnalytics({
        user,
        context,
        dateRange,
        granularity: 'MONTHLY',
      });
      return makeResult({
        summaryCards: [
          {
            label: rev.fyComparison.currentFyLabel,
            value: formatInrCurrencyPaise(
              rev.fyComparison.currentFyTotals.netCollectedPaise,
              currency
            ),
          },
          {
            label: rev.fyComparison.previousFyLabel,
            value: formatInrCurrencyPaise(
              rev.fyComparison.previousFyTotals.netCollectedPaise,
              currency
            ),
          },
        ],
        columns: [
          { key: 'fyLabel', label: 'Financial Year', dataType: 'STRING' },
          { key: 'booked', label: 'Revenue Booked', dataType: 'CURRENCY' },
          { key: 'collected', label: 'Net Collected', dataType: 'CURRENCY' },
          { key: 'refunds', label: 'Processed Refunds', dataType: 'CURRENCY' },
        ],
        rows: rev.byFiscalYear.map((fy) => ({
          fyLabel: fy.fyLabel,
          booked: formatInrCurrencyPaise(fy.bookedPaise, currency),
          collected: formatInrCurrencyPaise(fy.collectedNetPaise, currency),
          refunds: formatInrCurrencyPaise(fy.refundsProcessedPaise, currency),
        })),
      });
    }

    case 'REVENUE_SUMMARY': {
      const rev = await queryRevenueAnalytics({
        user,
        context,
        dateRange,
        granularity: 'MONTHLY',
      });
      return makeResult({
        summaryCards: rev.kpis.slice(0, 4).map((k) => ({
          label: k.label,
          value: k.formattedValue,
        })),
        columns: [
          { key: 'kpi', label: 'Revenue Metric', dataType: 'STRING' },
          { key: 'value', label: 'Value', dataType: 'STRING' },
          { key: 'previous', label: 'Previous Period', dataType: 'STRING' },
          { key: 'notes', label: 'Definition', dataType: 'STRING' },
        ],
        rows: rev.kpis.map((k) => ({
          kpi: k.label,
          value: k.formattedValue,
          previous: k.previousFormattedValue ?? 'N/A',
          notes: k.description,
        })),
      });
    }

    case 'CLIENT_REVENUE_CONTRIBUTION': {
      const rev = await queryRevenueAnalytics({
        user,
        context,
        dateRange,
        granularity: 'MONTHLY',
      });
      const rows = rev.byClient
        .filter((c) => !filters.clientId || c.clientId === filters.clientId)
        .map((c) => ({
          clientCode: c.clientCode,
          clientName: c.clientName,
          schedules: c.scheduleCount,
          booked: formatInrCurrencyPaise(c.bookedPaise, currency),
          netCollected: formatInrCurrencyPaise(c.collectedNetPaise, currency),
          outstanding: formatInrCurrencyPaise(c.outstandingPaise, currency),
          rate:
            c.collectionRatePercent !== null
              ? `${c.collectionRatePercent.toFixed(1)}%`
              : 'Unavailable',
        }));
      return makeResult({
        columns: [
          { key: 'clientCode', label: 'Client Code', dataType: 'STRING' },
          { key: 'clientName', label: 'Client Name', dataType: 'STRING' },
          { key: 'schedules', label: 'Schedules', dataType: 'NUMBER' },
          { key: 'booked', label: 'Booked (Period)', dataType: 'CURRENCY' },
          { key: 'netCollected', label: 'Net Collected', dataType: 'CURRENCY' },
          { key: 'outstanding', label: 'Outstanding', dataType: 'CURRENCY' },
          { key: 'rate', label: 'Collection Rate', dataType: 'PERCENT' },
        ],
        rows,
      });
    }

    case 'COLLECTIONS_REPORT': {
      const col = await queryCollectionsAnalytics({ user, context, dateRange });
      const rows = col.byClient
        .filter((c) => !filters.clientId || c.clientId === filters.clientId)
        .filter((c) => !filters.status || c.collectionStatus === filters.status)
        .map((c) => ({
          clientCode: c.clientCode,
          clientName: c.clientName,
          status: c.collectionStatus,
          scheduled: formatInrCurrencyPaise(c.totalScheduledPaise, currency),
          collected: formatInrCurrencyPaise(c.collectedNetPaise, currency),
          outstanding: formatInrCurrencyPaise(c.outstandingPaise, currency),
          overdue: formatInrCurrencyPaise(c.overduePaise, currency),
          nextDue: c.nextDueDate ?? 'None',
        }));
      return makeResult({
        summaryCards: col.kpis.slice(0, 4).map((k) => ({
          label: k.label,
          value: k.formattedValue,
        })),
        columns: [
          { key: 'clientCode', label: 'Code', dataType: 'STRING' },
          { key: 'clientName', label: 'Client', dataType: 'STRING' },
          { key: 'status', label: 'Status', dataType: 'STRING' },
          { key: 'scheduled', label: 'Total Scheduled', dataType: 'CURRENCY' },
          { key: 'collected', label: 'Net Collected', dataType: 'CURRENCY' },
          { key: 'outstanding', label: 'Outstanding', dataType: 'CURRENCY' },
          { key: 'overdue', label: 'Overdue', dataType: 'CURRENCY' },
          { key: 'nextDue', label: 'Next Due Date', dataType: 'DATE' },
        ],
        rows,
      });
    }

    case 'OUTSTANDING_PAYMENTS': {
      const col = await queryCollectionsAnalytics({ user, context, dateRange });
      const combined = [
        ...col.overdueInstallments,
        ...col.upcomingInstallments,
      ].filter((i) => !filters.clientId || i.clientId === filters.clientId);
      return makeResult({
        columns: [
          { key: 'ref', label: 'Installment', dataType: 'STRING' },
          { key: 'schedule', label: 'Schedule', dataType: 'STRING' },
          { key: 'client', label: 'Client', dataType: 'STRING' },
          { key: 'dueDate', label: 'Due Date', dataType: 'DATE' },
          { key: 'daysOverdue', label: 'Days Overdue', dataType: 'NUMBER' },
          { key: 'remaining', label: 'Remaining Balance', dataType: 'CURRENCY' },
          { key: 'status', label: 'Status', dataType: 'STRING' },
        ],
        rows: combined.map((i) => ({
          ref: i.installmentReference,
          schedule: i.scheduleReference,
          client: i.clientName,
          dueDate: i.dueDate,
          daysOverdue: i.daysOverdue > 0 ? i.daysOverdue : 0,
          remaining: formatInrCurrencyPaise(i.remainingPaise, currency),
          status: i.effectiveStatus,
        })),
      });
    }

    case 'PAYMENT_AGEING': {
      const col = await queryCollectionsAnalytics({ user, context, dateRange });
      return makeResult({
        columns: [
          { key: 'bucket', label: 'Ageing Bucket', dataType: 'STRING' },
          { key: 'count', label: 'Installments', dataType: 'NUMBER' },
          { key: 'amount', label: 'Receivable Amount', dataType: 'CURRENCY' },
          { key: 'share', label: 'Share of Outstanding (%)', dataType: 'PERCENT' },
        ],
        rows: col.ageingBuckets.map((b) => ({
          bucket: b.label,
          count: b.installmentCount,
          amount: formatInrCurrencyPaise(b.amountPaise, currency),
          share: `${b.percentOfOutstanding.toFixed(1)}%`,
        })),
      });
    }

    case 'REFUND_REPORT': {
      const col = await queryCollectionsAnalytics({ user, context, dateRange });
      const rows = col.recentRefunds
        .filter((r) => !filters.status || r.status === filters.status)
        .map((r) => ({
          ref: r.refundReference,
          schedule: r.scheduleReference,
          client: r.clientName,
          amount: formatInrCurrencyPaise(r.amountPaise, currency),
          status: r.status,
          requestedDate: r.requestedDate,
          processedDate: r.processedDate ?? 'Pending',
          reason: r.reason,
        }));
      return makeResult({
        columns: [
          { key: 'ref', label: 'Refund Ref', dataType: 'STRING' },
          { key: 'schedule', label: 'Schedule', dataType: 'STRING' },
          { key: 'client', label: 'Client', dataType: 'STRING' },
          { key: 'amount', label: 'Amount', dataType: 'CURRENCY' },
          { key: 'status', label: 'Status', dataType: 'STRING' },
          { key: 'requestedDate', label: 'Requested', dataType: 'DATE' },
          { key: 'processedDate', label: 'Processed', dataType: 'DATE' },
          { key: 'reason', label: 'Reason', dataType: 'STRING' },
        ],
        rows,
      });
    }

    case 'CLIENT_ACQUISITION': {
      const sales = await querySalesAnalytics({ user, context, dateRange });
      return makeResult({
        summaryCards: sales.kpis.slice(0, 3).map((k) => ({
          label: k.label,
          value: k.formattedValue,
        })),
        columns: [
          { key: 'month', label: 'Month', dataType: 'STRING' },
          { key: 'newClients', label: 'New Clients', dataType: 'NUMBER' },
          {
            key: 'cumulativeActive',
            label: 'Cumulative Active Clients',
            dataType: 'NUMBER',
          },
        ],
        rows: sales.monthlyTrend.map((m) => ({
          month: m.monthLabel,
          newClients: m.newClients,
          cumulativeActive: m.cumulativeActiveClients,
        })),
      });
    }

    case 'SALES_CLIENT_REVENUE': {
      const sales = await querySalesAnalytics({ user, context, dateRange });
      const rows = sales.clientContributions
        .filter((c) => !filters.clientId || c.clientId === filters.clientId)
        .filter((c) => !filters.status || c.clientStatus === filters.status)
        .map((c) => ({
          code: c.clientCode,
          name: c.clientName,
          status: c.clientStatus,
          schedules: c.scheduleCount,
          booked: formatInrCurrencyPaise(c.bookedInPeriodPaise, currency),
          collected: formatInrCurrencyPaise(
            c.collectedNetInPeriodPaise,
            currency
          ),
          share: `${c.bookedSharePercent.toFixed(1)}%`,
          lifetimeBooked: formatInrCurrencyPaise(
            c.lifetimeBookedPaise,
            currency
          ),
        }));
      return makeResult({
        columns: [
          { key: 'code', label: 'Client Code', dataType: 'STRING' },
          { key: 'name', label: 'Client Name', dataType: 'STRING' },
          { key: 'status', label: 'Status', dataType: 'STRING' },
          { key: 'schedules', label: 'Deals', dataType: 'NUMBER' },
          { key: 'booked', label: 'Period Booked', dataType: 'CURRENCY' },
          { key: 'collected', label: 'Period Collected', dataType: 'CURRENCY' },
          { key: 'share', label: 'Booked Share (%)', dataType: 'PERCENT' },
          { key: 'lifetimeBooked', label: 'Lifetime Booked', dataType: 'CURRENCY' },
        ],
        rows,
      });
    }

    case 'SALES_PROJECT_REVENUE': {
      const sales = await querySalesAnalytics({ user, context, dateRange });
      const rows = sales.projectPerformance
        .filter((p) => !filters.projectId || p.projectId === filters.projectId)
        .filter((p) => !filters.status || p.projectStatus === filters.status)
        .map((p) => ({
          code: p.projectCode,
          name: p.projectName,
          status: p.projectStatus,
          booked: formatInrCurrencyPaise(p.bookedPaise, currency),
          collected: formatInrCurrencyPaise(p.collectedNetPaise, currency),
          outstanding: formatInrCurrencyPaise(p.outstandingPaise, currency),
          overdue: formatInrCurrencyPaise(p.overduePaise, currency),
        }));
      return makeResult({
        columns: [
          { key: 'code', label: 'Project Code', dataType: 'STRING' },
          { key: 'name', label: 'Project Name', dataType: 'STRING' },
          { key: 'status', label: 'Status', dataType: 'STRING' },
          { key: 'booked', label: 'Booked', dataType: 'CURRENCY' },
          { key: 'collected', label: 'Net Collected', dataType: 'CURRENCY' },
          { key: 'outstanding', label: 'Outstanding', dataType: 'CURRENCY' },
          { key: 'overdue', label: 'Overdue', dataType: 'CURRENCY' },
        ],
        rows,
      });
    }

    case 'SALES_PERFORMANCE_SUMMARY': {
      const sales = await querySalesAnalytics({ user, context, dateRange });
      return makeResult({
        columns: [
          { key: 'kpi', label: 'Sales Metric', dataType: 'STRING' },
          { key: 'value', label: 'Value', dataType: 'STRING' },
          { key: 'previous', label: 'Previous Period', dataType: 'STRING' },
          { key: 'status', label: 'Source Status', dataType: 'STRING' },
        ],
        rows: [
          ...sales.kpis.map((k) => ({
            kpi: k.label,
            value: k.formattedValue,
            previous: k.previousFormattedValue ?? 'N/A',
            status: k.status,
          })),
          ...sales.unavailableModules.map((u) => ({
            kpi: u.module,
            value: 'Not Available',
            previous: 'N/A',
            status: u.reason,
          })),
        ],
      });
    }

    case 'EMPLOYEE_HEADCOUNT':
    case 'EMPLOYEE_PRODUCTIVITY': {
      const emp = await queryEmployeeAnalytics({
        user,
        context,
        dateRange,
        departmentId: filters.departmentId,
      });
      const filtered = emp.employees
        .filter((e) => !filters.employeeId || e.employeeId === filters.employeeId)
        .filter((e) => !filters.status || e.status === filters.status);

      if (reportKey === 'EMPLOYEE_HEADCOUNT') {
        return makeResult({
          summaryCards: [
            {
              label: 'Active Employees',
              value: String(emp.overview.totalActiveEmployees),
            },
            {
              label: 'Inactive / Offboarded',
              value: String(emp.overview.totalInactiveEmployees),
            },
            {
              label: 'New in Period',
              value: String(emp.overview.newEmployeesInPeriod),
            },
          ],
          columns: [
            { key: 'code', label: 'Employee Code', dataType: 'STRING' },
            { key: 'name', label: 'Name', dataType: 'STRING' },
            { key: 'role', label: 'Role Title', dataType: 'STRING' },
            { key: 'department', label: 'Department', dataType: 'STRING' },
            { key: 'team', label: 'Team', dataType: 'STRING' },
            { key: 'type', label: 'Employment Type', dataType: 'STRING' },
            { key: 'status', label: 'Status', dataType: 'STRING' },
          ],
          rows: filtered.map((e) => ({
            code: e.employeeCode ?? '—',
            name: e.name,
            role: e.roleTitle,
            department: e.departmentName,
            team: e.teamName ?? 'Unassigned',
            type: e.employmentType,
            status: e.status,
          })),
        });
      }

      return makeResult({
        summaryCards: emp.kpis.slice(0, 4).map((k) => ({
          label: k.label,
          value: k.formattedValue,
        })),
        columns: [
          { key: 'code', label: 'Code', dataType: 'STRING' },
          { key: 'name', label: 'Employee', dataType: 'STRING' },
          { key: 'department', label: 'Department', dataType: 'STRING' },
          { key: 'assigned', label: 'Assigned', dataType: 'NUMBER' },
          { key: 'completed', label: 'Completed', dataType: 'NUMBER' },
          { key: 'pending', label: 'Pending', dataType: 'NUMBER' },
          { key: 'overdue', label: 'Overdue', dataType: 'NUMBER' },
          { key: 'rate', label: 'Completion Rate', dataType: 'PERCENT' },
          { key: 'indicator', label: 'Task Indicator', dataType: 'NUMBER' },
        ],
        rows: filtered.map((e) => ({
          code: e.employeeCode ?? '—',
          name: e.name,
          department: e.departmentName,
          assigned: e.assignedTasks,
          completed: e.completedTasks,
          pending: e.pendingTasks,
          overdue: e.overdueTasks,
          rate:
            e.completionRatePercent !== null
              ? `${e.completionRatePercent.toFixed(1)}%`
              : 'Unavailable',
          indicator: e.taskProductivityIndicator ?? 'N/A',
        })),
      });
    }

    case 'DEPARTMENT_HEADCOUNT':
    case 'HR_DEPARTMENT_PERFORMANCE': {
      const emp = await queryEmployeeAnalytics({
        user,
        context,
        dateRange,
        departmentId: filters.departmentId,
      });
      return makeResult({
        columns: [
          { key: 'department', label: 'Department', dataType: 'STRING' },
          { key: 'activeStaff', label: 'Active Employees', dataType: 'NUMBER' },
          { key: 'totalTasks', label: 'Cohort Tasks', dataType: 'NUMBER' },
          { key: 'completed', label: 'Completed', dataType: 'NUMBER' },
          { key: 'pending', label: 'Pending', dataType: 'NUMBER' },
          { key: 'overdue', label: 'Overdue', dataType: 'NUMBER' },
          { key: 'rate', label: 'Completion Rate', dataType: 'PERCENT' },
        ],
        rows: emp.departments.map((d) => ({
          department: d.departmentName,
          activeStaff: d.activeEmployees,
          totalTasks: d.totalTasks,
          completed: d.completedTasks,
          pending: d.pendingTasks,
          overdue: d.overdueTasks,
          rate:
            d.completionRatePercent !== null
              ? `${d.completionRatePercent.toFixed(1)}%`
              : 'Unavailable',
        })),
      });
    }

    case 'ONBOARDING_OFFBOARDING_SUMMARY': {
      const [onbGroups, offGroups] = await Promise.all([
        prisma.employeeOnboarding.groupBy({
          by: ['status'],
          where: { workspaceId: context.workspaceId },
          _count: { _all: true },
        }),
        prisma.offboardingCase.groupBy({
          by: ['status'],
          where: { workspaceId: context.workspaceId },
          _count: { _all: true },
        }),
      ]);
      const rows = [
        ...onbGroups.map((g) => ({
          workflow: 'Employee Onboarding',
          status: g.status,
          caseCount: g._count._all,
        })),
        ...offGroups.map((g) => ({
          workflow: 'Employee Offboarding (Counts Only)',
          status: g.status,
          caseCount: g._count._all,
        })),
      ].filter((r) => !filters.status || r.status === filters.status);

      return makeResult({
        columns: [
          { key: 'workflow', label: 'HR Lifecycle Workflow', dataType: 'STRING' },
          { key: 'status', label: 'Status', dataType: 'STRING' },
          { key: 'caseCount', label: 'Case Count', dataType: 'NUMBER' },
        ],
        rows,
      });
    }

    case 'PROJECT_DELIVERY': {
      const svc = await queryServiceDeliveryAnalytics({
        user,
        context,
        dateRange,
        clientId: filters.clientId,
        departmentId: filters.departmentId,
      });
      const rows = svc.projects
        .filter((p) => !filters.projectId || p.projectId === filters.projectId)
        .filter((p) => !filters.status || p.status === filters.status)
        .map((p) => ({
          code: p.projectCode,
          name: p.projectName,
          client: p.clientName ?? 'Internal',
          department: p.departmentName,
          status: p.status,
          deadline: p.deadline,
          delayed: p.isDelayed ? `Yes (${p.delayDays ?? 0}d)` : 'On Track',
          milestones: `${p.completedMilestones}/${p.totalMilestones}`,
          tasks: `${p.completedTasks}/${p.totalTasks}`,
        }));
      return makeResult({
        summaryCards: svc.kpis.slice(0, 4).map((k) => ({
          label: k.label,
          value: k.formattedValue,
        })),
        columns: [
          { key: 'code', label: 'Code', dataType: 'STRING' },
          { key: 'name', label: 'Project', dataType: 'STRING' },
          { key: 'client', label: 'Client', dataType: 'STRING' },
          { key: 'department', label: 'Department', dataType: 'STRING' },
          { key: 'status', label: 'Status', dataType: 'STRING' },
          { key: 'deadline', label: 'Deadline', dataType: 'DATE' },
          { key: 'delayed', label: 'Delay Posture', dataType: 'STRING' },
          { key: 'milestones', label: 'Milestones', dataType: 'STRING' },
          { key: 'tasks', label: 'Tasks', dataType: 'STRING' },
        ],
        rows,
      });
    }

    case 'MILESTONE_REPORT': {
      const svc = await queryServiceDeliveryAnalytics({
        user,
        context,
        dateRange,
        clientId: filters.clientId,
        departmentId: filters.departmentId,
      });
      const rows = svc.milestones
        .filter((m) => !filters.projectId || m.projectId === filters.projectId)
        .filter((m) => !filters.status || m.status === filters.status)
        .map((m) => ({
          ref: m.milestoneReference,
          name: m.name,
          project: m.projectName,
          client: m.clientName ?? '—',
          dueDate: m.plannedCompletionDate ?? 'Unscheduled',
          completedDate: m.completedDateIso ?? '—',
          status: m.status,
          delayDays: m.delayDays ?? 0,
        }));
      return makeResult({
        columns: [
          { key: 'ref', label: 'Reference', dataType: 'STRING' },
          { key: 'name', label: 'Milestone Title', dataType: 'STRING' },
          { key: 'project', label: 'Project', dataType: 'STRING' },
          { key: 'client', label: 'Client', dataType: 'STRING' },
          { key: 'dueDate', label: 'Due Date', dataType: 'DATE' },
          { key: 'completedDate', label: 'Completion Date', dataType: 'DATE' },
          { key: 'status', label: 'Status', dataType: 'STRING' },
          { key: 'delayDays', label: 'Delay Days', dataType: 'NUMBER' },
        ],
        rows,
      });
    }

    case 'TASK_PERFORMANCE':
    case 'OVERDUE_WORK':
    case 'DEPARTMENT_OPERATIONS':
    case 'OPERATIONAL_ACTIVITY_SUMMARY': {
      const ops = await queryOperationsAnalytics({
        user,
        context,
        dateRange,
        granularity: 'WEEKLY',
        departmentId: filters.departmentId,
        projectId: filters.projectId,
      });

      if (reportKey === 'TASK_PERFORMANCE') {
        return makeResult({
          summaryCards: ops.kpis.slice(0, 4).map((k) => ({
            label: k.label,
            value: k.formattedValue,
          })),
          columns: [
            { key: 'code', label: 'Project Code', dataType: 'STRING' },
            { key: 'name', label: 'Project', dataType: 'STRING' },
            { key: 'department', label: 'Department', dataType: 'STRING' },
            { key: 'status', label: 'Status', dataType: 'STRING' },
            { key: 'total', label: 'Total Tasks', dataType: 'NUMBER' },
            { key: 'completed', label: 'Completed', dataType: 'NUMBER' },
            { key: 'pending', label: 'Pending', dataType: 'NUMBER' },
            { key: 'overdue', label: 'Overdue', dataType: 'NUMBER' },
          ],
          rows: ops.projectPerformance
            .filter((p) => !filters.status || p.projectStatus === filters.status)
            .map((p) => ({
              code: p.projectCode,
              name: p.projectName,
              department: p.departmentName,
              status: p.projectStatus,
              total: p.totalTasks,
              completed: p.completedTasks,
              pending: p.pendingTasks,
              overdue: p.overdueTasks,
            })),
        });
      }

      if (reportKey === 'OVERDUE_WORK') {
        return makeResult({
          columns: [
            { key: 'category', label: 'Bottleneck Category', dataType: 'STRING' },
            { key: 'severity', label: 'Severity', dataType: 'STRING' },
            { key: 'entity', label: 'Entity', dataType: 'STRING' },
            { key: 'issue', label: 'Issue', dataType: 'STRING' },
            { key: 'summary', label: 'Metric Summary', dataType: 'STRING' },
          ],
          rows: ops.bottlenecks.map((b) => ({
            category: b.category,
            severity: b.severity,
            entity: b.entityName,
            issue: b.title,
            summary: b.metricSummary,
          })),
        });
      }

      if (reportKey === 'DEPARTMENT_OPERATIONS') {
        return makeResult({
          columns: [
            { key: 'department', label: 'Department', dataType: 'STRING' },
            { key: 'activeStaff', label: 'Active Employees', dataType: 'NUMBER' },
            { key: 'totalTasks', label: 'Total Tasks', dataType: 'NUMBER' },
            { key: 'completed', label: 'Completed', dataType: 'NUMBER' },
            { key: 'pending', label: 'Pending', dataType: 'NUMBER' },
            { key: 'overdue', label: 'Overdue', dataType: 'NUMBER' },
            { key: 'avgLoad', label: 'Avg Tasks / Staff', dataType: 'NUMBER' },
          ],
          rows: ops.departments.map((d) => ({
            department: d.departmentName,
            activeStaff: d.activeEmployees,
            totalTasks: d.totalTasks,
            completed: d.completedTasks,
            pending: d.pendingTasks,
            overdue: d.overdueTasks,
            avgLoad: d.avgTasksPerActiveEmployee ?? 'Unavailable',
          })),
        });
      }

      return makeResult({
        columns: [
          { key: 'source', label: 'Source', dataType: 'STRING' },
          { key: 'action', label: 'Action', dataType: 'STRING' },
          { key: 'summary', label: 'Update Summary', dataType: 'STRING' },
          { key: 'entity', label: 'Entity', dataType: 'STRING' },
          { key: 'actor', label: 'Actor', dataType: 'STRING' },
          { key: 'date', label: 'Date', dataType: 'DATE' },
        ],
        rows: ops.recentActivities.map((a) => ({
          source: a.source,
          action: a.action,
          summary: a.summary,
          entity: a.entityLabel,
          actor: a.actorName,
          date: a.dateIso,
        })),
      });
    }

    case 'MARKETING_READINESS': {
      const readiness = await queryMarketingIntegrationReadiness(
        context.workspaceId
      );
      return makeResult({
        availability: 'UNAVAILABLE',
        unavailableReason:
          'Not Available — Marketing campaign & ad spend models not implemented.',
        columns: [
          { key: 'platform', label: 'Platform', dataType: 'STRING' },
          { key: 'category', label: 'Category', dataType: 'STRING' },
          { key: 'status', label: 'Readiness Status', dataType: 'STRING' },
          { key: 'summary', label: 'Details', dataType: 'STRING' },
        ],
        rows: readiness.map((r) => ({
          platform: r.platformName,
          category: r.category,
          status: r.connectionStatus,
          summary: r.summary,
        })),
      });
    }

    case 'PARTNER_READINESS': {
      return makeResult({
        availability: 'UNAVAILABLE',
        unavailableReason:
          'Not Available — Partner Management data source not implemented.',
        columns: [
          { key: 'model', label: 'Required Model', dataType: 'STRING' },
          { key: 'status', label: 'Status', dataType: 'STRING' },
          { key: 'purpose', label: 'Purpose', dataType: 'STRING' },
        ],
        rows: [
          {
            model: 'Partner',
            status: 'NOT_IMPLEMENTED',
            purpose: 'Partner directory, type, status & agreement lifecycle.',
          },
          {
            model: 'PartnerReferral',
            status: 'NOT_IMPLEMENTED',
            purpose: 'Inbound partner referrals & explicit client conversion FK.',
          },
          {
            model: 'PartnerCommission',
            status: 'NOT_IMPLEMENTED',
            purpose: 'Commission accruals & payout status linked to Finance.',
          },
        ],
      });
    }
  }
}

export async function exportMisReportCsv(params: {
  user: AuthUser;
  context: AnalyticsPortalContextDTO;
  reportKey: MisReportKey;
  dateRange: AnalyticsDateRange;
  filters?: MisReportFilterParams;
}): Promise<{ fileName: string; csvContent: string; rowCount: number }> {
  if (!params.context.confidentialBoundaries.canExportReports) {
    throw new AuthError(
      'Forbidden: Missing analytics.reports.export permission.',
      403
    );
  }

  const executed = await executeMisReport(params);
  if (executed.availability === 'UNAVAILABLE') {
    throw new AuthError(
      executed.unavailableReason ||
        'Report data source is unavailable for CSV export.',
      400
    );
  }

  const headers = executed.columns.map((c) => c.label);
  const rows = executed.rows.map((row) =>
    executed.columns.map((c) => row[c.key] ?? '')
  );
  const stamp = new Date().toISOString().slice(0, 10);

  return {
    fileName: `arthovista-mis-${executed.reportKey.toLowerCase()}-${stamp}.csv`,
    csvContent: buildSafeCsv(headers, rows),
    rowCount: rows.length,
  };
}
