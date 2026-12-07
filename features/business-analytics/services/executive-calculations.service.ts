import { parseDecimalToPaise } from '@/features/finance/services/payment-calculation.service';
import type {
  AnalyticsComparison,
  AnalyticsDateRange,
  AnalyticsPortalPermissionKey,
  ClientAcquisitionPointDTO,
  ClientOverviewDTO,
  DepartmentHeadcountItemDTO,
  EmployeeOverviewDTO,
  ExecutiveKpiCardDTO,
  ExecutiveKpiSummaryDTO,
  OperationalAlertDTO,
  ProjectTaskOverviewDTO,
  RevenueTrendDTO,
  RevenueTrendPointDTO,
  StatusDistributionItemDTO,
} from '../types';
import {
  formatIntegerCount,
  formatInrCurrencyPaise,
  formatIsoMonthLabel,
  formatPercentValue,
} from '../utils';

export function decimalToPaiseSafe(value: unknown): number {
  if (value === null || value === undefined) return 0;
  const str = typeof value === 'object' && value !== null && 'toString' in value
    ? String((value as { toString(): string }).toString())
    : String(value);
  try {
    return parseDecimalToPaise(str);
  } catch {
    const parsed = Number(str);
    return Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed * 100) : 0;
  }
}

export function toIsoDateInTimezone(date: Date, timezone = 'Asia/Kolkata'): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(date);
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const d = parts.find((p) => p.type === 'day')?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // Fall back safely to UTC
  }
  return date.toISOString().slice(0, 10);
}

