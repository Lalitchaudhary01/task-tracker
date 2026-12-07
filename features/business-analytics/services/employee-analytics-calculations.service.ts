import type {
  AnalyticsDateRange,
  DepartmentHeadcountItemDTO,
  DepartmentPerformanceRowDTO,
  EmployeeAnalyticsDTO,
  EmployeeDetailAnalyticsDTO,
  EmployeeProductivityRowDTO,
  Phase3KpiCardDTO,
  StatusDistributionItemDTO,
  TeamHeadcountRowDTO,
} from '../types';
import {
  formatIntegerCount,
  formatIsoMonthLabel,
  formatPercentValue,
} from '../utils';
import { enumerateMonthKeys } from './executive-calculations.service';

export interface RawAnalyticsEmployeeRow {
  id: string;
  name: string;
  employeeCode: string | null;
  roleTitle: string;
  departmentId: string;
  departmentName: string;
  teamId: string | null;
  teamName: string | null;
  employmentType: string;
  status: string; // ACTIVE | INACTIVE
  deletedAt: Date | null;
  offboardedAt: Date | null;
  joinedDate: string;
  createdIsoDate: string;
}

export interface RawAnalyticsDepartmentRow {
  id: string;
  name: string;
  isActive: boolean;
}

export interface RawAnalyticsTeamRow {
  id: string;
  name: string;
  departmentId: string;
  departmentName: string;
  isActive: boolean;
}

export interface RawAnalyticsProjectRow {
  id: string;
  code: string;
  name: string;
  status: string;
  departmentId: string;
  members: Array<{ userId: string; projectRole: string }>;
}

export interface RawAnalyticsTaskRow {
  id: string;
  code: string;
  title: string;
  projectId: string;
  projectName: string;
  departmentId: string;
  assigneeId: string;
  priority: string;
  status: string; // Todo | In Progress | In Review | Completed | Blocked
  dueDate: string;
  createdIsoDate: string;
  createdAtMs: number | null;
  completedIsoDate: string | null;
  completedAtMs: number | null;
  updatedIsoDate: string;
}

export interface RawAnalyticsTaskHistoryRow {
  id: string;
  taskId: string;
  taskCode: string;
  taskTitle: string;
  actorId: string;
  action: string;
  timestamp: string;
  isoDate: string;
}

export const TASK_PRODUCTIVITY_METHODOLOGY_NOTE =
  'Task Productivity Indicator (0–100) reflects task completion ratio (75%), on-time ratio across dated completed tasks (25%, or 100% completion weight when no dated completions exist), minus overdue penalty (up to 20 pts based on overdue/assigned share). Returns null when assignedTasks = 0. Measures task records only — not an employee appraisal rating.';

function isValidIsoDate(val: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(val);
}

/**
 * Pure transparent Task Productivity Indicator computation.
 */
export function computeTaskProductivityIndicator(params: {
  assignedTasks: number;
  completedTasks: number;
  overdueTasks: number;
  datedCompletedTasks: number;
  onTimeCompletedTasks: number;
}): number | null {
  const {
    assignedTasks,
    completedTasks,
    overdueTasks,
    datedCompletedTasks,
    onTimeCompletedTasks,
  } = params;

  if (assignedTasks <= 0) return null;

  const completionRatio = completedTasks / assignedTasks;
  const baseScore =
    datedCompletedTasks > 0
      ? completionRatio * 75 + (onTimeCompletedTasks / datedCompletedTasks) * 25
      : completionRatio * 100;

  const overduePenalty = (overdueTasks / assignedTasks) * 20;
  return Math.max(0, Math.min(100, Math.round(baseScore - overduePenalty)));
}

/**
 * Determines whether a task belongs in the date-scoped cohort while keeping
 * `assignedTasks === completedTasks + pendingTasks`.
 */
