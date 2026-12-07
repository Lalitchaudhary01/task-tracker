import type {
  AnalyticsDateRange,
  DepartmentPerformanceRowDTO,
  OperationalActivityItemDTO,
  OperationalBottleneckDTO,
  OperationsAnalyticsDTO,
  OperationsEmployeeWorkloadRowDTO,
  OperationsProjectTaskRowDTO,
  OperationsTaskTrendPointDTO,
  OperationsTrendGranularity,
  Phase3KpiCardDTO,
  StatusDistributionItemDTO,
} from '../types';
import {
  formatIntegerCount,
  formatIsoMonthLabel,
  formatPercentValue,
} from '../utils';
import {
  addDaysToIsoDate,
  computeComparison,
  enumerateMonthKeys,
} from './executive-calculations.service';
import { diffCalendarDays } from './revenue-collections-calculations.service';

export interface RawOperationDepartmentRow {
  id: string;
  name: string;
  isActive: boolean;
}

export interface RawOperationEmployeeRow {
  id: string;
  name: string;
  employeeCode: string | null;
  roleTitle: string;
  departmentId: string;
  departmentName: string;
  status: string;
  deletedAt: Date | null;
  offboardedAt: Date | null;
}

export interface RawOperationProjectRow {
  id: string;
  code: string;
  name: string;
  departmentId: string;
  departmentName: string;
  status: string;
  deadline: string;
}

export interface RawOperationTaskRow {
  id: string;
  code: string;
  title: string;
  projectId: string;
  projectName: string;
  departmentId: string;
  departmentName: string;
  assigneeId: string;
  priority: string;
  status: string;
  dueDate: string;
  createdIsoDate: string;
  createdAtMs: number | null;
  completedIsoDate: string | null;
  completedAtMs: number | null;
  updatedIsoDate: string;
}

export interface RawOperationMilestoneRow {
  id: string;
  milestoneReference: string;
  name: string;
  projectId: string;
  projectName: string;
  departmentId: string;
  plannedCompletionDate: string | null;
  status: string;
}

export interface RawOperationActivityInput {
  id: string;
  source: 'TASK' | 'MILESTONE' | 'CLIENT_DRIVE';
  action: string;
  summary: string;
  entityLabel: string;
  actorName: string;
  departmentId?: string | null;
  projectId?: string | null;
  timestampIso: string;
  dateIso: string;
}

function isValidIsoDate(val: string | null | undefined): val is string {
  return Boolean(val && /^\d{4}-\d{2}-\d{2}$/.test(val));
}

function taskInPeriodCohort(
  task: RawOperationTaskRow,
  dateRange: AnalyticsDateRange
): boolean {
  const createdInRange =
    task.createdIsoDate >= dateRange.startDate &&
    task.createdIsoDate <= dateRange.endDate;
  const completedInRange =
    task.completedIsoDate !== null &&
    task.completedIsoDate >= dateRange.startDate &&
    task.completedIsoDate <= dateRange.endDate;
  const activeOpenUpToEnd =
    task.status !== 'Completed' && task.createdIsoDate <= dateRange.endDate;
  return createdInRange || completedInRange || activeOpenUpToEnd;
}

function getMondayStartIso(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const day = dt.getUTCDay(); // 0=Sun..6=Sat
  const offset = day === 0 ? -6 : 1 - day;
  dt.setUTCDate(dt.getUTCDate() + offset);
  return dt.toISOString().slice(0, 10);
}

