import type {
  AnalyticsDateRange,
  Phase3KpiCardDTO,
  ServiceAnalyticsDTO,
  ServiceClientRowDTO,
  ServiceMilestoneRowDTO,
  ServiceProjectRowDTO,
  ServiceTrendPointDTO,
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

export interface RawServiceProjectRow {
  id: string;
  code: string;
  name: string;
  departmentId: string;
  departmentName: string;
  status: string;
  startDate: string;
  deadline: string;
  createdIsoDate: string;
  updatedIsoDate: string;
}

export interface RawServiceMilestoneRow {
  id: string;
  milestoneReference: string;
  name: string;
  projectId: string;
  projectCode: string;
  projectName: string;
  clientId: string | null;
  clientName: string | null;
  sequenceNumber: number;
  plannedStartDate: string | null;
  plannedCompletionDate: string | null;
  completedDateIso: string | null;
  status: string;
  releaseState: string;
  workCompleted: boolean;
  createdIsoDate: string;
  updatedIsoDate: string;
  installmentRefs: string[];
}

export interface RawServiceTaskRow {
  id: string;
  projectId: string;
  status: string;
  dueDate: string;
  createdIsoDate: string;
  completedIsoDate: string | null;
  updatedIsoDate: string;
}

export interface RawServiceClientRow {
  id: string;
  name: string;
  code: string;
  status: string;
}

function isValidIsoDate(val: string | null | undefined): val is string {
  return Boolean(val && /^\d{4}-\d{2}-\d{2}$/.test(val));
}

function isCompletedMilestone(m: RawServiceMilestoneRow): boolean {
  return m.status === 'COMPLETED';
}

function isCancelledMilestone(m: RawServiceMilestoneRow): boolean {
  return m.status === 'CANCELLED';
}

export function computeServiceDeliveryAnalytics(params: {
  projects: RawServiceProjectRow[];
  milestones: RawServiceMilestoneRow[];
  tasks: RawServiceTaskRow[];
  clients: RawServiceClientRow[];
  clientProjectLinks: Array<{ clientId: string; projectId: string }>;
  clientOutstandingPaise: Record<string, number>;
  milestoneHistories: Array<{ projectId: string; isoDate: string }>;
  dateRange: AnalyticsDateRange;
  todayIso: string;
  currency: string;
  hasFinancePortalAccess: boolean;
  hasDriveClientsAccess: boolean;
  canViewProjectsRoute: boolean;
  canExportReports: boolean;
  filters?: {
    clientId?: string | null;
    departmentId?: string | null;
  };
}): ServiceAnalyticsDTO {
  const {
    projects,
    milestones,
    tasks,
    clients,
    clientProjectLinks,
    clientOutstandingPaise,
    milestoneHistories,
    dateRange,
    todayIso,
    currency,
    hasFinancePortalAccess,
    hasDriveClientsAccess,
    canViewProjectsRoute,
    canExportReports,
    filters = {},
  } = params;

  const filterClientId = filters.clientId || null;
  const filterDeptId = filters.departmentId || null;

  // Build Client <-> Project mapping strictly from real links (Milestones, Schedules, Contracts)
  const clientById = new Map(clients.map((c) => [c.id, c]));
  const projectPrimaryClient = new Map<string, { clientId: string; clientName: string }>();
  const clientToProjects = new Map<string, Set<string>>();

  const registerLink = (clientId: string | null, projectId: string) => {
    if (!clientId) return;
    const c = clientById.get(clientId);
    if (!c) return;
    if (!projectPrimaryClient.has(projectId)) {
      projectPrimaryClient.set(projectId, { clientId: c.id, clientName: c.name });
    }
    const set = clientToProjects.get(c.id) ?? new Set<string>();
    set.add(projectId);
    clientToProjects.set(c.id, set);
  };

  for (const link of clientProjectLinks) {
    registerLink(link.clientId, link.projectId);
  }
  for (const m of milestones) {
    registerLink(m.clientId, m.projectId);
  }

  // Filter projects by department / client if selected
  const scopedProjects = projects.filter((p) => {
    if (filterDeptId && p.departmentId !== filterDeptId) return false;
    if (filterClientId) {
      const linked = clientToProjects.get(filterClientId);
      if (!linked || !linked.has(p.id)) return false;
    }
    return true;
  });
  const scopedProjectSet = new Set(scopedProjects.map((p) => p.id));

  // Scope milestones & tasks to scoped projects
  const scopedMilestones = milestones.filter((m) => {
    if (filterClientId && m.clientId !== filterClientId && !scopedProjectSet.has(m.projectId)) {
      return false;
    }
    return scopedProjectSet.has(m.projectId) || (!filterDeptId && !filterClientId);
  });

  const nonCancelledMilestones = scopedMilestones.filter(
    (m) => !isCancelledMilestone(m)
  );

  // Build latest activity timestamp per project from real records
  const latestActivityByProject = new Map<string, string>();
  const bumpProjectActivity = (projectId: string, iso: string | null | undefined) => {
    if (!isValidIsoDate(iso)) return;
    const prev = latestActivityByProject.get(projectId);
    if (!prev || iso > prev) latestActivityByProject.set(projectId, iso);
  };
  for (const p of scopedProjects) {
    bumpProjectActivity(p.id, p.updatedIsoDate);
  }
  for (const t of tasks) {
    if (!scopedProjectSet.has(t.projectId)) continue;
    bumpProjectActivity(t.projectId, t.completedIsoDate ?? t.updatedIsoDate);
  }
  for (const h of milestoneHistories) {
    if (!scopedProjectSet.has(h.projectId)) continue;
    bumpProjectActivity(h.projectId, h.isoDate);
  }

  // Group task counts by project
  const tasksByProject = new Map<
    string,
    { total: number; completed: number; pending: number; overdue: number }
  >();
  for (const t of tasks) {
    if (!scopedProjectSet.has(t.projectId)) continue;
    const entry = tasksByProject.get(t.projectId) ?? {
      total: 0,
      completed: 0,
      pending: 0,
      overdue: 0,
    };
    entry.total += 1;
    if (t.status === 'Completed') {
      entry.completed += 1;
    } else {
      entry.pending += 1;
      if (isValidIsoDate(t.dueDate) && t.dueDate < todayIso) {
        entry.overdue += 1;
      }
    }
    tasksByProject.set(t.projectId, entry);
  }

  // Build milestone DTOs
  const upcomingCutoffIso = addDaysToIsoDate(todayIso, 14);
  const milestoneRows: ServiceMilestoneRowDTO[] = scopedMilestones.map((m) => {
    const completed = isCompletedMilestone(m);
    const cancelled = isCancelledMilestone(m);
    const hasPlannedDue = isValidIsoDate(m.plannedCompletionDate);
    const isOverdue = Boolean(
      !completed && !cancelled && hasPlannedDue && m.plannedCompletionDate! < todayIso
    );
    const isUpcoming = Boolean(
      !completed &&
        !cancelled &&
        hasPlannedDue &&
        m.plannedCompletionDate! >= todayIso &&
        m.plannedCompletionDate! <= upcomingCutoffIso
    );

    let delayDays: number | null = null;
    if (isOverdue && m.plannedCompletionDate) {
      delayDays = Math.max(1, diffCalendarDays(todayIso, m.plannedCompletionDate));
    } else if (
      completed &&
      hasPlannedDue &&
      isValidIsoDate(m.completedDateIso) &&
      m.completedDateIso > m.plannedCompletionDate!
    ) {
      delayDays = diffCalendarDays(m.completedDateIso, m.plannedCompletionDate!);
    }

    const clientLink = m.clientId
      ? { id: m.clientId, name: m.clientName ?? clientById.get(m.clientId)?.name ?? null }
      : projectPrimaryClient.get(m.projectId)
        ? {
            id: projectPrimaryClient.get(m.projectId)!.clientId,
            name: projectPrimaryClient.get(m.projectId)!.clientName,
          }
        : null;

    return {
      milestoneId: m.id,
      milestoneReference: m.milestoneReference,
      name: m.name,
      projectId: m.projectId,
      projectCode: m.projectCode,
      projectName: m.projectName,
      clientId: clientLink?.id ?? null,
      clientName: clientLink?.name ?? null,
      sequenceNumber: m.sequenceNumber,
      plannedStartDate: m.plannedStartDate,
      plannedCompletionDate: m.plannedCompletionDate,
      completedDateIso: m.completedDateIso,
      status: m.status,
      releaseState: m.releaseState,
      workCompleted: m.workCompleted,
      isOverdue,
      isUpcoming,
      delayDays,
      associatedInstallmentCount: m.installmentRefs.length,
      // Strict Finance confidentiality: installment references are never exposed without Finance access
      associatedInstallmentRef:
        hasFinancePortalAccess && m.installmentRefs.length > 0
          ? m.installmentRefs.join(', ')
          : null,
      drilldownHref: hasFinancePortalAccess
        ? `/finance/milestones`
        : canViewProjectsRoute
          ? `/dashboard/projects/${m.projectId}`
          : null,
    };
  });

  // Group non-cancelled milestones by project
  const msByProject = new Map<
    string,
    { total: number; completed: number; pending: number; overdue: number; maxDelayDays: number }
  >();
  for (const mr of milestoneRows) {
    if (mr.status === 'CANCELLED') continue;
    const entry = msByProject.get(mr.projectId) ?? {
      total: 0,
      completed: 0,
      pending: 0,
      overdue: 0,
      maxDelayDays: 0,
    };
    entry.total += 1;
    if (mr.status === 'COMPLETED') {
      entry.completed += 1;
    } else {
      entry.pending += 1;
      if (mr.isOverdue) {
        entry.overdue += 1;
        if (mr.delayDays && mr.delayDays > entry.maxDelayDays) {
          entry.maxDelayDays = mr.delayDays;
        }
      }
    }
    msByProject.set(mr.projectId, entry);
  }

  // Build Project Delivery rows
  const projectRows: ServiceProjectRowDTO[] = scopedProjects.map((p) => {
    const ms = msByProject.get(p.id) ?? {
      total: 0,
      completed: 0,
      pending: 0,
      overdue: 0,
      maxDelayDays: 0,
    };
    const ts = tasksByProject.get(p.id) ?? {
      total: 0,
      completed: 0,
      pending: 0,
      overdue: 0,
    };
    const deadlinePassed =
      p.status !== 'Completed' &&
      isValidIsoDate(p.deadline) &&
      p.deadline < todayIso;
    const deadlineDelay = deadlinePassed
      ? Math.max(1, diffCalendarDays(todayIso, p.deadline))
      : 0;
    const isDelayed = deadlinePassed || ms.overdue > 0;
    const delayDays = isDelayed ? Math.max(deadlineDelay, ms.maxDelayDays) || null : null;
    const delayReason = deadlinePassed
      ? `Deadline passed (${deadlineDelay}d overdue)`
      : ms.overdue > 0
        ? `${ms.overdue} overdue milestone${ms.overdue === 1 ? '' : 's'}`
        : null;

    const cInfo = projectPrimaryClient.get(p.id) ?? null;

    return {
      projectId: p.id,
      projectCode: p.code,
      projectName: p.name,
      departmentId: p.departmentId,
      departmentName: p.departmentName,
      clientId: cInfo?.clientId ?? null,
      clientName: cInfo?.clientName ?? null,
      status: p.status,
      startDate: p.startDate,
      deadline: p.deadline,
      isDelayed,
      delayDays,
      delayReason,
      totalMilestones: ms.total,
      completedMilestones: ms.completed,
      pendingMilestones: ms.pending,
      overdueMilestones: ms.overdue,
      milestoneProgressPercent:
        ms.total > 0 ? Math.round((ms.completed / ms.total) * 1000) / 10 : null,
      totalTasks: ts.total,
      completedTasks: ts.completed,
      pendingTasks: ts.pending,
      overdueTasks: ts.overdue,
      taskCompletionPercent:
        ts.total > 0 ? Math.round((ts.completed / ts.total) * 1000) / 10 : null,
      latestActivityIso: latestActivityByProject.get(p.id) ?? null,
      drilldownHref: canViewProjectsRoute ? `/dashboard/projects/${p.id}` : null,
    };
  });

  // Sort projects: delayed/active first, then alphabetical
  projectRows.sort(
    (a, b) =>
      Number(b.isDelayed) - Number(a.isDelayed) ||
      (b.delayDays ?? 0) - (a.delayDays ?? 0) ||
      a.projectName.localeCompare(b.projectName)
  );

  // Overview KPI counts
  const activeProjectsCount = projectRows.filter((p) => p.status === 'Active').length;
  const completedProjectsCount = projectRows.filter((p) => p.status === 'Completed').length;
  const onHoldProjectsCount = projectRows.filter((p) => p.status === 'On Hold').length;
  const delayedProjects = projectRows.filter((p) => p.isDelayed);

  const totalMilestones = nonCancelledMilestones.length;
  const completedMilestones = nonCancelledMilestones.filter((m) =>
    isCompletedMilestone(m)
  ).length;
  const pendingMilestones = totalMilestones - completedMilestones;
  const overdueMilestonesCount = milestoneRows.filter((m) => m.isOverdue).length;
  const milestoneCompletionRate =
    totalMilestones > 0
      ? Math.round((completedMilestones / totalMilestones) * 1000) / 10
      : null;

  // Period comparison for milestones completed inside selected range vs previous range
  const completedInPeriod = nonCancelledMilestones.filter(
    (m) =>
      isCompletedMilestone(m) &&
      isValidIsoDate(m.completedDateIso) &&
      m.completedDateIso >= dateRange.startDate &&
      m.completedDateIso <= dateRange.endDate
  ).length;
  const completedInPrevPeriod =
    dateRange.comparePreviousPeriod &&
    dateRange.previousStartDate &&
    dateRange.previousEndDate
      ? nonCancelledMilestones.filter(
          (m) =>
            isCompletedMilestone(m) &&
            isValidIsoDate(m.completedDateIso) &&
            m.completedDateIso >= dateRange.previousStartDate! &&
            m.completedDateIso <= dateRange.previousEndDate!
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
      description: 'Projects currently in Active delivery status.',
      status: 'AVAILABLE',
      statusNote: `${projectRows.length} total projects`,
    },
    {
      id: 'completed_projects',
      label: 'Completed Projects',
      value: completedProjectsCount,
      unit: 'COUNT',
      formattedValue: formatIntegerCount(completedProjectsCount),
      comparison: null,
      previousFormattedValue: null,
      description: 'Projects marked Completed across scoped departments.',
      status: 'AVAILABLE',
    },
    {
      id: 'on_hold_projects',
      label: 'Projects On Hold',
      value: onHoldProjectsCount,
      unit: 'COUNT',
      formattedValue: formatIntegerCount(onHoldProjectsCount),
      comparison: null,
      previousFormattedValue: null,
      description: 'Projects paused or awaiting client/internal unblock.',
      status: 'AVAILABLE',
    },
    {
      id: 'delayed_projects',
      label: 'Delayed Projects',
      value: delayedProjects.length,
      unit: 'COUNT',
      formattedValue: formatIntegerCount(delayedProjects.length),
      comparison: null,
      previousFormattedValue: null,
      description:
        'Non-completed projects past deadline or carrying overdue milestones.',
      status: 'AVAILABLE',
    },
    {
      id: 'total_milestones',
      label: 'Total Milestones',
      value: totalMilestones,
      unit: 'COUNT',
      formattedValue: formatIntegerCount(totalMilestones),
      comparison: null,
      previousFormattedValue: null,
      description: 'Active non-cancelled ProjectMilestone deliverables.',
      status: 'AVAILABLE',
    },
    {
      id: 'completed_milestones',
      label: 'Completed Milestones',
      value: completedMilestones,
      unit: 'COUNT',
      formattedValue: formatIntegerCount(completedMilestones),
      comparison: computeComparison(completedInPeriod, completedInPrevPeriod, true),
      previousFormattedValue:
        completedInPrevPeriod !== null
          ? formatIntegerCount(completedInPrevPeriod)
          : null,
      description: `Cumulative completed (${completedInPeriod} completed inside selected date window).`,
      status: 'AVAILABLE',
      statusNote: `${completedInPeriod} in period`,
    },
    {
      id: 'pending_milestones',
      label: 'Pending Milestones',
      value: pendingMilestones,
      unit: 'COUNT',
      formattedValue: formatIntegerCount(pendingMilestones),
      comparison: null,
      previousFormattedValue: null,
      description: 'Open non-cancelled milestones awaiting completion.',
      status: 'AVAILABLE',
    },
    {
      id: 'overdue_milestones',
      label: 'Overdue Milestones',
      value: overdueMilestonesCount,
      unit: 'COUNT',
      formattedValue: formatIntegerCount(overdueMilestonesCount),
      comparison: null,
      previousFormattedValue: null,
      description: 'Pending milestones past plannedCompletionDate.',
      status: 'AVAILABLE',
    },
    {
      id: 'milestone_completion_rate',
      label: 'Milestone Completion Rate',
      value: milestoneCompletionRate,
      unit: 'PERCENT',
      formattedValue:
        milestoneCompletionRate !== null
          ? formatPercentValue(milestoneCompletionRate)
          : 'Unavailable',
      comparison: null,
      previousFormattedValue: null,
      description: 'Completed milestones ÷ total non-cancelled milestones.',
      status: milestoneCompletionRate !== null ? 'AVAILABLE' : 'UNAVAILABLE',
      statusNote: totalMilestones === 0 ? 'No active milestones' : undefined,
    },
    {
      id: 'avg_project_completion_time',
      label: 'Avg Project Completion Time',
      value: null,
      unit: 'COUNT',
      formattedValue: 'Unavailable',
      comparison: null,
      previousFormattedValue: null,
      description:
        'Project model does not store a verified completedAt timestamp (only mutable updatedAt).',
      status: 'UNAVAILABLE',
      statusNote: 'Missing Project.completedAt',
    },
  ];

  // Project Status Distribution
  const projStatusGroups: Array<{
    key: string;
    label: string;
    tone: StatusDistributionItemDTO['tone'];
  }> = [
    { key: 'Active', label: 'Active', tone: 'indigo' },
    { key: 'Planning', label: 'Planning', tone: 'amber' },
    { key: 'On Hold', label: 'On Hold', tone: 'rose' },
    { key: 'Completed', label: 'Completed', tone: 'emerald' },
  ];
  const projectStatusDistribution: StatusDistributionItemDTO[] = projStatusGroups.map(
    (g) => {
      const count = projectRows.filter((p) => p.status === g.key).length;
      return {
        key: g.key,
        label: g.label,
        count,
        percent:
          projectRows.length > 0
            ? Math.round((count / projectRows.length) * 1000) / 10
            : 0,
        tone: g.tone,
      };
    }
  );

  // Milestone Status Distribution
  const msBuckets: Array<{
    key: string;
    label: string;
    match: (m: RawServiceMilestoneRow) => boolean;
    tone: StatusDistributionItemDTO['tone'];
  }> = [
    {
      key: 'COMPLETED',
      label: 'Completed',
      match: (m) => m.status === 'COMPLETED',
      tone: 'emerald',
    },
    {
      key: 'IN_PROGRESS',
      label: 'In Progress / Ready',
      match: (m) =>
        m.status === 'IN_PROGRESS' ||
        m.status === 'PAYMENT_CLEARED' ||
        m.status === 'READY_FOR_RELEASE',
      tone: 'indigo',
    },
    {
      key: 'PAYMENT_PENDING',
      label: 'Payment Pending',
      match: (m) => m.status === 'PAYMENT_PENDING',
      tone: 'amber',
    },
    {
      key: 'NOT_STARTED',
      label: 'Not Started',
      match: (m) => m.status === 'NOT_STARTED',
      tone: 'slate',
    },
    {
      key: 'ON_HOLD',
      label: 'On Hold',
      match: (m) => m.status === 'ON_HOLD',
      tone: 'rose',
    },
  ];
  const milestoneStatusDistribution: StatusDistributionItemDTO[] = msBuckets.map(
    (b) => {
      const count = nonCancelledMilestones.filter(b.match).length;
      return {
        key: b.key,
        label: b.label,
        count,
        percent:
          totalMilestones > 0
            ? Math.round((count / totalMilestones) * 1000) / 10
            : 0,
        tone: b.tone,
      };
    }
  );

  // Monthly Delivery Trend inside [startDate, endDate]
  const monthKeys = enumerateMonthKeys(dateRange.startDate, dateRange.endDate);
  const trendMap = new Map<string, ServiceTrendPointDTO>(
    monthKeys.map((mk) => [
      mk,
      {
        monthKey: mk,
        monthLabel: formatIsoMonthLabel(mk),
        projectsCreated: 0,
        milestonesPlannedDue: 0,
        milestonesCompleted: 0,
      },
    ])
  );

  for (const p of scopedProjects) {
    if (
      p.createdIsoDate >= dateRange.startDate &&
      p.createdIsoDate <= dateRange.endDate
    ) {
      const pt = trendMap.get(p.createdIsoDate.slice(0, 7));
      if (pt) pt.projectsCreated += 1;
    }
  }
  for (const m of nonCancelledMilestones) {
    if (
      isValidIsoDate(m.plannedCompletionDate) &&
      m.plannedCompletionDate >= dateRange.startDate &&
      m.plannedCompletionDate <= dateRange.endDate
    ) {
      const pt = trendMap.get(m.plannedCompletionDate.slice(0, 7));
      if (pt) pt.milestonesPlannedDue += 1;
    }
    if (
      isCompletedMilestone(m) &&
      isValidIsoDate(m.completedDateIso) &&
      m.completedDateIso >= dateRange.startDate &&
      m.completedDateIso <= dateRange.endDate
    ) {
      const pt = trendMap.get(m.completedDateIso.slice(0, 7));
      if (pt) pt.milestonesCompleted += 1;
    }
  }

  // Client Service Overview
  const projectMap = new Map(projectRows.map((p) => [p.projectId, p]));
  const clientRows: ServiceClientRowDTO[] = clients
    .filter((c) => c.status !== 'ARCHIVED' && (!filterClientId || c.id === filterClientId))
    .map((c) => {
      const pids = Array.from(clientToProjects.get(c.id) ?? []).filter((pid) =>
        projectMap.has(pid)
      );
      let activeProjects = 0;
      let completedProjects = 0;
      let otherProjects = 0;
      let latestActivity: string | null = null;

      for (const pid of pids) {
        const pr = projectMap.get(pid);
        if (!pr) continue;
        if (pr.status === 'Active') activeProjects += 1;
        else if (pr.status === 'Completed') completedProjects += 1;
        else otherProjects += 1;

        if (
          pr.latestActivityIso &&
          (!latestActivity || pr.latestActivityIso > latestActivity)
        ) {
          latestActivity = pr.latestActivityIso;
        }
      }

      const clientMilestones = milestoneRows.filter(
        (m) =>
          m.status !== 'CANCELLED' &&
          (m.clientId === c.id || (m.clientId === null && pids.includes(m.projectId)))
      );
      const completedMs = clientMilestones.filter(
        (m) => m.status === 'COMPLETED'
      ).length;
      const overdueMs = clientMilestones.filter((m) => m.isOverdue).length;

      return {
        clientId: c.id,
        clientName: c.name,
        clientCode: c.code,
        clientStatus: c.status,
        activeProjects,
        completedProjects,
        otherProjects,
        totalMilestones: clientMilestones.length,
        completedMilestones: completedMs,
        pendingMilestones: clientMilestones.length - completedMs,
        overdueMilestones: overdueMs,
        // Confidential Finance balance strictly omitted unless caller has Finance access
        outstandingPaise: hasFinancePortalAccess
          ? clientOutstandingPaise[c.id] ?? 0
          : null,
        latestProjectActivityIso: latestActivity,
        drilldownHref: hasFinancePortalAccess
          ? `/finance/schedules?clientId=${encodeURIComponent(c.id)}`
          : hasDriveClientsAccess
            ? '/admin/drive-management/clients'
            : null,
      };
    })
    .sort(
      (a, b) =>
        b.activeProjects +
        b.totalMilestones -
        (a.activeProjects + a.totalMilestones) ||
        a.clientName.localeCompare(b.clientName)
    );

  const upcomingMilestones = milestoneRows
    .filter((m) => m.isUpcoming || m.isOverdue)
    .sort((a, b) =>
      (a.plannedCompletionDate ?? '9999-99-99').localeCompare(
        b.plannedCompletionDate ?? '9999-99-99'
      )
    );

  return {
    dateRange,
    currency,
    generatedAt: new Date().toISOString(),
    todayIso,
    hasFinancePortalAccess,
    hasDriveClientsAccess,
    canExportReports,
    kpis,
    projectStatusDistribution,
    milestoneStatusDistribution,
    monthlyTrend: Array.from(trendMap.values()),
    projects: projectRows,
    delayedProjects,
    milestones: milestoneRows,
    upcomingMilestones,
    clients: clientRows,
    unavailableCapabilities: [
      {
        capability: 'ServiceCase & Ticket Turnaround',
        reason: 'Not Available — Dedicated ServiceCase module not implemented',
        missingSource: 'ServiceCase / CaseStatus / CaseResolution prisma models',
      },
      {
        capability: 'SLA Target & Breach Tracking',
        reason: 'Not Available — SLA policy & breach clock engine not implemented',
        missingSource: 'ServiceSlaPolicy / SlaBreachEvent prisma models',
      },
      {
        capability: 'Escalations & Customer Satisfaction (CSAT)',
        reason: 'Not Available — Escalation & CSAT survey tables not implemented',
        missingSource: 'ServiceEscalation / ClientCsatFeedback prisma models',
      },
      {
        capability: 'Government Schemes & Compliance Filings',
        reason: 'Not Available — Government Schemes tracker not implemented',
        missingSource: 'GovernmentScheme / StatutoryFiling prisma models',
      },
    ],
  };
}