function taskInPeriodCohort(
  task: RawAnalyticsTaskRow,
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

export function computeEmployeeAnalytics(params: {
  employees: RawAnalyticsEmployeeRow[];
  departments: RawAnalyticsDepartmentRow[];
  teams: RawAnalyticsTeamRow[];
  projects: RawAnalyticsProjectRow[];
  tasks: RawAnalyticsTaskRow[];
  taskHistories: RawAnalyticsTaskHistoryRow[];
  dateRange: AnalyticsDateRange;
  todayIso: string;
  hasHrPortalAccess: boolean;
  canExportReports: boolean;
  filters?: {
    departmentId?: string | null;
    teamId?: string | null;
  };
}): EmployeeAnalyticsDTO {
  const {
    employees,
    departments,
    teams,
    projects,
    tasks,
    taskHistories,
    dateRange,
    todayIso,
    hasHrPortalAccess,
    canExportReports,
    filters = {},
  } = params;

  const filterDeptId = filters.departmentId || null;
  const filterTeamId = filters.teamId || null;

  const eligibleEmployees = employees.filter((e) => e.deletedAt === null);

  // Overview counts (workspace-wide non-confidential)
  let totalActiveEmployees = 0;
  let totalInactiveEmployees = 0;
  let newEmployeesInPeriod = 0;

  const deptHeadcountMap = new Map<
    string,
    { id: string; name: string; count: number }
  >();
  for (const d of departments) {
    if (d.isActive) {
      deptHeadcountMap.set(d.id, { id: d.id, name: d.name, count: 0 });
    }
  }

  const teamHeadcountMap = new Map<
    string,
    {
      teamId: string;
      teamName: string;
      departmentId: string;
      departmentName: string;
      activeMembers: number;
      assignedTasks: number;
      completedTasks: number;
    }
  >();
  for (const t of teams) {
    if (t.isActive) {
      teamHeadcountMap.set(t.id, {
        teamId: t.id,
        teamName: t.name,
        departmentId: t.departmentId,
        departmentName: t.departmentName,
        activeMembers: 0,
        assignedTasks: 0,
        completedTasks: 0,
      });
    }
  }

  for (const emp of eligibleEmployees) {
    const isActive = emp.status === 'ACTIVE' && emp.offboardedAt === null;
    if (isActive) {
      totalActiveEmployees += 1;
      const dh = deptHeadcountMap.get(emp.departmentId) ?? {
        id: emp.departmentId,
        name: emp.departmentName,
        count: 0,
      };
      dh.count += 1;
      deptHeadcountMap.set(emp.departmentId, dh);

      if (emp.teamId) {
        const th = teamHeadcountMap.get(emp.teamId);
        if (th) th.activeMembers += 1;
      }
    } else {
      totalInactiveEmployees += 1;
    }

    const hireDate = isValidIsoDate(emp.joinedDate)
      ? emp.joinedDate
      : emp.createdIsoDate;
    if (hireDate >= dateRange.startDate && hireDate <= dateRange.endDate) {
      newEmployeesInPeriod += 1;
    }
  }

  const totalStaff = totalActiveEmployees + totalInactiveEmployees;
  const statusDistribution: StatusDistributionItemDTO[] = [
    {
      key: 'ACTIVE',
      label: 'Active Employees',
      count: totalActiveEmployees,
      percent:
        totalStaff > 0
          ? Math.round((totalActiveEmployees / totalStaff) * 1000) / 10
          : 0,
      tone: 'emerald',
    },
    {
      key: 'INACTIVE',
      label: 'Inactive / Offboarded',
      count: totalInactiveEmployees,
      percent:
        totalStaff > 0
          ? Math.round((totalInactiveEmployees / totalStaff) * 1000) / 10
          : 0,
      tone: 'slate',
    },
  ];

  // Scoped employees for Department/Team filters
  const scopedEmployees = eligibleEmployees.filter((emp) => {
    if (filterDeptId && emp.departmentId !== filterDeptId) return false;
    if (filterTeamId && emp.teamId !== filterTeamId) return false;
    return true;
  });
  const scopedEmpSet = new Set(scopedEmployees.map((e) => e.id));
  const empById = new Map(eligibleEmployees.map((e) => [e.id, e]));

  // Project participation by userId
  const userProjectIds = new Map<string, Set<string>>();
  for (const proj of projects) {
    for (const m of proj.members) {
      const s = userProjectIds.get(m.userId) ?? new Set<string>();
      s.add(proj.id);
      userProjectIds.set(m.userId, s);
    }
  }

  // Last task history timestamp by actorId
  const lastActivityMap = new Map<string, string>();
  const bumpActivity = (userId: string, iso: string | null) => {
    if (!iso || !isValidIsoDate(iso)) return;
    const prev = lastActivityMap.get(userId);
    if (!prev || iso > prev) lastActivityMap.set(userId, iso);
  };
  for (const h of taskHistories) {
    bumpActivity(h.actorId, h.isoDate);
  }

  // Cohort Task Aggregation
  const perEmpStats = new Map<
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
    }
  >();

  const perDeptTaskStats = new Map<
    string,
    { assigned: number; completed: number; pending: number; overdue: number }
  >();

  let totalAssigned = 0;
  let totalCompleted = 0;
  let totalPending = 0;
  let totalOverdue = 0;
  let totalDatedCompleted = 0;
  let totalOnTimeCompleted = 0;
  let totalCompletionMsAll = 0;
  let totalTimestampedCompletedAll = 0;

  for (const task of tasks) {
    if (!taskInPeriodCohort(task, dateRange)) continue;
    if (!scopedEmpSet.has(task.assigneeId)) continue;

    const assignee = empById.get(task.assigneeId);
    if (!assignee) continue;

    bumpActivity(task.assigneeId, task.completedIsoDate ?? task.updatedIsoDate);

    // Also include task's project in employee project participation if not a ProjectMember row
    const uProjs = userProjectIds.get(task.assigneeId) ?? new Set<string>();
    uProjs.add(task.projectId);
    userProjectIds.set(task.assigneeId, uProjs);

    const es = perEmpStats.get(task.assigneeId) ?? {
      assigned: 0,
      completed: 0,
      pending: 0,
      overdue: 0,
      datedCompleted: 0,
      onTimeCompleted: 0,
      totalCompletionMs: 0,
      timestampedCompleted: 0,
    };

    const ds = perDeptTaskStats.get(assignee.departmentId) ?? {
      assigned: 0,
      completed: 0,
      pending: 0,
      overdue: 0,
    };

    const th = assignee.teamId ? teamHeadcountMap.get(assignee.teamId) : null;

    es.assigned += 1;
    ds.assigned += 1;
    if (th) th.assignedTasks += 1;
    totalAssigned += 1;

    if (task.status === 'Completed') {
      es.completed += 1;
      ds.completed += 1;
      if (th) th.completedTasks += 1;
      totalCompleted += 1;

      if (task.completedIsoDate && isValidIsoDate(task.dueDate)) {
        es.datedCompleted += 1;
        totalDatedCompleted += 1;
        if (task.completedIsoDate <= task.dueDate) {
          es.onTimeCompleted += 1;
          totalOnTimeCompleted += 1;
        }
      }

      if (
        task.completedAtMs !== null &&
        task.createdAtMs !== null &&
        task.completedAtMs >= task.createdAtMs
      ) {
        const diffMs = task.completedAtMs - task.createdAtMs;
        es.totalCompletionMs += diffMs;
        es.timestampedCompleted += 1;
        totalCompletionMsAll += diffMs;
        totalTimestampedCompletedAll += 1;
      }
    } else {
      es.pending += 1;
      ds.pending += 1;
      totalPending += 1;

      if (isValidIsoDate(task.dueDate) && task.dueDate < todayIso) {
        es.overdue += 1;
        ds.overdue += 1;
        totalOverdue += 1;
      }
    }

    perEmpStats.set(task.assigneeId, es);
    perDeptTaskStats.set(assignee.departmentId, ds);
  }

  const employeeRows: EmployeeProductivityRowDTO[] = scopedEmployees
    .map((emp) => {
      const s = perEmpStats.get(emp.id) ?? {
        assigned: 0,
        completed: 0,
        pending: 0,
        overdue: 0,
        datedCompleted: 0,
        onTimeCompleted: 0,
        totalCompletionMs: 0,
        timestampedCompleted: 0,
      };
      const completionRatePercent =
        s.assigned > 0
          ? Math.round((s.completed / s.assigned) * 1000) / 10
          : null;
      const onTimeCompletionRatePercent =
        s.datedCompleted > 0
          ? Math.round((s.onTimeCompleted / s.datedCompleted) * 1000) / 10
          : null;
      const avgCompletionDays =
        s.timestampedCompleted > 0
          ? Math.round(
              (s.totalCompletionMs / s.timestampedCompleted / 86_400_000) * 10
            ) / 10
          : null;

      return {
        employeeId: emp.id,
        name: emp.name,
        employeeCode: emp.employeeCode,
        roleTitle: emp.roleTitle,
        departmentId: emp.departmentId,
        departmentName: emp.departmentName,
        teamId: emp.teamId,
        teamName: emp.teamName,
        employmentType: emp.employmentType,
        status: emp.status,
        assignedTasks: s.assigned,
        completedTasks: s.completed,
        pendingTasks: s.pending,
        overdueTasks: s.overdue,
        completionRatePercent,
        onTimeCompletionRatePercent,
        avgCompletionDays,
        projectCount: userProjectIds.get(emp.id)?.size ?? 0,
        lastTaskActivityIso: lastActivityMap.get(emp.id) ?? null,
        taskProductivityIndicator: computeTaskProductivityIndicator({
          assignedTasks: s.assigned,
          completedTasks: s.completed,
          overdueTasks: s.overdue,
          datedCompletedTasks: s.datedCompleted,
          onTimeCompletedTasks: s.onTimeCompleted,
        }),
        hrProfileHref: hasHrPortalAccess ? '/hr/employees' : null,
      };
    })
    .sort(
      (a, b) =>
        b.completedTasks - a.completedTasks ||
        b.assignedTasks - a.assignedTasks ||
        a.name.localeCompare(b.name)
    );

  const departmentPerformance: DepartmentPerformanceRowDTO[] = departments
    .filter((d) => d.isActive && (!filterDeptId || d.id === filterDeptId))
    .map((d) => {
      const activeEmpCount = deptHeadcountMap.get(d.id)?.count ?? 0;
      const ts = perDeptTaskStats.get(d.id) ?? {
        assigned: 0,
        completed: 0,
        pending: 0,
        overdue: 0,
      };
      return {
        departmentId: d.id,
        departmentName: d.name,
        activeEmployees: activeEmpCount,
        totalTasks: ts.assigned,
        completedTasks: ts.completed,
        pendingTasks: ts.pending,
        overdueTasks: ts.overdue,
        completionRatePercent:
          ts.assigned > 0
            ? Math.round((ts.completed / ts.assigned) * 1000) / 10
            : null,
        avgTasksPerActiveEmployee:
          activeEmpCount > 0
            ? Math.round((ts.assigned / activeEmpCount) * 10) / 10
            : null,
      };
    })
    .sort((a, b) => b.totalTasks - a.totalTasks || b.activeEmployees - a.activeEmployees);

  const departmentHeadcount: DepartmentHeadcountItemDTO[] = Array.from(
    deptHeadcountMap.values()
  )
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
    .map((d) => ({
      departmentId: d.id,
      departmentName: d.name,
      activeCount: d.count,
      percent:
        totalActiveEmployees > 0
          ? Math.round((d.count / totalActiveEmployees) * 1000) / 10
          : 0,
    }));

  const teamHeadcount: TeamHeadcountRowDTO[] = Array.from(
    teamHeadcountMap.values()
  ).sort(
    (a, b) =>
      b.activeMembers - a.activeMembers ||
      a.teamName.localeCompare(b.teamName)
  );

  const overallCompletionRate =
    totalAssigned > 0
      ? Math.round((totalCompleted / totalAssigned) * 1000) / 10
      : null;
  const overallOnTimeRate =
    totalDatedCompleted > 0
      ? Math.round((totalOnTimeCompleted / totalDatedCompleted) * 1000) / 10
      : null;
  const overallAvgDays =
    totalTimestampedCompletedAll > 0
      ? Math.round(
          (totalCompletionMsAll / totalTimestampedCompletedAll / 86_400_000) *
            10
        ) / 10
      : null;

  const kpis: Phase3KpiCardDTO[] = [
    {
      id: 'active_employees',
      label: 'Active Employees',
      value: totalActiveEmployees,
      unit: 'COUNT',
      formattedValue: formatIntegerCount(totalActiveEmployees),
      comparison: null,
      previousFormattedValue: null,
      description: 'Active non-offboarded staff across workspace departments.',
      status: 'AVAILABLE',
      statusNote: `${newEmployeesInPeriod} added in period`,
    },
    {
      id: 'tasks_assigned',
      label: 'Tasks Assigned',
      value: totalAssigned,
      unit: 'COUNT',
      formattedValue: formatIntegerCount(totalAssigned),
      comparison: null,
      previousFormattedValue: null,
      description: 'Cohort tasks created, completed, or open inside date window.',
      status: 'AVAILABLE',
    },
    {
      id: 'tasks_completed',
      label: 'Tasks Completed',
      value: totalCompleted,
      unit: 'COUNT',
      formattedValue: formatIntegerCount(totalCompleted),
      comparison: null,
      previousFormattedValue: null,
      description: 'Cohort tasks marked Completed.',
      status: 'AVAILABLE',
    },
    {
      id: 'tasks_pending',
      label: 'Tasks Pending',
      value: totalPending,
      unit: 'COUNT',
      formattedValue: formatIntegerCount(totalPending),
      comparison: null,
      previousFormattedValue: null,
      description: 'Open tasks (Todo, In Progress, In Review, Blocked).',
      status: 'AVAILABLE',
    },
    {
      id: 'tasks_overdue',
      label: 'Overdue Tasks',
      value: totalOverdue,
      unit: 'COUNT',
      formattedValue: formatIntegerCount(totalOverdue),
      comparison: null,
      previousFormattedValue: null,
      description: 'Open tasks with dueDate strictly earlier than today.',
      status: 'AVAILABLE',
    },
    {
      id: 'task_completion_rate',
      label: 'Completion Rate',
      value: overallCompletionRate,
      unit: 'PERCENT',
      formattedValue:
        overallCompletionRate !== null
          ? formatPercentValue(overallCompletionRate)
          : 'Unavailable',
      comparison: null,
      previousFormattedValue: null,
      description: 'Completed cohort tasks ÷ total assigned cohort tasks.',
      status: overallCompletionRate !== null ? 'AVAILABLE' : 'UNAVAILABLE',
      statusNote: totalAssigned === 0 ? 'No cohort tasks' : undefined,
    },
    {
      id: 'ontime_completion_rate',
      label: 'On-Time Completion',
      value: overallOnTimeRate,
      unit: 'PERCENT',
      formattedValue:
        overallOnTimeRate !== null
          ? formatPercentValue(overallOnTimeRate)
          : 'Unavailable',
      comparison: null,
      previousFormattedValue: null,
      description:
        'Completed tasks with completedAt <= dueDate (when both dates exist).',
      status: overallOnTimeRate !== null ? 'AVAILABLE' : 'UNAVAILABLE',
      statusNote:
        totalDatedCompleted === 0
          ? 'No dated completed tasks'
          : `${totalDatedCompleted} dated task${totalDatedCompleted === 1 ? '' : 's'}`,
    },
    {
      id: 'avg_completion_days',
      label: 'Avg Completion Time',
      value: overallAvgDays,
      unit: 'COUNT',
      formattedValue:
        overallAvgDays !== null ? `${overallAvgDays.toFixed(1)}d` : 'Unavailable',
      comparison: null,
      previousFormattedValue: null,
      description:
        'Mean elapsed days between Task.createdAt and Task.completedAt.',
      status: overallAvgDays !== null ? 'AVAILABLE' : 'UNAVAILABLE',
      statusNote:
        totalTimestampedCompletedAll === 0
          ? 'Requires completedAt timestamps'
          : `${totalTimestampedCompletedAll} completed task${totalTimestampedCompletedAll === 1 ? '' : 's'}`,
    },
  ];

  return {
    dateRange,
    generatedAt: new Date().toISOString(),
    todayIso,
    hasHrPortalAccess,
    canExportReports,
    appliedFilters: {
      departmentId: filterDeptId,
      teamId: filterTeamId,
    },
    overview: {
      totalActiveEmployees,
      totalInactiveEmployees,
      newEmployeesInPeriod,
      statusDistribution,
      departmentHeadcount,
      teamHeadcount,
    },
    kpis,
    departments: departmentPerformance,
    employees: employeeRows,
    filterOptions: {
      departments: departments
        .filter((d) => d.isActive)
        .map((d) => ({ id: d.id, name: d.name }))
        .sort((a, b) => a.name.localeCompare(b.name)),
      teams: teams
        .filter((t) => t.isActive)
        .map((t) => ({ id: t.id, name: t.name, departmentId: t.departmentId }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    },
    scoringMethodologyNote: TASK_PRODUCTIVITY_METHODOLOGY_NOTE,
  };
}

export function computeEmployeeDetailAnalytics(params: {
  employeeRow: EmployeeProductivityRowDTO;
  projects: RawAnalyticsProjectRow[];
  tasks: RawAnalyticsTaskRow[];
  taskHistories: RawAnalyticsTaskHistoryRow[];
  dateRange: AnalyticsDateRange;
  todayIso: string;
}): EmployeeDetailAnalyticsDTO {
  const {
    employeeRow,
    projects,
    tasks,
    taskHistories,
    dateRange,
    todayIso,
  } = params;

  const empTasks = tasks.filter(
    (t) =>
      t.assigneeId === employeeRow.employeeId &&
      taskInPeriodCohort(t, dateRange)
  );

  // Project assignments + task rollups per project
  const roleByProject = new Map<string, string>();
  for (const proj of projects) {
    const m = proj.members.find((mm) => mm.userId === employeeRow.employeeId);
    if (m) roleByProject.set(proj.id, m.projectRole);
  }

  const projectMap = new Map(projects.map((p) => [p.id, p]));
  const projTaskRollup = new Map<
    string,
    { total: number; completed: number }
  >();
  for (const t of empTasks) {
    const entry = projTaskRollup.get(t.projectId) ?? { total: 0, completed: 0 };
    entry.total += 1;
    if (t.status === 'Completed') entry.completed += 1;
    projTaskRollup.set(t.projectId, entry);
  }

  const participatedProjectIds = new Set<string>([
    ...roleByProject.keys(),
    ...projTaskRollup.keys(),
  ]);

  const assignedProjects = Array.from(participatedProjectIds)
    .map((pid) => {
      const p = projectMap.get(pid);
      if (!p) return null;
      const counts = projTaskRollup.get(pid) ?? { total: 0, completed: 0 };
      return {
        projectId: p.id,
        projectCode: p.code,
        projectName: p.name,
        projectStatus: p.status,
        projectRole: roleByProject.get(pid) ?? 'ASSIGNEE',
        taskCount: counts.total,
        completedCount: counts.completed,
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null)
    .sort((a, b) => b.taskCount - a.taskCount);

  // Monthly assigned vs completed trend across selected range
  const monthKeys = enumerateMonthKeys(dateRange.startDate, dateRange.endDate);
  const trendMap = new Map(
    monthKeys.map((mk) => [
      mk,
      {
        monthKey: mk,
        monthLabel: formatIsoMonthLabel(mk),
        assignedCount: 0,
        completedCount: 0,
      },
    ])
  );

  for (const t of tasks) {
    if (t.assigneeId !== employeeRow.employeeId) continue;
    const assignedBucket = trendMap.get(t.createdIsoDate.slice(0, 7));
    if (assignedBucket) assignedBucket.assignedCount += 1;
    if (t.completedIsoDate) {
      const compBucket = trendMap.get(t.completedIsoDate.slice(0, 7));
      if (compBucket) compBucket.completedCount += 1;
    }
  }

  const recentTasks = [...empTasks]
    .sort((a, b) => b.updatedIsoDate.localeCompare(a.updatedIsoDate))
    .slice(0, 25)
    .map((t) => ({
      taskId: t.id,
      code: t.code,
      title: t.title,
      projectName: t.projectName,
      priority: t.priority,
      status: t.status,
      dueDate: t.dueDate,
      isOverdue:
        t.status !== 'Completed' &&
        isValidIsoDate(t.dueDate) &&
        t.dueDate < todayIso,
      completedIsoDate: t.completedIsoDate,
    }));

  const recentTaskHistory = taskHistories
    .filter((h) => h.actorId === employeeRow.employeeId)
    .slice(0, 25)
    .map((h) => ({
      id: h.id,
      taskCode: h.taskCode,
      taskTitle: h.taskTitle,
      action: h.action,
      timestamp: h.timestamp,
    }));

  return {
    employee: employeeRow,
    assignedProjects,
    completionTrend: Array.from(trendMap.values()),
    recentTasks,
    recentTaskHistory,
  };
}