function buildTrendBuckets(
  startDate: string,
  endDate: string,
  granularity: OperationsTrendGranularity
): Array<{ bucketKey: string; bucketLabel: string }> {
  if (granularity === 'MONTHLY') {
    return enumerateMonthKeys(startDate, endDate).map((mk) => ({
      bucketKey: mk,
      bucketLabel: formatIsoMonthLabel(mk),
    }));
  }

  if (granularity === 'WEEKLY') {
    const out: Array<{ bucketKey: string; bucketLabel: string }> = [];
    let cursor = getMondayStartIso(startDate);
    let safety = 0;
    while (cursor <= endDate && safety < 260) {
      out.push({
        bucketKey: cursor,
        bucketLabel: `Wk ${cursor.slice(5)}`,
      });
      cursor = addDaysToIsoDate(cursor, 7);
      safety += 1;
    }
    return out;
  }

  // DAILY
  const out: Array<{ bucketKey: string; bucketLabel: string }> = [];
  let cursor = startDate;
  let safety = 0;
  while (cursor <= endDate && safety < 366) {
    out.push({
      bucketKey: cursor,
      bucketLabel: cursor.slice(5),
    });
    cursor = addDaysToIsoDate(cursor, 1);
    safety += 1;
  }
  return out;
}

function bucketKeyForIso(
  isoDate: string,
  granularity: OperationsTrendGranularity
): string {
  if (granularity === 'MONTHLY') return isoDate.slice(0, 7);
  if (granularity === 'WEEKLY') return getMondayStartIso(isoDate);
  return isoDate;
}