export function enumerateMonthKeys(startDate: string, endDate: string): string[] {
  const [startY, startM] = startDate.split('-').map(Number);
  const [endY, endM] = endDate.split('-').map(Number);
  if (!startY || !startM || !endY || !endM) return [];

  const keys: string[] = [];
  let y = startY;
  let m = startM;
  while (y < endY || (y === endY && m <= endM)) {
    keys.push(`${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
    if (keys.length > 120) break; // Defensive ceiling (10 years)
  }
  return keys;
}

export function addDaysToIsoDate(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

export function computeComparison(
  currentValue: number,
  previousValue: number | null,
  higherIsBetter = true
): AnalyticsComparison | null {
  if (previousValue === null) return null;

  const deltaAbsolute = currentValue - previousValue;
  const deltaPercent =
    previousValue > 0
      ? Math.round(((currentValue - previousValue) / previousValue) * 1000) / 10
      : null;

  const trend: 'UP' | 'DOWN' | 'FLAT' =
    deltaAbsolute > 0 ? 'UP' : deltaAbsolute < 0 ? 'DOWN' : 'FLAT';

  const isPositive =
    trend === 'FLAT'
      ? null
      : higherIsBetter
        ? trend === 'UP'
        : trend === 'DOWN';

  return {
    currentValue,
    previousValue,
    deltaAbsolute,
    deltaPercent,
    trend,
    isPositive,
  };
}

// ==========================================
// NORMALIZED RAW INPUT RECORDS FOR PURE MATH
// ==========================================

export interface RawScheduleRecord {
  id: string;
  status: string; // DRAFT | ACTIVE | PARTIALLY_PAID | COMPLETED | CANCELLED
  totalAmountPaise: number;
  bookedIsoDate: string; // activatedAt ?? createdAt in workspace TZ
}

export interface RawInstallmentRecord {
  id: string;
  paymentScheduleId: string;
  scheduleStatus: string;
  amountPaise: number;
  dueDate: string;
  status: string;
  verifiedManualPaise: number;
  pendingManualPaise: number;
  capturedGatewayPaise: number;
  processedRefundsPaise: number;
}

export interface RawCashEventRecord {
  kind: 'MANUAL_VERIFIED' | 'MANUAL_PENDING' | 'GATEWAY_CAPTURED' | 'REFUND_PROCESSED';
  scheduleStatus: string;
  amountPaise: number;
  occurredIsoDate: string;
}

export interface FinanceComputationResult {
  bookedInPeriodPaise: number;
  prevBookedInPeriodPaise: number | null;
  collectedNetInPeriodPaise: number;
  collectedGrossInPeriodPaise: number;
  refundsProcessedInPeriodPaise: number;
  prevCollectedNetInPeriodPaise: number | null;
  activeSchedulesTotalPaise: number;
  activeSchedulesNetPaidPaise: number;
  collectionRatePercent: number | null;
  outstandingPaise: number;
  overdueInstallmentCount: number;
  overdueInstallmentPaise: number;
  upcomingDueCount: number;
  upcomingDuePaise: number;
  pendingVerificationCount: number;
  pendingVerificationPaise: number;
  monthlyPoints: RevenueTrendPointDTO[];
  collectionStatusBreakdown: StatusDistributionItemDTO[];
}

export function aggregateFinanceMetrics(params: {
  schedules: RawScheduleRecord[];
  installments: RawInstallmentRecord[];
  cashEvents: RawCashEventRecord[];
  dateRange: AnalyticsDateRange;
  todayIso: string;
  upcomingDueDays?: number;
}): FinanceComputationResult {
  const { schedules, installments, cashEvents, dateRange, todayIso } = params;
  const horizonIso = addDaysToIsoDate(todayIso, params.upcomingDueDays ?? 7);
  const { startDate, endDate, comparePreviousPeriod, previousStartDate, previousEndDate } =
    dateRange;

  let bookedInPeriodPaise = 0;
  let prevBookedInPeriodPaise =
    comparePreviousPeriod && previousStartDate && previousEndDate ? 0 : null;
  let activeSchedulesTotalPaise = 0;

  const monthKeys = enumerateMonthKeys(startDate, endDate);
  const monthBuckets = new Map<string, RevenueTrendPointDTO>();
  for (const mk of monthKeys) {
    monthBuckets.set(mk, {
      monthKey: mk,
      monthLabel: formatIsoMonthLabel(mk),
      bookedPaise: 0,
      collectedNetPaise: 0,
      collectedGrossPaise: 0,
      refundsProcessedPaise: 0,
      manualVerifiedPaise: 0,
      gatewayCapturedPaise: 0,
    });
  }

  for (const sch of schedules) {
    if (sch.status === 'DRAFT' || sch.status === 'CANCELLED') continue;
    activeSchedulesTotalPaise += sch.totalAmountPaise;

    if (sch.bookedIsoDate >= startDate && sch.bookedIsoDate <= endDate) {
      bookedInPeriodPaise += sch.totalAmountPaise;
      const bucket = monthBuckets.get(sch.bookedIsoDate.slice(0, 7));
      if (bucket) {
        bucket.bookedPaise += sch.totalAmountPaise;
      }
    }

    if (
      prevBookedInPeriodPaise !== null &&
      previousStartDate &&
      previousEndDate &&
      sch.bookedIsoDate >= previousStartDate &&
      sch.bookedIsoDate <= previousEndDate
    ) {
      prevBookedInPeriodPaise += sch.totalAmountPaise;
    }
  }

  let manualInPeriodPaise = 0;
  let gatewayInPeriodPaise = 0;
  let refundsInPeriodPaise = 0;
  let prevNetCollectedPaise =
    comparePreviousPeriod && previousStartDate && previousEndDate ? 0 : null;
  let pendingVerificationCount = 0;
  let pendingVerificationPaise = 0;

  for (const ev of cashEvents) {
    if (ev.kind === 'MANUAL_PENDING') {
      if (ev.scheduleStatus !== 'CANCELLED') {
        pendingVerificationCount += 1;
        pendingVerificationPaise += ev.amountPaise;
      }
      continue;
    }

    const inCurrent =
      ev.occurredIsoDate >= startDate && ev.occurredIsoDate <= endDate;
    const inPrev =
      prevNetCollectedPaise !== null &&
      previousStartDate &&
      previousEndDate &&
      ev.occurredIsoDate >= previousStartDate &&
      ev.occurredIsoDate <= previousEndDate;

    if (ev.kind === 'MANUAL_VERIFIED') {
      if (inCurrent) {
        manualInPeriodPaise += ev.amountPaise;
        const bucket = monthBuckets.get(ev.occurredIsoDate.slice(0, 7));
        if (bucket) {
          bucket.manualVerifiedPaise += ev.amountPaise;
          bucket.collectedGrossPaise += ev.amountPaise;
          bucket.collectedNetPaise += ev.amountPaise;
        }
      }
      if (inPrev && prevNetCollectedPaise !== null) {
        prevNetCollectedPaise += ev.amountPaise;
      }
    } else if (ev.kind === 'GATEWAY_CAPTURED') {
      if (inCurrent) {
        gatewayInPeriodPaise += ev.amountPaise;
        const bucket = monthBuckets.get(ev.occurredIsoDate.slice(0, 7));
        if (bucket) {
          bucket.gatewayCapturedPaise += ev.amountPaise;
          bucket.collectedGrossPaise += ev.amountPaise;
          bucket.collectedNetPaise += ev.amountPaise;
        }
      }
      if (inPrev && prevNetCollectedPaise !== null) {
        prevNetCollectedPaise += ev.amountPaise;
      }
    } else if (ev.kind === 'REFUND_PROCESSED') {
      if (inCurrent) {
        refundsInPeriodPaise += ev.amountPaise;
        const bucket = monthBuckets.get(ev.occurredIsoDate.slice(0, 7));
        if (bucket) {
          bucket.refundsProcessedPaise += ev.amountPaise;
          bucket.collectedNetPaise -= ev.amountPaise;
        }
      }
      if (inPrev && prevNetCollectedPaise !== null) {
        prevNetCollectedPaise -= ev.amountPaise;
      }
    }
  }

  let outstandingPaise = 0;
  let overdueInstallmentCount = 0;
  let overdueInstallmentPaise = 0;
  let upcomingDueCount = 0;
  let upcomingDuePaise = 0;
  let activeSchedulesNetPaidPaise = 0;

  for (const inst of installments) {
    if (
      inst.scheduleStatus === 'DRAFT' ||
      inst.scheduleStatus === 'CANCELLED' ||
      inst.status === 'CANCELLED'
    ) {
      continue;
    }

    const netPaid = Math.max(
      0,
      inst.verifiedManualPaise + inst.capturedGatewayPaise - inst.processedRefundsPaise
    );
    activeSchedulesNetPaidPaise += Math.min(inst.amountPaise, netPaid);

    const remaining = Math.max(0, inst.amountPaise - netPaid);
    if (remaining > 0) {
      outstandingPaise += remaining;
      if (inst.dueDate < todayIso || inst.status === 'OVERDUE') {
        overdueInstallmentCount += 1;
        overdueInstallmentPaise += remaining;
      } else if (inst.dueDate >= todayIso && inst.dueDate <= horizonIso) {
        upcomingDueCount += 1;
        upcomingDuePaise += remaining;
      }
    }
  }

  const collectedGrossInPeriodPaise = manualInPeriodPaise + gatewayInPeriodPaise;
  const collectedNetInPeriodPaise = Math.max(
    0,
    collectedGrossInPeriodPaise - refundsInPeriodPaise
  );
  if (prevNetCollectedPaise !== null) {
    prevNetCollectedPaise = Math.max(0, prevNetCollectedPaise);
  }

  const collectionRatePercent =
    activeSchedulesTotalPaise > 0
      ? Math.min(
          100,
          Math.round((activeSchedulesNetPaidPaise / activeSchedulesTotalPaise) * 1000) /
            10
        )
      : null;

  const upcomingNonOverduePaise = Math.max(0, outstandingPaise - overdueInstallmentPaise);
  const totalStatusDenominator =
    activeSchedulesNetPaidPaise +
    overdueInstallmentPaise +
    upcomingNonOverduePaise +
    pendingVerificationPaise;

  const pct = (part: number) =>
    totalStatusDenominator > 0
      ? Math.round((part / totalStatusDenominator) * 1000) / 10
      : 0;

  const collectionStatusBreakdown: StatusDistributionItemDTO[] = [
    {
      key: 'collected',
      label: 'Collected (Net)',
      count: activeSchedulesNetPaidPaise > 0 ? 1 : 0,
      amountPaise: activeSchedulesNetPaidPaise,
      percent: pct(activeSchedulesNetPaidPaise),
      tone: 'emerald',
    },
    {
      key: 'due_upcoming',
      label: 'Upcoming / Due',
      count: upcomingDueCount,
      amountPaise: upcomingNonOverduePaise,
      percent: pct(upcomingNonOverduePaise),
      tone: 'indigo',
    },
    {
      key: 'overdue',
      label: 'Overdue Receivables',
      count: overdueInstallmentCount,
      amountPaise: overdueInstallmentPaise,
      percent: pct(overdueInstallmentPaise),
      tone: 'rose',
    },
    {
      key: 'pending_verification',
      label: 'Pending Verification',
      count: pendingVerificationCount,
      amountPaise: pendingVerificationPaise,
      percent: pct(pendingVerificationPaise),
      tone: 'amber',
    },
  ];

  return {
    bookedInPeriodPaise,
    prevBookedInPeriodPaise,
    collectedNetInPeriodPaise,
    collectedGrossInPeriodPaise,
    refundsProcessedInPeriodPaise: refundsInPeriodPaise,
    prevCollectedNetInPeriodPaise: prevNetCollectedPaise,
    activeSchedulesTotalPaise,
    activeSchedulesNetPaidPaise,
    collectionRatePercent,
    outstandingPaise,
    overdueInstallmentCount,
    overdueInstallmentPaise,
    upcomingDueCount,
    upcomingDuePaise,
    pendingVerificationCount,
    pendingVerificationPaise,
    monthlyPoints: Array.from(monthBuckets.values()),
    collectionStatusBreakdown,
  };
}

// ==========================================
// CLIENT METRICS
// ==========================================

export interface RawClientRecord {
  id: string;
  status: string; // ACTIVE | ARCHIVED
  createdIsoDate: string;
}

export interface ClientComputationResult extends ClientOverviewDTO {
  activeAtPeriodEnd: number;
  activeAtPrevEnd: number | null;
  prevNewClientsInPeriod: number | null;
}

export function aggregateClientMetrics(
  clients: RawClientRecord[],
  dateRange: AnalyticsDateRange
): ClientComputationResult {
  const { startDate, endDate, comparePreviousPeriod, previousStartDate, previousEndDate } =
    dateRange;

  let totalActiveClients = 0;
  let archivedClients = 0;
  let newClientsInPeriod = 0;
  let prevNewClientsInPeriod =
    comparePreviousPeriod && previousStartDate && previousEndDate ? 0 : null;
  let activeAtPeriodEnd = 0;
  let activeAtPrevEnd =
    comparePreviousPeriod && previousEndDate ? 0 : null;

  const monthKeys = enumerateMonthKeys(startDate, endDate);
  const newByMonth = new Map<string, number>();
  for (const mk of monthKeys) newByMonth.set(mk, 0);

  let baselineBeforeStart = 0;

  for (const client of clients) {
    if (client.status === 'ARCHIVED') {
      archivedClients += 1;
      continue;
    }

    totalActiveClients += 1;

    if (client.createdIsoDate < startDate) {
      baselineBeforeStart += 1;
    }
    if (client.createdIsoDate <= endDate) {
      activeAtPeriodEnd += 1;
    }
    if (
      activeAtPrevEnd !== null &&
      previousEndDate &&
      client.createdIsoDate <= previousEndDate
    ) {
      activeAtPrevEnd += 1;
    }

    if (client.createdIsoDate >= startDate && client.createdIsoDate <= endDate) {
      newClientsInPeriod += 1;
      const mk = client.createdIsoDate.slice(0, 7);
      if (newByMonth.has(mk)) {
        newByMonth.set(mk, (newByMonth.get(mk) ?? 0) + 1);
      }
    }

    if (
      prevNewClientsInPeriod !== null &&
      previousStartDate &&
      previousEndDate &&
      client.createdIsoDate >= previousStartDate &&
      client.createdIsoDate <= previousEndDate
    ) {
      prevNewClientsInPeriod += 1;
    }
  }

  let runningCumulative = baselineBeforeStart;
  const acquisitionTrend: ClientAcquisitionPointDTO[] = monthKeys.map((mk) => {
    const added = newByMonth.get(mk) ?? 0;
    runningCumulative += added;
    return {
      monthKey: mk,
      monthLabel: formatIsoMonthLabel(mk),
      newClients: added,
      cumulativeActiveClients: runningCumulative,
    };
  });

  return {
    dateRange,
    generatedAt: new Date().toISOString(),
    totalActiveClients,
    archivedClients,
    newClientsInPeriod,
    acquisitionTrend,
    activeAtPeriodEnd,
    activeAtPrevEnd,
    prevNewClientsInPeriod,
  };
}

// ==========================================
// PROJECT, TASK & MILESTONE METRICS
// ==========================================

export interface RawProjectRecord {
  id: string;
  status: string; // Active | Planning | On Hold | Completed
}

export interface RawTaskRecord {
  id: string;
  status: string; // Todo | In Progress | In Review | Completed | Blocked
  dueDate: string;
  completedIsoDate: string | null;
}

export interface RawMilestoneRecord {
  id: string;
  status: string;
  releaseState: string;
  plannedCompletionDate: string | null;
}

export function aggregateProjectTaskMetrics(params: {
  projects: RawProjectRecord[];
  tasks: RawTaskRecord[];
  milestones: RawMilestoneRecord[];
  dateRange: AnalyticsDateRange;
  todayIso: string;
}): ProjectTaskOverviewDTO {
  const { projects, tasks, milestones, dateRange, todayIso } = params;

  let active = 0;
  let planning = 0;
  let onHold = 0;
  let completed = 0;

  for (const proj of projects) {
    if (proj.status === 'Active') active += 1;
    else if (proj.status === 'Planning') planning += 1;
    else if (proj.status === 'On Hold') onHold += 1;
    else if (proj.status === 'Completed') completed += 1;
    else active += 1;
  }

  const projTotal = projects.length;
  const projPct = (count: number) =>
    projTotal > 0 ? Math.round((count / projTotal) * 1000) / 10 : 0;

  let pending = 0;
  let overdue = 0;
  let completedInPeriod = 0;
  let completedTotal = 0;
  let todoCount = 0;
  let inProgressCount = 0;
  let inReviewCount = 0;
  let blockedCount = 0;

  for (const task of tasks) {
    if (task.status === 'Completed') {
      completedTotal += 1;
      if (
        task.completedIsoDate &&
        task.completedIsoDate >= dateRange.startDate &&
        task.completedIsoDate <= dateRange.endDate
      ) {
        completedInPeriod += 1;
      }
      continue;
    }

    pending += 1;
    if (task.status === 'Todo') todoCount += 1;
    else if (task.status === 'In Progress') inProgressCount += 1;
    else if (task.status === 'In Review') inReviewCount += 1;
    else if (task.status === 'Blocked') blockedCount += 1;

    if (task.dueDate && task.dueDate < todayIso) {
      overdue += 1;
    }
  }

  const taskTotal = tasks.length;
  const taskPct = (count: number) =>
    taskTotal > 0 ? Math.round((count / taskTotal) * 1000) / 10 : 0;

  let milestoneDelayed = 0;
  let milestoneCompleted = 0;
  let milestoneBlocked = 0;

  for (const ms of milestones) {
    if (ms.status === 'COMPLETED' || ms.releaseState === 'RELEASED') {
      milestoneCompleted += 1;
      continue;
    }
    if (ms.releaseState === 'BLOCKED' || ms.status === 'ON_HOLD') {
      milestoneBlocked += 1;
    }
    if (
      ms.status !== 'CANCELLED' &&
      ms.plannedCompletionDate &&
      ms.plannedCompletionDate < todayIso
    ) {
      milestoneDelayed += 1;
    }
  }

  return {
    dateRange,
    generatedAt: new Date().toISOString(),
    projects: {
      total: projTotal,
      active,
      planning,
      onHold,
      completed,
      distribution: [
        {
          key: 'Active',
          label: 'Active',
          count: active,
          percent: projPct(active),
          tone: 'indigo',
        },
        {
          key: 'Planning',
          label: 'Planning',
          count: planning,
          percent: projPct(planning),
          tone: 'slate',
        },
        {
          key: 'On Hold',
          label: 'On Hold',
          count: onHold,
          percent: projPct(onHold),
          tone: 'amber',
        },
        {
          key: 'Completed',
          label: 'Completed',
          count: completed,
          percent: projPct(completed),
          tone: 'emerald',
        },
      ],
    },
    tasks: {
      total: taskTotal,
      pending,
      overdue,
      completedInPeriod,
      completedTotal,
      completionRatePercent:
        taskTotal > 0 ? Math.round((completedTotal / taskTotal) * 1000) / 10 : null,
      distribution: [
        {
          key: 'Completed',
          label: 'Completed',
          count: completedTotal,
          percent: taskPct(completedTotal),
          tone: 'emerald',
        },
        {
          key: 'In Progress',
          label: 'In Progress',
          count: inProgressCount,
          percent: taskPct(inProgressCount),
          tone: 'indigo',
        },
        {
          key: 'In Review',
          label: 'In Review',
          count: inReviewCount,
          percent: taskPct(inReviewCount),
          tone: 'amber',
        },
        {
          key: 'Todo',
          label: 'Todo',
          count: todoCount,
          percent: taskPct(todoCount),
          tone: 'slate',
        },
        {
          key: 'Blocked',
          label: 'Blocked',
          count: blockedCount,
          percent: taskPct(blockedCount),
          tone: 'rose',
        },
      ],
    },
    milestones: {
      total: milestones.length,
      delayed: milestoneDelayed,
      completed: milestoneCompleted,
      blocked: milestoneBlocked,
    },
  };
}

// ==========================================
// EMPLOYEE METRICS (NON-CONFIDENTIAL)
// ==========================================

export interface RawEmployeeRecord {
  id: string;
  status: string; // ACTIVE | INACTIVE
  deletedAt: Date | null;
  offboardedAt: Date | null;
  departmentId: string;
  departmentName: string;
}

export function aggregateEmployeeMetrics(params: {
  employees: RawEmployeeRecord[];
  onboardingInProgressCount: number;
  activeOffboardingCount: number;
}): EmployeeOverviewDTO {
  const { employees, onboardingInProgressCount, activeOffboardingCount } = params;

  let totalActiveEmployees = 0;
  let totalInactiveEmployees = 0;
  const deptCounts = new Map<string, { id: string; name: string; count: number }>();

  for (const emp of employees) {
    if (emp.deletedAt !== null) continue;
    const isActive = emp.status === 'ACTIVE' && emp.offboardedAt === null;
    if (isActive) {
      totalActiveEmployees += 1;
      const existing = deptCounts.get(emp.departmentId) ?? {
        id: emp.departmentId,
        name: emp.departmentName || 'Unassigned',
        count: 0,
      };
      existing.count += 1;
      deptCounts.set(emp.departmentId, existing);
    } else {
      totalInactiveEmployees += 1;
    }
  }

  const byDepartment: DepartmentHeadcountItemDTO[] = Array.from(deptCounts.values())
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
    .map((item) => ({
      departmentId: item.id,
      departmentName: item.name,
      activeCount: item.count,
      percent:
        totalActiveEmployees > 0
          ? Math.round((item.count / totalActiveEmployees) * 1000) / 10
          : 0,
    }));

  return {
    generatedAt: new Date().toISOString(),
    totalActiveEmployees,
    totalInactiveEmployees,
    onboardingInProgressCount,
    activeOffboardingCount,
    byDepartment,
  };
}

// ==========================================
// EXECUTIVE KPI CARD BUILDER + ALERT BUILDER
// ==========================================

export interface DomainAccessFlags {
  canReadFinance: boolean;
  canReadCollections: boolean;
  canReadClients: boolean;
  canReadOperations: boolean;
  canReadEmployees: boolean;
  canManageSettings: boolean;
}

export function resolveDomainAccessFlags(
  grantedPermissions: readonly AnalyticsPortalPermissionKey[],
  isMainAdmin: boolean,
  hasFinancePortalAccess = true
): DomainAccessFlags {
  if (isMainAdmin) {
    return {
      canReadFinance: true,
      canReadCollections: true,
      canReadClients: true,
      canReadOperations: true,
      canReadEmployees: true,
      canManageSettings: true,
    };
  }
  const set = new Set(grantedPermissions);
  return {
    canReadFinance:
      hasFinancePortalAccess && set.has('analytics.revenue.view'),
    canReadCollections:
      hasFinancePortalAccess && set.has('analytics.collections.view'),
    canReadClients:
      set.has('analytics.sales.view') ||
      set.has('analytics.service.view') ||
      set.has('analytics.operations.view') ||
      set.has('analytics.revenue.view'),
    canReadOperations:
      set.has('analytics.operations.view') || set.has('analytics.employee.view'),
    canReadEmployees:
      set.has('analytics.employee.view') || set.has('analytics.operations.view'),
    canManageSettings: set.has('analytics.settings.manage'),
  };
}

function restrictedKpiCard(
  id: ExecutiveKpiCardDTO['id'],
  label: string,
  unit: ExecutiveKpiCardDTO['unit'],
  description: string,
  sourceLabel: string,
  requiredPermissionNote: string
): ExecutiveKpiCardDTO {
  return {
    id,
    label,
    value: null,
    unit,
    formattedValue: 'Restricted',
    comparison: null,
    previousFormattedValue: null,
    description,
    sourceLabel,
    status: 'RESTRICTED',
    href: null,
    statusNote: requiredPermissionNote,
  };
}

export function buildExecutiveKpiSummary(params: {
  dateRange: AnalyticsDateRange;
  currency: string;
  access: DomainAccessFlags;
  grantedPermissions: readonly AnalyticsPortalPermissionKey[];
  finance: FinanceComputationResult | null;
  clients: ClientComputationResult | null;
  projectTask: ProjectTaskOverviewDTO | null;
  employees: EmployeeOverviewDTO | null;
}): ExecutiveKpiSummaryDTO {
  const {
    dateRange,
    currency,
    access,
    grantedPermissions,
    finance,
    clients,
    projectTask,
    employees,
  } = params;
  const permSet = new Set(grantedPermissions);
  const financeAccessible = access.canReadFinance || access.canReadCollections;

  const cards: ExecutiveKpiCardDTO[] = [];

  // 1. Total Clients
  if (!access.canReadClients || !clients) {
    cards.push(
      restrictedKpiCard(
        'total_clients',
        'Total Clients',
        'COUNT',
        'Active non-archived client organizations in the workspace.',
        'DriveClient',
        'Requires service, operations, or revenue view permission'
      )
    );
  } else {
    cards.push({
      id: 'total_clients',
      label: 'Total Clients',
      value: clients.totalActiveClients,
      unit: 'COUNT',
      formattedValue: formatIntegerCount(clients.totalActiveClients),
      comparison: computeComparison(
        clients.activeAtPeriodEnd,
        clients.activeAtPrevEnd,
        true
      ),
      previousFormattedValue:
        clients.activeAtPrevEnd !== null
          ? formatIntegerCount(clients.activeAtPrevEnd)
          : null,
      description: 'Active client accounts across the workspace.',
      sourceLabel: 'DriveClient (ACTIVE)',
      status: 'AVAILABLE',
      href: permSet.has('analytics.service.view') ? '/analytics/services' : null,
    });
  }

  // 2. New Clients
  if (!access.canReadClients || !clients) {
    cards.push(
      restrictedKpiCard(
        'new_clients',
        'New Clients',
        'COUNT',
        'Client accounts onboarded during the selected date range.',
        'DriveClient.createdAt',
        'Requires service, operations, or revenue view permission'
      )
    );
  } else {
    cards.push({
      id: 'new_clients',
      label: 'New Clients',
      value: clients.newClientsInPeriod,
      unit: 'COUNT',
      formattedValue: formatIntegerCount(clients.newClientsInPeriod),
      comparison: computeComparison(
        clients.newClientsInPeriod,
        clients.prevNewClientsInPeriod,
        true
      ),
      previousFormattedValue:
        clients.prevNewClientsInPeriod !== null
          ? formatIntegerCount(clients.prevNewClientsInPeriod)
          : null,
      description: 'Active clients created inside the selected window.',
      sourceLabel: 'DriveClient.createdAt',
      status: 'AVAILABLE',
      href: permSet.has('analytics.service.view') ? '/analytics/services' : null,
    });
  }

  // 3. Total Revenue Booked
  if (!access.canReadFinance || !finance) {
    cards.push(
      restrictedKpiCard(
        'revenue_booked',
        'Total Revenue Booked',
        'CURRENCY',
        'Activated non-cancelled payment schedules booked in period.',
        'PaymentSchedule',
        'Requires analytics.revenue.view permission'
      )
    );
  } else {
    cards.push({
      id: 'revenue_booked',
      label: 'Total Revenue Booked',
      value: finance.bookedInPeriodPaise,
      unit: 'CURRENCY',
      formattedValue: formatInrCurrencyPaise(finance.bookedInPeriodPaise, currency),
      comparison: computeComparison(
        finance.bookedInPeriodPaise,
        finance.prevBookedInPeriodPaise,
        true
      ),
      previousFormattedValue:
        finance.prevBookedInPeriodPaise !== null
          ? formatInrCurrencyPaise(finance.prevBookedInPeriodPaise, currency)
          : null,
      description:
        'Non-draft, non-cancelled payment schedules booked in selected period.',
      sourceLabel: 'PaymentSchedule.totalAmount',
      status: 'AVAILABLE',
      href: permSet.has('analytics.revenue.view') ? '/analytics/revenue' : null,
    });
  }

  // 4. Revenue Collected
  if (!financeAccessible || !finance) {
    cards.push(
      restrictedKpiCard(
        'revenue_collected',
        'Revenue Collected',
        'CURRENCY',
        'Net verified manual & captured gateway payments less processed refunds.',
        'ManualPaymentRecord + PaymentTransaction − PaymentRefund',
        'Requires analytics.revenue.view or analytics.collections.view'
      )
    );
  } else {
    cards.push({
      id: 'revenue_collected',
      label: 'Revenue Collected',
      value: finance.collectedNetInPeriodPaise,
      unit: 'CURRENCY',
      formattedValue: formatInrCurrencyPaise(
        finance.collectedNetInPeriodPaise,
        currency
      ),
      comparison: computeComparison(
        finance.collectedNetInPeriodPaise,
        finance.prevCollectedNetInPeriodPaise,
        true
      ),
      previousFormattedValue:
        finance.prevCollectedNetInPeriodPaise !== null
          ? formatInrCurrencyPaise(finance.prevCollectedNetInPeriodPaise, currency)
          : null,
      description:
        'Verified manual receipts + captured Razorpay payments − processed refunds.',
      sourceLabel: 'Finance Receipts Net of Refunds',
      status: 'AVAILABLE',
      href: permSet.has('analytics.revenue.view') ? '/analytics/revenue' : null,
    });
  }

  // 5. Outstanding Payments
  if (!financeAccessible || !finance) {
    cards.push(
      restrictedKpiCard(
        'outstanding_payments',
        'Outstanding Payments',
        'CURRENCY',
        'Remaining unpaid balance on active non-cancelled schedules.',
        'PaymentInstallment − Net Paid',
        'Requires analytics.revenue.view or analytics.collections.view'
      )
    );
  } else {
    cards.push({
      id: 'outstanding_payments',
      label: 'Outstanding Payments',
      value: finance.outstandingPaise,
      unit: 'CURRENCY',
      formattedValue: formatInrCurrencyPaise(finance.outstandingPaise, currency),
      comparison: null,
      previousFormattedValue: null,
      description:
        'Current unpaid installment balance on active non-cancelled schedules.',
      sourceLabel: 'Active PaymentInstallments',
      status: 'AVAILABLE',
      href: permSet.has('analytics.collections.view')
        ? '/analytics/collections'
        : null,
      statusNote: 'Point-in-time balance',
    });
  }

  // 6. Collection Rate
  if (!financeAccessible || !finance) {
    cards.push(
      restrictedKpiCard(
        'collection_rate',
        'Collection Rate',
        'PERCENT',
        'Net lifetime collections realized vs active booked schedules.',
        'Realized Cash ÷ Active Scheduled Total',
        'Requires analytics.revenue.view or analytics.collections.view'
      )
    );
  } else if (finance.collectionRatePercent === null) {
    cards.push({
      id: 'collection_rate',
      label: 'Collection Rate',
      value: null,
      unit: 'PERCENT',
      formattedValue: 'Unavailable',
      comparison: null,
      previousFormattedValue: null,
      description:
        'Realized collection efficiency across active non-cancelled payment schedules.',
      sourceLabel: 'Active PaymentSchedules',
      status: 'UNAVAILABLE',
      href: permSet.has('analytics.collections.view')
        ? '/analytics/collections'
        : null,
      statusNote: 'No active booked schedules yet',
    });
  } else {
    cards.push({
      id: 'collection_rate',
      label: 'Collection Rate',
      value: finance.collectionRatePercent,
      unit: 'PERCENT',
      formattedValue: formatPercentValue(finance.collectionRatePercent),
      comparison: null,
      previousFormattedValue: null,
      description:
        'Lifetime net collected cash divided by total active booked schedules.',
      sourceLabel: 'Active PaymentSchedules',
      status: 'AVAILABLE',
      href: permSet.has('analytics.collections.view')
        ? '/analytics/collections'
        : null,
      statusNote: 'Cumulative realization',
    });
  }

  // 7. Active Projects
  if (!access.canReadOperations || !projectTask) {
    cards.push(
      restrictedKpiCard(
        'active_projects',
        'Active Projects',
        'COUNT',
        'Workspace projects currently in Active execution status.',
        'Project',
        'Requires analytics.operations.view or analytics.employee.view'
      )
    );
  } else {
    cards.push({
      id: 'active_projects',
      label: 'Active Projects',
      value: projectTask.projects.active,
      unit: 'COUNT',
      formattedValue: formatIntegerCount(projectTask.projects.active),
      comparison: null,
      previousFormattedValue: null,
      description: 'Projects scoped to workspace departments currently marked Active.',
      sourceLabel: 'Project (status = Active)',
      status: 'AVAILABLE',
      href: permSet.has('analytics.operations.view') ? '/analytics/operations' : null,
      statusNote: `${projectTask.projects.total} total projects`,
    });
  }

  // 8. Completed Projects
  if (!access.canReadOperations || !projectTask) {
    cards.push(
      restrictedKpiCard(
        'completed_projects',
        'Completed Projects',
        'COUNT',
        'Workspace projects marked Completed.',
        'Project',
        'Requires analytics.operations.view or analytics.employee.view'
      )
    );
  } else {
    cards.push({
      id: 'completed_projects',
      label: 'Completed Projects',
      value: projectTask.projects.completed,
      unit: 'COUNT',
      formattedValue: formatIntegerCount(projectTask.projects.completed),
      comparison: null,
      previousFormattedValue: null,
      description: 'Workspace projects currently in Completed status.',
      sourceLabel: 'Project (status = Completed)',
      status: 'AVAILABLE',
      href: permSet.has('analytics.operations.view') ? '/analytics/operations' : null,
      statusNote: 'Status snapshot (no completion timestamp)',
    });
  }

  // 9. Pending Tasks
  if (!access.canReadOperations || !projectTask) {
    cards.push(
      restrictedKpiCard(
        'pending_tasks',
        'Pending Tasks',
        'COUNT',
        'Open workspace tasks not yet marked Completed.',
        'Task',
        'Requires analytics.operations.view or analytics.employee.view'
      )
    );
  } else {
    cards.push({
      id: 'pending_tasks',
      label: 'Pending Tasks',
      value: projectTask.tasks.pending,
      unit: 'COUNT',
      formattedValue: formatIntegerCount(projectTask.tasks.pending),
      comparison: null,
      previousFormattedValue: null,
      description:
        'Open tasks across Todo, In Progress, In Review, and Blocked states.',
      sourceLabel: 'Task (status != Completed)',
      status: 'AVAILABLE',
      href: permSet.has('analytics.operations.view') ? '/analytics/operations' : null,
    });
  }

  // 10. Overdue Tasks
  if (!access.canReadOperations || !projectTask) {
    cards.push(
      restrictedKpiCard(
        'overdue_tasks',
        'Overdue Tasks',
        'COUNT',
        'Uncompleted tasks whose due date has passed.',
        'Task.dueDate',
        'Requires analytics.operations.view or analytics.employee.view'
      )
    );
  } else {
    cards.push({
      id: 'overdue_tasks',
      label: 'Overdue Tasks',
      value: projectTask.tasks.overdue,
      unit: 'COUNT',
      formattedValue: formatIntegerCount(projectTask.tasks.overdue),
      comparison: null,
      previousFormattedValue: null,
      description: 'Pending tasks with dueDate strictly earlier than today.',
      sourceLabel: 'Task (dueDate < today)',
      status: 'AVAILABLE',
      href: permSet.has('analytics.operations.view') ? '/analytics/operations' : null,
    });
  }

  // 11. Active Employees
  if (!access.canReadEmployees || !employees) {
    cards.push(
      restrictedKpiCard(
        'active_employees',
        'Active Employees',
        'COUNT',
        'Active workspace staff members excluding offboarded/deleted accounts.',
        'User',
        'Requires analytics.employee.view or analytics.operations.view'
      )
    );
  } else {
    cards.push({
      id: 'active_employees',
      label: 'Active Employees',
      value: employees.totalActiveEmployees,
      unit: 'COUNT',
      formattedValue: formatIntegerCount(employees.totalActiveEmployees),
      comparison: null,
      previousFormattedValue: null,
      description: 'Active non-offboarded staff accounts in workspace.',
      sourceLabel: 'User (ACTIVE, non-confidential)',
      status: 'AVAILABLE',
      href: permSet.has('analytics.employee.view') ? '/analytics/employees' : null,
    });
  }

  // 12. Average Revenue per Client
  if (!access.canReadFinance || !access.canReadClients || !finance || !clients) {
    cards.push(
      restrictedKpiCard(
        'avg_revenue_per_client',
        'Avg Revenue / Client',
        'CURRENCY',
        'Net collected revenue in period divided by active client base.',
        'Net Collected ÷ Active Clients',
        'Requires analytics.revenue.view and client access'
      )
    );
  } else if (clients.activeAtPeriodEnd <= 0) {
    cards.push({
      id: 'avg_revenue_per_client',
      label: 'Avg Revenue / Client',
      value: null,
      unit: 'CURRENCY',
      formattedValue: 'Unavailable',
      comparison: null,
      previousFormattedValue: null,
      description:
        'Net revenue collected during period divided by active clients at period end.',
      sourceLabel: 'Finance ÷ DriveClient',
      status: 'UNAVAILABLE',
      href: permSet.has('analytics.revenue.view') ? '/analytics/revenue' : null,
      statusNote: 'No active clients in window',
    });
  } else {
    const arpcPaise = Math.round(
      finance.collectedNetInPeriodPaise / clients.activeAtPeriodEnd
    );
    const prevArpcPaise =
      finance.prevCollectedNetInPeriodPaise !== null &&
      clients.activeAtPrevEnd !== null &&
      clients.activeAtPrevEnd > 0
        ? Math.round(
            finance.prevCollectedNetInPeriodPaise / clients.activeAtPrevEnd
          )
        : null;

    cards.push({
      id: 'avg_revenue_per_client',
      label: 'Avg Revenue / Client',
      value: arpcPaise,
      unit: 'CURRENCY',
      formattedValue: formatInrCurrencyPaise(arpcPaise, currency),
      comparison: computeComparison(arpcPaise, prevArpcPaise, true),
      previousFormattedValue:
        prevArpcPaise !== null
          ? formatInrCurrencyPaise(prevArpcPaise, currency)
          : null,
      description:
        'Net collected revenue in selected range divided by active clients.',
      sourceLabel: 'Net Collected ÷ Active Clients',
      status: 'AVAILABLE',
      href: permSet.has('analytics.revenue.view') ? '/analytics/revenue' : null,
    });
  }

  return {
    dateRange,
    currency,
    generatedAt: new Date().toISOString(),
    cards,
  };
}

export function buildRevenueTrendDTO(
  dateRange: AnalyticsDateRange,
  currency: string,
  finance: FinanceComputationResult
): RevenueTrendDTO {
  return {
    dateRange,
    currency,
    generatedAt: new Date().toISOString(),
    totals: {
      bookedPaise: finance.bookedInPeriodPaise,
      collectedNetPaise: finance.collectedNetInPeriodPaise,
      collectedGrossPaise: finance.collectedGrossInPeriodPaise,
      refundsProcessedPaise: finance.refundsProcessedInPeriodPaise,
      outstandingPaise: finance.outstandingPaise,
    },
    collectionStatusBreakdown: finance.collectionStatusBreakdown,
    points: finance.monthlyPoints,
  };
}

export function buildOperationalAlerts(params: {
  currency: string;
  access: DomainAccessFlags;
  grantedPermissions: readonly AnalyticsPortalPermissionKey[];
  finance: FinanceComputationResult | null;
  projectTask: ProjectTaskOverviewDTO | null;
  unconfiguredIntegrationsCount: number;
  unimplementedDomainsCount: number;
}): OperationalAlertDTO[] {
  const {
    currency,
    access,
    grantedPermissions,
    finance,
    projectTask,
    unconfiguredIntegrationsCount,
    unimplementedDomainsCount,
  } = params;
  const permSet = new Set(grantedPermissions);
  const alerts: OperationalAlertDTO[] = [];

  if (access.canReadOperations && projectTask && projectTask.tasks.overdue > 0) {
    alerts.push({
      id: 'alert-overdue-tasks',
      category: 'OVERDUE_TASKS',
      severity: 'HIGH',
      title: `${projectTask.tasks.overdue} Overdue Task${
        projectTask.tasks.overdue === 1 ? '' : 's'
      }`,
      description:
        'Pending workspace tasks have passed their scheduled dueDate and require follow-up.',
      count: projectTask.tasks.overdue,
      href: permSet.has('analytics.operations.view')
        ? '/analytics/operations'
        : '/dashboard/tasks',
      actionLabel: 'Inspect Operations',
    });
  }

  if (
    (access.canReadFinance || access.canReadCollections) &&
    finance &&
    finance.overdueInstallmentCount > 0
  ) {
    alerts.push({
      id: 'alert-overdue-payments',
      category: 'PENDING_PAYMENTS',
      severity: 'HIGH',
      title: `${finance.overdueInstallmentCount} Overdue Payment Installment${
        finance.overdueInstallmentCount === 1 ? '' : 's'
      }`,
      description:
        'Active client installments remain unpaid past their due date across active schedules.',
      count: finance.overdueInstallmentCount,
      amountDisplay: formatInrCurrencyPaise(finance.overdueInstallmentPaise, currency),
      href: permSet.has('analytics.collections.view')
        ? '/analytics/collections'
        : null,
      actionLabel: permSet.has('analytics.collections.view')
        ? 'Review Collections'
        : null,
    });
  }

  if (
    (access.canReadFinance || access.canReadCollections) &&
    finance &&
    finance.upcomingDueCount > 0
  ) {
    alerts.push({
      id: 'alert-upcoming-dues',
      category: 'UPCOMING_DUES',
      severity: 'MEDIUM',
      title: `${finance.upcomingDueCount} Payment${
        finance.upcomingDueCount === 1 ? '' : 's'
      } Due Within 7 Days`,
      description:
        'Scheduled installments approaching maturity that may need reminder dispatch.',
      count: finance.upcomingDueCount,
      amountDisplay: formatInrCurrencyPaise(finance.upcomingDuePaise, currency),
      href: permSet.has('analytics.collections.view')
        ? '/analytics/collections'
        : null,
      actionLabel: permSet.has('analytics.collections.view')
        ? 'View Due Schedule'
        : null,
    });
  }

  if (
    (access.canReadFinance || access.canReadCollections) &&
    finance &&
    finance.pendingVerificationCount > 0
  ) {
    alerts.push({
      id: 'alert-pending-manual-payments',
      category: 'PENDING_PAYMENTS',
      severity: 'MEDIUM',
      title: `${finance.pendingVerificationCount} Manual Receipt${
        finance.pendingVerificationCount === 1 ? '' : 's'
      } Awaiting Verification`,
      description:
        'Manual payment records pending verification are excluded from Revenue Collected until verified.',
      count: finance.pendingVerificationCount,
      amountDisplay: formatInrCurrencyPaise(finance.pendingVerificationPaise, currency),
      href: permSet.has('analytics.collections.view')
        ? '/analytics/collections'
        : null,
      actionLabel: permSet.has('analytics.collections.view')
        ? 'Open Collections'
        : null,
    });
  }

  if (
    access.canReadOperations &&
    projectTask &&
    projectTask.milestones.delayed > 0
  ) {
    alerts.push({
      id: 'alert-delayed-milestones',
      category: 'DELAYED_MILESTONES',
      severity: 'HIGH',
      title: `${projectTask.milestones.delayed} Delayed Project Milestone${
        projectTask.milestones.delayed === 1 ? '' : 's'
      }`,
      description:
        'Project milestones with plannedCompletionDate before today are still incomplete.',
      count: projectTask.milestones.delayed,
      href: permSet.has('analytics.operations.view')
        ? '/analytics/operations'
        : null,
      actionLabel: 'Check Delivery',
    });
  }

  if (unconfiguredIntegrationsCount > 0 || unimplementedDomainsCount > 0) {
    alerts.push({
      id: 'alert-integration-gaps',
      category: 'INTEGRATION_GAPS',
      severity: 'INFO',
      title: `${unimplementedDomainsCount} Modules Not Implemented • ${unconfiguredIntegrationsCount} Integration${
        unconfiguredIntegrationsCount === 1 ? '' : 's'
      } Unconfigured`,
      description:
        'CRM/Leads, Marketing, Telecaller, Partners, and Government Schemes await dedicated modules; external gateways require env credentials.',
      count: unimplementedDomainsCount + unconfiguredIntegrationsCount,
      href: access.canManageSettings ? '/analytics/settings' : null,
      actionLabel: access.canManageSettings ? 'Open Settings' : null,
    });
  }

  return alerts;
}