export function computeOperationsAnalytics(params: {
  departments: RawOperationDepartmentRow[];
  employees: RawOperationEmployeeRow[];
  projects: RawOperationProjectRow[];
  tasks: RawOperationTaskRow[];
  milestones: RawOperationMilestoneRow[];
  activities: RawOperationActivityInput[];
  dateRange: AnalyticsDateRange;
  granularity: OperationsTrendGranularity;
  todayIso: string;
  hasFinancePortalAccess: boolean;
  hasHrPortalAccess: boolean;
  hasEmployeeAnalyticsAccess: boolean;
  canViewProjectsRoute: boolean;
  canExportReports: boolean;
  filters?: {
    departmentId?: string | null;
    projectId?: string | null;
  };
}): OperationsAnalyticsDTO {
  const {
    departments,
    employees,
    projects,
    tasks,
    milestones,
    activities,
    dateRange,
    granularity,
    todayIso,
    hasFinancePortalAccess,
    hasHrPortalAccess,
    hasEmployeeAnalyticsAccess,
    canViewProjectsRoute,
    canExportReports,
    filters = {},
  } = params;

  const filterDeptId = filters.departmentId || null;
  const filterProjId = filters.projectId || null;

  const eligibleEmployees = employees.filter((e) => e.deletedAt === null);
  const scopedActiveEmployees = eligibleEmployees.filter(
    (e) =>
      e.status === 'ACTIVE' &&
      e.offboardedAt === null &&
      (!filterDeptId || e.departmentId === filterDeptId)
  );
  const activeEmpCount = scopedActiveEmployees.length;

  const scopedProjects = projects.filter((p) => {
    if (filterDeptId && p.departmentId !== filterDeptId) return false;
    if (filterProjId && p.id !== filterProjId) return false;
    return true;
  });
  const activeProjectsCount = scopedProjects.filter(
    (p) => p.status === 'Active'
  ).length;

  const scopedTasksAll = tasks.filter((t) => {
    if (filterDeptId && t.departmentId !== filterDeptId) return false;
    if (filterProjId && t.projectId !== filterProjId) return false;
    return true;
  });
  const cohortTasks = scopedTasksAll.filter((t) =>
    taskInPeriodCohort(t, dateRange)
  );

  let totalCompleted = 0;
  let totalPending = 0;
  let totalOverdue = 0;
  let datedCompleted = 0;
  let onTimeCompleted = 0;
  let totalCompletionMs = 0;
  let timestampedCompleted = 0;

  const statusCounts = new Map<string, number>();
  const priorityCounts = new Map<string, number>();
  const overduePriorityCounts = new Map<string, number>();

  const perDept = new Map<
    string,
    { assigned: number; completed: number; pending: number; overdue: number }
  >();
  const perProject = new Map<
    string,
    { total: number; completed: number; pending: number; overdue: number }
  >();
  const perEmployee = new Map<
    string,
    {
      assigned: number;
      completed: number;
      pending: number;
      overdue: number;
      datedCompleted: number;
      onTimeCompleted: number;
      totalCompletionMs: number;
      timestampedCompleted: number;
      lastActivityIso: string | null;
    }
  >();

  for (const t of cohortTasks) {
    statusCounts.set(t.status, (statusCounts.get(t.status) ?? 0) + 1);
    const priorityKey = t.priority || 'Unspecified';
    priorityCounts.set(priorityKey, (priorityCounts.get(priorityKey) ?? 0) + 1);

    const ds = perDept.get(t.departmentId) ?? {
      assigned: 0,
      completed: 0,
      pending: 0,
      overdue: 0,
    };
    const ps = perProject.get(t.projectId) ?? {
      total: 0,
      completed: 0,
      pending: 0,
      overdue: 0,
    };
    const es = perEmployee.get(t.assigneeId) ?? {
      assigned: 0,
      completed: 0,
      pending: 0,
      overdue: 0,
      datedCompleted: 0,
      onTimeCompleted: 0,
      totalCompletionMs: 0,
      timestampedCompleted: 0,
      lastActivityIso: null,
    };

    ds.assigned += 1;
    ps.total += 1;
    es.assigned += 1;

    const actIso = t.completedIsoDate ?? t.updatedIsoDate;
    if (
      isValidIsoDate(actIso) &&
      (!es.lastActivityIso || actIso > es.lastActivityIso)
    ) {
      es.lastActivityIso = actIso;
    }

    if (t.status === 'Completed') {
      totalCompleted += 1;
      ds.completed += 1;
      ps.completed += 1;
      es.completed += 1;

      if (t.completedIsoDate && isValidIsoDate(t.dueDate)) {
        datedCompleted += 1;
        es.datedCompleted += 1;
        if (t.completedIsoDate <= t.dueDate) {
          onTimeCompleted += 1;
          es.onTimeCompleted += 1;
        }
      }

      if (
        t.completedAtMs !== null &&
        t.createdAtMs !== null &&
        t.completedAtMs >= t.createdAtMs
      ) {
        const diffMs = t.completedAtMs - t.createdAtMs;
        totalCompletionMs += diffMs;
        timestampedCompleted += 1;
        es.totalCompletionMs += diffMs;
        es.timestampedCompleted += 1;
      }
    } else {
      totalPending += 1;
      ds.pending += 1;
      ps.pending += 1;
      es.pending += 1;

      if (isValidIsoDate(t.dueDate) && t.dueDate < todayIso) {
        totalOverdue += 1;
        ds.overdue += 1;
        ps.overdue += 1;
        es.overdue += 1;
        overduePriorityCounts.set(
          priorityKey,
          (overduePriorityCounts.get(priorityKey) ?? 0) + 1
        );
      }
    }

    perDept.set(t.departmentId, ds);
    perProject.set(t.projectId, ps);
    perEmployee.set(t.assigneeId, es);
  }

  const totalTasks = cohortTasks.length;
  const completionRate =
    totalTasks > 0
      ? Math.round((totalCompleted / totalTasks) * 1000) / 10
      : null;
  const onTimeRate =
    datedCompleted > 0
      ? Math.round((onTimeCompleted / datedCompleted) * 1000) / 10
      : null;
  const avgCompletionDays =
    timestampedCompleted > 0
      ? Math.round(
          (totalCompletionMs / timestampedCompleted / 86_400_000) * 10
        ) / 10
      : null;
  const deptWorkload =
    activeEmpCount > 0
      ? Math.round((totalTasks / activeEmpCount) * 10) / 10
      : null;

  // Comparison on completed tasks inside selected period vs previous period
  const completedInPeriod = scopedTasksAll.filter(
    (t) =>
      t.status === 'Completed' &&
      t.completedIsoDate !== null &&
      t.completedIsoDate >= dateRange.startDate &&
      t.completedIsoDate <= dateRange.endDate
  ).length;
  const completedInPrev =
    dateRange.comparePreviousPeriod &&
    dateRange.previousStartDate &&
    dateRange.previousEndDate
      ? scopedTasksAll.filter(
          (t) =>
            t.status === 'Completed' &&
            t.completedIsoDate !== null &&
            t.completedIsoDate >= dateRange.previousStartDate! &&
            t.completedIsoDate <= dateRange.previousEndDate!
        ).length
      : null;

  const createdInPeriod = scopedTasksAll.filter(
    (t) =>
      t.createdIsoDate >= dateRange.startDate &&
      t.createdIsoDate <= dateRange.endDate
  ).length;
  const createdInPrev =
    dateRange.comparePreviousPeriod &&
    dateRange.previousStartDate &&
    dateRange.previousEndDate
      ? scopedTasksAll.filter(
          (t) =>
            t.createdIsoDate >= dateRange.previousStartDate! &&
            t.createdIsoDate <= dateRange.previousEndDate!
        ).length
      : null;

  const kpis: Phase3KpiCardDTO[] = [
    {
      id: 'active_projects',
      label: 'Active Projects',
      value: activeProjectsCount,
      unit: 'COUNT',
      formattedValue: formatIntegerCount(activeProjectsCount),
      comparison: null,
      previousFormattedValue: null,
      description: 'Projects currently Active across scoped departments.',
      status: 'AVAILABLE',
      statusNote: `${scopedProjects.length} total scoped`,
    },
    {
      id: 'total_tasks',
      label: 'Total Tasks (Cohort)',
      value: totalTasks,
      unit: 'COUNT',
      formattedValue: formatIntegerCount(totalTasks),
      comparison: computeComparison(createdInPeriod, createdInPrev, true),
      previousFormattedValue:
        createdInPrev !== null ? formatIntegerCount(createdInPrev) : null,
      description: 'Cohort tasks created, completed, or open inside range.',
      status: 'AVAILABLE',
      statusNote: `${createdInPeriod} created in period`,
    },
    {
      id: 'completed_tasks',
      label: 'Completed Tasks',
      value: totalCompleted,
      unit: 'COUNT',
      formattedValue: formatIntegerCount(totalCompleted),
      comparison: computeComparison(completedInPeriod, completedInPrev, true),
      previousFormattedValue:
        completedInPrev !== null ? formatIntegerCount(completedInPrev) : null,
      description: 'Cohort tasks marked Completed.',
      status: 'AVAILABLE',
      statusNote: `${completedInPeriod} completed in period`,
    },
    {
      id: 'pending_tasks',
      label: 'Pending Tasks',
      value: totalPending,
      unit: 'COUNT',
      formattedValue: formatIntegerCount(totalPending),
      comparison: null,
      previousFormattedValue: null,
      description: 'Open backlog (Todo, In Progress, In Review, Blocked).',
      status: 'AVAILABLE',
    },
    {
      id: 'overdue_tasks',
      label: 'Overdue Tasks',
      value: totalOverdue,
      unit: 'COUNT',
      formattedValue: formatIntegerCount(totalOverdue),
      comparison: null,
      previousFormattedValue: null,
      description: 'Pending tasks with dueDate strictly earlier than today.',
      status: 'AVAILABLE',
    },
    {
      id: 'task_completion_rate',
      label: 'Task Completion Rate',
      value: completionRate,
      unit: 'PERCENT',
      formattedValue:
        completionRate !== null
          ? formatPercentValue(completionRate)
          : 'Unavailable',
      comparison: null,
      previousFormattedValue: null,
      description: 'Completed cohort tasks ÷ total cohort tasks.',
      status: completionRate !== null ? 'AVAILABLE' : 'UNAVAILABLE',
    },
    {
      id: 'ontime_completion_rate',
      label: 'On-Time Completion Rate',
      value: onTimeRate,
      unit: 'PERCENT',
      formattedValue:
        onTimeRate !== null ? formatPercentValue(onTimeRate) : 'Unavailable',
      comparison: null,
      previousFormattedValue: null,
      description: 'Completed tasks finished on or before dueDate.',
      status: onTimeRate !== null ? 'AVAILABLE' : 'UNAVAILABLE',
      statusNote:
        datedCompleted > 0 ? `${datedCompleted} dated tasks` : 'No dated completions',
    },
    {
      id: 'avg_task_completion_days',
      label: 'Avg Completion Time',
      value: avgCompletionDays,
      unit: 'COUNT',
      formattedValue:
        avgCompletionDays !== null
          ? `${avgCompletionDays.toFixed(1)}d`
          : 'Unavailable',
      comparison: null,
      previousFormattedValue: null,
      description: 'Mean days from Task.createdAt to Task.completedAt.',
      status: avgCompletionDays !== null ? 'AVAILABLE' : 'UNAVAILABLE',
    },
    {
      id: 'active_employees',
      label: 'Active Employees',
      value: activeEmpCount,
      unit: 'COUNT',
      formattedValue: formatIntegerCount(activeEmpCount),
      comparison: null,
      previousFormattedValue: null,
      description: 'Non-confidential active staff inside scope.',
      status: 'AVAILABLE',
    },
    {
      id: 'department_workload',
      label: 'Avg Workload / Employee',
      value: deptWorkload,
      unit: 'COUNT',
      formattedValue:
        deptWorkload !== null ? `${deptWorkload.toFixed(1)} tasks` : 'Unavailable',
      comparison: null,
      previousFormattedValue: null,
      description: 'Cohort tasks ÷ active scoped employees.',
      status: deptWorkload !== null ? 'AVAILABLE' : 'UNAVAILABLE',
    },
  ];

  // Distributions
  const statusDefs: Array<{
    key: string;
    tone: StatusDistributionItemDTO['tone'];
  }> = [
    { key: 'Completed', tone: 'emerald' },
    { key: 'In Progress', tone: 'indigo' },
    { key: 'In Review', tone: 'amber' },
    { key: 'Todo', tone: 'slate' },
    { key: 'Blocked', tone: 'rose' },
  ];
  const taskStatusDistribution: StatusDistributionItemDTO[] = statusDefs.map(
    (s) => {
      const count = statusCounts.get(s.key) ?? 0;
      return {
        key: s.key,
        label: s.key,
        count,
        percent:
          totalTasks > 0 ? Math.round((count / totalTasks) * 1000) / 10 : 0,
        tone: s.tone,
      };
    }
  );

  const priorityOrder = ['Urgent', 'Critical', 'High', 'Medium', 'Low'];
  const allPriorities = Array.from(priorityCounts.keys()).sort((a, b) => {
    const ia = priorityOrder.indexOf(a);
    const ib = priorityOrder.indexOf(b);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib) || a.localeCompare(b);
  });
  const taskPriorityDistribution: StatusDistributionItemDTO[] =
    allPriorities.map((pr) => {
      const count = priorityCounts.get(pr) ?? 0;
      return {
        key: pr,
        label: pr,
        count,
        percent:
          totalTasks > 0 ? Math.round((count / totalTasks) * 1000) / 10 : 0,
        tone:
          pr === 'Urgent' || pr === 'Critical' || pr === 'High'
            ? 'rose'
            : pr === 'Medium'
              ? 'amber'
              : 'indigo',
      };
    });

  const overdueByPriority: StatusDistributionItemDTO[] = Array.from(
    overduePriorityCounts.entries()
  ).map(([pr, count]) => ({
    key: pr,
    label: pr,
    count,
    percent:
      totalOverdue > 0 ? Math.round((count / totalOverdue) * 1000) / 10 : 0,
    tone: 'rose',
  }));

  // Department Performance & Overdue Breakdown
  const activeEmpByDept = new Map<string, number>();
  for (const e of scopedActiveEmployees) {
    activeEmpByDept.set(
      e.departmentId,
      (activeEmpByDept.get(e.departmentId) ?? 0) + 1
    );
  }

  const departmentRows: DepartmentPerformanceRowDTO[] = departments
    .filter((d) => d.isActive && (!filterDeptId || d.id === filterDeptId))
    .map((d) => {
      const activeEmps = activeEmpByDept.get(d.id) ?? 0;
      const ds = perDept.get(d.id) ?? {
        assigned: 0,
        completed: 0,
        pending: 0,
        overdue: 0,
      };
      return {
        departmentId: d.id,
        departmentName: d.name,
        activeEmployees: activeEmps,
        totalTasks: ds.assigned,
        completedTasks: ds.completed,
        pendingTasks: ds.pending,
        overdueTasks: ds.overdue,
        completionRatePercent:
          ds.assigned > 0
            ? Math.round((ds.completed / ds.assigned) * 1000) / 10
            : null,
        avgTasksPerActiveEmployee:
          activeEmps > 0
            ? Math.round((ds.assigned / activeEmps) * 10) / 10
            : null,
      };
    })
    .sort((a, b) => b.totalTasks - a.totalTasks || b.overdueTasks - a.overdueTasks);

  const overdueByDepartment = departmentRows
    .filter((d) => d.overdueTasks > 0 || d.pendingTasks > 0)
    .map((d) => ({
      departmentId: d.departmentId,
      departmentName: d.departmentName,
      overdueCount: d.overdueTasks,
      pendingCount: d.pendingTasks,
      percentOfOverdue:
        totalOverdue > 0
          ? Math.round((d.overdueTasks / totalOverdue) * 1000) / 10
          : 0,
    }))
    .sort((a, b) => b.overdueCount - a.overdueCount);

  // Task Trends across DAILY / WEEKLY / MONTHLY
  const buckets = buildTrendBuckets(
    dateRange.startDate,
    dateRange.endDate,
    granularity
  );
  const trendMap = new Map<string, OperationsTaskTrendPointDTO>(
    buckets.map((b) => [
      b.bucketKey,
      {
        bucketKey: b.bucketKey,
        bucketLabel: b.bucketLabel,
        createdCount: 0,
        completedCount: 0,
      },
    ])
  );
  for (const t of scopedTasksAll) {
    if (
      t.createdIsoDate >= dateRange.startDate &&
      t.createdIsoDate <= dateRange.endDate
    ) {
      const k = bucketKeyForIso(t.createdIsoDate, granularity);
      const pt = trendMap.get(k);
      if (pt) pt.createdCount += 1;
    }
    if (
      t.completedIsoDate &&
      t.completedIsoDate >= dateRange.startDate &&
      t.completedIsoDate <= dateRange.endDate
    ) {
      const k = bucketKeyForIso(t.completedIsoDate, granularity);
      const pt = trendMap.get(k);
      if (pt) pt.completedCount += 1;
    }
  }

  // Employee Workload Distribution (capacity balancing ONLY, never labeled underperforming)
  const avgPendingAcrossActive =
    activeEmpCount > 0 ? totalPending / activeEmpCount : 0;
  const highWorkloadPendingThreshold = Math.max(
    5,
    Math.ceil(avgPendingAcrossActive * 1.5)
  );

  const employeeWorkloads: OperationsEmployeeWorkloadRowDTO[] =
    scopedActiveEmployees
      .map((emp) => {
        const es = perEmployee.get(emp.id) ?? {
          assigned: 0,
          completed: 0,
          pending: 0,
          overdue: 0,
          datedCompleted: 0,
          onTimeCompleted: 0,
          totalCompletionMs: 0,
          timestampedCompleted: 0,
          lastActivityIso: null,
        };
        return {
          employeeId: emp.id,
          name: emp.name,
          employeeCode: emp.employeeCode,
          roleTitle: emp.roleTitle,
          departmentId: emp.departmentId,
          departmentName: emp.departmentName,
          assignedTasks: es.assigned,
          completedTasks: es.completed,
          pendingTasks: es.pending,
          overdueTasks: es.overdue,
          completionRatePercent:
            es.assigned > 0
              ? Math.round((es.completed / es.assigned) * 1000) / 10
              : null,
          onTimeRatePercent:
            es.datedCompleted > 0
              ? Math.round((es.onTimeCompleted / es.datedCompleted) * 1000) / 10
              : null,
          avgCompletionDays:
            es.timestampedCompleted > 0
              ? Math.round(
                  (es.totalCompletionMs / es.timestampedCompleted / 86_400_000) *
                    10
                ) / 10
              : null,
          shareOfWorkspaceTasksPercent:
            totalTasks > 0
              ? Math.round((es.assigned / totalTasks) * 1000) / 10
              : 0,
          isHighWorkload: es.pending >= highWorkloadPendingThreshold,
          lastActivityIso: es.lastActivityIso,
        };
      })
      .sort(
        (a, b) =>
          b.pendingTasks - a.pendingTasks ||
          b.assignedTasks - a.assignedTasks ||
          a.name.localeCompare(b.name)
      );

  // Project-wise Task Performance
  const projectPerformance: OperationsProjectTaskRowDTO[] = scopedProjects
    .map((p) => {
      const ps = perProject.get(p.id) ?? {
        total: 0,
        completed: 0,
        pending: 0,
        overdue: 0,
      };
      return {
        projectId: p.id,
        projectCode: p.code,
        projectName: p.name,
        departmentName: p.departmentName,
        projectStatus: p.status,
        deadline: p.deadline,
        totalTasks: ps.total,
        completedTasks: ps.completed,
        pendingTasks: ps.pending,
        overdueTasks: ps.overdue,
        completionRatePercent:
          ps.total > 0 ? Math.round((ps.completed / ps.total) * 1000) / 10 : null,
        drilldownHref: canViewProjectsRoute
          ? `/dashboard/projects/${p.id}`
          : null,
      };
    })
    .sort((a, b) => b.overdueTasks - a.overdueTasks || b.pendingTasks - a.pendingTasks);

  // Explainable Operational Bottlenecks
  const bottlenecks: OperationalBottleneckDTO[] = [];

  for (const p of projectPerformance) {
    if (p.overdueTasks > 0) {
      bottlenecks.push({
        id: `proj-overdue-${p.projectId}`,
        category: 'PROJECT_OVERDUE',
        severity: p.overdueTasks >= 3 ? 'HIGH' : 'MEDIUM',
        title: `${p.overdueTasks} overdue task${p.overdueTasks === 1 ? '' : 's'}`,
        entityName: `${p.projectCode} · ${p.projectName}`,
        metricSummary: `${p.overdueTasks} overdue / ${p.pendingTasks} pending`,
        thresholdRule: 'Project has >= 1 open task with dueDate < today',
        href: p.drilldownHref,
      });
    }
    const highPendingRatio =
      p.totalTasks > 0 && p.pendingTasks / p.totalTasks >= 0.6;
    if (p.pendingTasks >= 5 || (p.pendingTasks >= 3 && highPendingRatio)) {
      bottlenecks.push({
        id: `proj-pending-${p.projectId}`,
        category: 'PROJECT_PENDING',
        severity: p.pendingTasks >= 8 ? 'HIGH' : 'MEDIUM',
        title: 'High pending task backlog',
        entityName: `${p.projectCode} · ${p.projectName}`,
        metricSummary: `${p.pendingTasks} of ${p.totalTasks} tasks open`,
        thresholdRule: 'pendingTasks >= 5 or (>= 3 and >= 60% of project cohort)',
        href: p.drilldownHref,
      });
    }
  }

  for (const d of departmentRows) {
    if (
      d.overdueTasks >= 2 ||
      (d.pendingTasks >= 3 && d.pendingTasks > d.completedTasks)
    ) {
      bottlenecks.push({
        id: `dept-backlog-${d.departmentId}`,
        category: 'DEPARTMENT_BACKLOG',
        severity: d.overdueTasks >= 4 ? 'HIGH' : 'MEDIUM',
        title: 'Department backlog pressure',
        entityName: d.departmentName,
        metricSummary: `${d.pendingTasks} pending, ${d.overdueTasks} overdue vs ${d.completedTasks} completed`,
        thresholdRule: 'overdueTasks >= 2 OR (pendingTasks >= 3 and pending > completed)',
        href: null,
      });
    }
  }

  for (const emp of employeeWorkloads) {
    if (emp.isHighWorkload) {
      bottlenecks.push({
        id: `emp-workload-${emp.employeeId}`,
        category: 'EMPLOYEE_WORKLOAD',
        severity: 'INFO',
        title: 'Elevated active workload (capacity balance review)',
        entityName: emp.name,
        metricSummary: `${emp.pendingTasks} pending / ${emp.assignedTasks} assigned tasks`,
        thresholdRule: `pendingTasks >= max(5, 1.5x workspace avg = ${highWorkloadPendingThreshold})`,
        href: null,
      });
    }
  }

  const scopedMilestones = milestones.filter((m) => {
    if (m.status === 'COMPLETED' || m.status === 'CANCELLED') return false;
    if (filterDeptId && m.departmentId !== filterDeptId) return false;
    if (filterProjId && m.projectId !== filterProjId) return false;
    return true;
  });

  for (const m of scopedMilestones) {
    if (!isValidIsoDate(m.plannedCompletionDate)) continue;
    const daysDelta = diffCalendarDays(m.plannedCompletionDate, todayIso);
    if (daysDelta < 0) {
      bottlenecks.push({
        id: `ms-overdue-${m.id}`,
        category: 'MILESTONE_OVERDUE',
        severity: Math.abs(daysDelta) >= 7 ? 'HIGH' : 'MEDIUM',
        title: `Milestone overdue by ${Math.abs(daysDelta)}d`,
        entityName: `${m.projectName} · ${m.name}`,
        metricSummary: `Planned due ${m.plannedCompletionDate}`,
        thresholdRule: 'Incomplete milestone past plannedCompletionDate',
        href: hasFinancePortalAccess ? '/finance/milestones' : null,
      });
    } else if (daysDelta <= 7) {
      bottlenecks.push({
        id: `ms-upcoming-${m.id}`,
        category: 'MILESTONE_APPROACHING',
        severity: 'INFO',
        title:
          daysDelta === 0
            ? 'Milestone due today'
            : `Milestone due in ${daysDelta}d`,
        entityName: `${m.projectName} · ${m.name}`,
        metricSummary: `Due ${m.plannedCompletionDate} (${m.status})`,
        thresholdRule: 'Incomplete milestone due within next 7 days',
        href: hasFinancePortalAccess ? '/finance/milestones' : null,
      });
    }
  }

  const severityRank: Record<OperationalBottleneckDTO['severity'], number> = {
    HIGH: 0,
    MEDIUM: 1,
    INFO: 2,
  };
  bottlenecks.sort((a, b) => severityRank[a.severity] - severityRank[b.severity]);

  // Scoped operational activity timeline
  const recentActivities: OperationalActivityItemDTO[] = activities
    .filter((act) => {
      if (filterDeptId && act.departmentId && act.departmentId !== filterDeptId) {
        return false;
      }
      if (filterProjId && act.projectId && act.projectId !== filterProjId) {
        return false;
      }
      return (
        act.dateIso >= dateRange.startDate && act.dateIso <= dateRange.endDate
      );
    })
    .sort((a, b) => b.timestampIso.localeCompare(a.timestampIso))
    .slice(0, 60)
    .map((act) => ({
      id: act.id,
      source: act.source,
      action: act.action,
      summary: act.summary,
      entityLabel: act.entityLabel,
      actorName: act.actorName,
      timestampIso: act.timestampIso,
      dateIso: act.dateIso,
    }));

  return {
    dateRange,
    granularity,
    generatedAt: new Date().toISOString(),
    todayIso,
    hasFinancePortalAccess,
    hasHrPortalAccess,
    hasEmployeeAnalyticsAccess,
    canExportReports,
    appliedFilters: {
      departmentId: filterDeptId,
      projectId: filterProjId,
    },
    kpis,
    taskStatusDistribution,
    taskPriorityDistribution,
    overdueBreakdown: {
      byPriority: overdueByPriority,
      byDepartment: overdueByDepartment,
    },
    taskTrend: Array.from(trendMap.values()),
    departments: departmentRows,
    employeeWorkloads,
    projectPerformance,
    bottlenecks,
    recentActivities,
    filterOptions: {
      departments: departments
        .filter((d) => d.isActive)
        .map((d) => ({ id: d.id, name: d.name }))
        .sort((a, b) => a.name.localeCompare(b.name)),
      projects: projects
        .map((p) => ({ id: p.id, code: p.code, name: p.name }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    },
  };
}
