import { measurePerf } from '@/lib/perf';
import { prisma } from '@/lib/prisma';
import { AuthError } from '@/lib/rbac';
import type {
  AnalyticsDateRange,
  AnalyticsPortalContextDTO,
  ClientOverviewDTO,
  EmployeeOverviewDTO,
  ExecutiveDashboardBundleDTO,
  ExecutiveKpiSummaryDTO,
  OperationalAlertsDTO,
  ProjectTaskOverviewDTO,
  RevenueTrendDTO,
} from '../types';
import {
  ANALYTICS_DATA_SOURCE_CATALOG,
  summarizeDataSourceStatuses,
} from './analytics-data-source.service';
import {
  loadAnalyticsOverviewFoundation,
  resolveAnalyticsWorkspaceDefaults,
  type AnalyticsWorkspaceDefaults,
} from './analytics-workspace.service';
import { checkUserFinancePortalAccess } from './revenue-collections-dataset.service';
import {
  aggregateClientMetrics,
  aggregateEmployeeMetrics,
  aggregateFinanceMetrics,
  aggregateProjectTaskMetrics,
  buildExecutiveKpiSummary,
  buildOperationalAlerts,
  buildRevenueTrendDTO,
  decimalToPaiseSafe,
  resolveDomainAccessFlags,
  toIsoDateInTimezone,
  type RawCashEventRecord,
  type RawInstallmentRecord,
  type RawScheduleRecord,
} from './executive-calculations.service';

async function fetchFinanceMetricsForWorkspace(
  workspaceId: string,
  timezone: string,
  dateRange: AnalyticsDateRange,
  upcomingDueDays = 7
) {
  const todayIso = toIsoDateInTimezone(new Date(), timezone);

  const [schedules, installments, manualPayments, gatewayTxs, refunds] =
    await Promise.all([
      prisma.paymentSchedule.findMany({
        where: { workspaceId },
        select: {
          id: true,
          status: true,
          totalAmount: true,
          activatedAt: true,
          createdAt: true,
        },
      }),
      prisma.paymentInstallment.findMany({
        where: { workspaceId },
        select: {
          id: true,
          paymentScheduleId: true,
          amount: true,
          dueDate: true,
          status: true,
          paymentSchedule: {
            select: { status: true },
          },
        },
      }),
      prisma.manualPaymentRecord.findMany({
        where: {
          workspaceId,
          verificationStatus: { in: ['VERIFIED', 'PENDING_VERIFICATION'] },
        },
        select: {
          paymentInstallmentId: true,
          amount: true,
          paymentDate: true,
          verificationStatus: true,
          paymentSchedule: { select: { status: true } },
        },
      }),
      prisma.paymentTransaction.findMany({
        where: {
          workspaceId,
          gatewayStatus: 'CAPTURED',
        },
        select: {
          paymentInstallmentId: true,
          amount: true,
          capturedAt: true,
          createdAt: true,
          paymentSchedule: { select: { status: true } },
        },
      }),
      prisma.paymentRefund.findMany({
        where: {
          workspaceId,
          status: 'PROCESSED',
        },
        select: {
          paymentInstallmentId: true,
          amount: true,
          processedAt: true,
          approvedAt: true,
          createdAt: true,
          paymentSchedule: { select: { status: true } },
        },
      }),
    ]);

  const rawSchedules: RawScheduleRecord[] = schedules.map((sch) => ({
    id: sch.id,
    status: sch.status,
    totalAmountPaise: decimalToPaiseSafe(sch.totalAmount),
    bookedIsoDate: toIsoDateInTimezone(sch.activatedAt ?? sch.createdAt, timezone),
  }));

  const instManualVerified = new Map<string, number>();
  const instManualPending = new Map<string, number>();
  const instGatewayCaptured = new Map<string, number>();
  const instRefundProcessed = new Map<string, number>();
  const cashEvents: RawCashEventRecord[] = [];

  for (const mp of manualPayments) {
    const amountPaise = decimalToPaiseSafe(mp.amount);
    if (mp.verificationStatus === 'VERIFIED') {
      instManualVerified.set(
        mp.paymentInstallmentId,
        (instManualVerified.get(mp.paymentInstallmentId) ?? 0) + amountPaise
      );
      cashEvents.push({
        kind: 'MANUAL_VERIFIED',
        scheduleStatus: mp.paymentSchedule.status,
        amountPaise,
        occurredIsoDate: mp.paymentDate,
      });
    } else if (mp.verificationStatus === 'PENDING_VERIFICATION') {
      instManualPending.set(
        mp.paymentInstallmentId,
        (instManualPending.get(mp.paymentInstallmentId) ?? 0) + amountPaise
      );
      cashEvents.push({
        kind: 'MANUAL_PENDING',
        scheduleStatus: mp.paymentSchedule.status,
        amountPaise,
        occurredIsoDate: mp.paymentDate,
      });
    }
  }

  for (const tx of gatewayTxs) {
    const amountPaise = decimalToPaiseSafe(tx.amount);
    instGatewayCaptured.set(
      tx.paymentInstallmentId,
      (instGatewayCaptured.get(tx.paymentInstallmentId) ?? 0) + amountPaise
    );
    cashEvents.push({
      kind: 'GATEWAY_CAPTURED',
      scheduleStatus: tx.paymentSchedule.status,
      amountPaise,
      occurredIsoDate: toIsoDateInTimezone(tx.capturedAt ?? tx.createdAt, timezone),
    });
  }

  for (const ref of refunds) {
    const amountPaise = decimalToPaiseSafe(ref.amount);
    instRefundProcessed.set(
      ref.paymentInstallmentId,
      (instRefundProcessed.get(ref.paymentInstallmentId) ?? 0) + amountPaise
    );
    cashEvents.push({
      kind: 'REFUND_PROCESSED',
      scheduleStatus: ref.paymentSchedule.status,
      amountPaise,
      occurredIsoDate: toIsoDateInTimezone(
        ref.processedAt ?? ref.approvedAt ?? ref.createdAt,
        timezone
      ),
    });
  }

  const rawInstallments: RawInstallmentRecord[] = installments.map((inst) => ({
    id: inst.id,
    paymentScheduleId: inst.paymentScheduleId,
    scheduleStatus: inst.paymentSchedule.status,
    amountPaise: decimalToPaiseSafe(inst.amount),
    dueDate: inst.dueDate,
    status: inst.status,
    verifiedManualPaise: instManualVerified.get(inst.id) ?? 0,
    pendingManualPaise: instManualPending.get(inst.id) ?? 0,
    capturedGatewayPaise: instGatewayCaptured.get(inst.id) ?? 0,
    processedRefundsPaise: instRefundProcessed.get(inst.id) ?? 0,
  }));

  return aggregateFinanceMetrics({
    schedules: rawSchedules,
    installments: rawInstallments,
    cashEvents,
    dateRange,
    todayIso,
    upcomingDueDays,
  });
}

async function fetchClientMetricsForWorkspace(
  workspaceId: string,
  timezone: string,
  dateRange: AnalyticsDateRange
) {
  const clients = await prisma.driveClient.findMany({
    where: { workspaceId },
    select: {
      id: true,
      status: true,
      createdAt: true,
    },
  });

  return aggregateClientMetrics(
    clients.map((c) => ({
      id: c.id,
      status: c.status,
      createdIsoDate: toIsoDateInTimezone(c.createdAt, timezone),
    })),
    dateRange
  );
}

async function fetchProjectTaskMetricsForWorkspace(
  workspaceId: string,
  timezone: string,
  dateRange: AnalyticsDateRange
) {
  const todayIso = toIsoDateInTimezone(new Date(), timezone);

  // Project and Task lack direct workspaceId columns -> isolate cleanly via Department & Project
  const [projects, tasks, milestones] = await Promise.all([
    prisma.project.findMany({
      where: { department: { workspaceId } },
      select: { id: true, status: true },
    }),
    prisma.task.findMany({
      where: { project: { department: { workspaceId } } },
      select: { id: true, status: true, dueDate: true, completedAt: true },
    }),
    prisma.projectMilestone.findMany({
      where: { workspaceId },
      select: {
        id: true,
        status: true,
        releaseState: true,
        plannedCompletionDate: true,
      },
    }),
  ]);

  return aggregateProjectTaskMetrics({
    projects,
    tasks: tasks.map((t) => ({
      id: t.id,
      status: t.status,
      dueDate: t.dueDate,
      completedIsoDate: t.completedAt
        ? toIsoDateInTimezone(t.completedAt, timezone)
        : null,
    })),
    milestones,
    dateRange,
    todayIso,
  });
}

async function fetchEmployeeMetricsForWorkspace(
  workspaceId: string
): Promise<EmployeeOverviewDTO> {
  // Strictly non-confidential HR fields; never select passwordHash, EmployeeDocument, or exitReason.
  const [users, onboardingInProgressCount, activeOffboardingCount] =
    await Promise.all([
      prisma.user.findMany({
        where: { workspaceId, deletedAt: null },
        select: {
          id: true,
          status: true,
          deletedAt: true,
          offboardedAt: true,
          departmentId: true,
          department: { select: { name: true } },
        },
      }),
      prisma.employeeOnboarding.count({
        where: { workspaceId, status: 'IN_PROGRESS' },
      }),
      prisma.offboardingCase.count({
        where: {
          workspaceId,
          status: { in: ['INITIATED', 'IN_PROGRESS', 'PENDING_APPROVAL'] },
        },
      }),
    ]);

  return aggregateEmployeeMetrics({
    employees: users.map((u) => ({
      id: u.id,
      status: u.status,
      deletedAt: u.deletedAt,
      offboardedAt: u.offboardedAt,
      departmentId: u.departmentId,
      departmentName: u.department.name,
    })),
    onboardingInProgressCount,
    activeOffboardingCount,
  });
}

// ==========================================
// PUBLIC SERVICE QUERY FUNCTIONS
// ==========================================

async function resolveFinancePortalAccessFromContext(
  context: AnalyticsPortalContextDTO
): Promise<boolean> {
  if (context.isMainAdmin) return true;
  return checkUserFinancePortalAccess({
    id: context.userId,
    workspaceId: context.workspaceId,
    isAdmin: context.isMainAdmin,
    roleName: context.systemRole,
    status: 'ACTIVE',
  });
}

export async function queryExecutiveKpiSummary(
  context: AnalyticsPortalContextDTO,
  dateRange: AnalyticsDateRange,
  preloadedDefaults?: AnalyticsWorkspaceDefaults
): Promise<ExecutiveKpiSummaryDTO> {
  const [defaults, hasFinancePortalAccess] = await Promise.all([
    preloadedDefaults
      ? Promise.resolve(preloadedDefaults)
      : resolveAnalyticsWorkspaceDefaults(context.workspaceId),
    resolveFinancePortalAccessFromContext(context),
  ]);
  const access = resolveDomainAccessFlags(
    context.grantedPermissions,
    context.isMainAdmin,
    hasFinancePortalAccess
  );

  const [finance, clients, projectTask, employees] = await Promise.all([
    access.canReadFinance || access.canReadCollections
      ? fetchFinanceMetricsForWorkspace(
          context.workspaceId,
          defaults.timezone,
          dateRange
        )
      : Promise.resolve(null),
    access.canReadClients
      ? fetchClientMetricsForWorkspace(
          context.workspaceId,
          defaults.timezone,
          dateRange
        )
      : Promise.resolve(null),
    access.canReadOperations
      ? fetchProjectTaskMetricsForWorkspace(
          context.workspaceId,
          defaults.timezone,
          dateRange
        )
      : Promise.resolve(null),
    access.canReadEmployees
      ? fetchEmployeeMetricsForWorkspace(context.workspaceId)
      : Promise.resolve(null),
  ]);

  return buildExecutiveKpiSummary({
    dateRange,
    currency: defaults.defaultCurrency,
    access,
    grantedPermissions: context.grantedPermissions,
    finance,
    clients,
    projectTask,
    employees,
  });
}

export async function queryRevenueTrend(
  context: AnalyticsPortalContextDTO,
  dateRange: AnalyticsDateRange,
  preloadedDefaults?: AnalyticsWorkspaceDefaults
): Promise<RevenueTrendDTO> {
  const [defaults, hasFinancePortalAccess] = await Promise.all([
    preloadedDefaults
      ? Promise.resolve(preloadedDefaults)
      : resolveAnalyticsWorkspaceDefaults(context.workspaceId),
    resolveFinancePortalAccessFromContext(context),
  ]);
  const access = resolveDomainAccessFlags(
    context.grantedPermissions,
    context.isMainAdmin,
    hasFinancePortalAccess
  );
  if (!access.canReadFinance) {
    throw new AuthError(
      'Forbidden: Revenue trend requires Finance module authorization and analytics.revenue.view.',
      403
    );
  }
  const finance = await fetchFinanceMetricsForWorkspace(
    context.workspaceId,
    defaults.timezone,
    dateRange
  );
  return buildRevenueTrendDTO(dateRange, defaults.defaultCurrency, finance);
}

export async function queryClientOverview(
  context: AnalyticsPortalContextDTO,
  dateRange: AnalyticsDateRange
): Promise<ClientOverviewDTO> {
  const defaults = await resolveAnalyticsWorkspaceDefaults(context.workspaceId);
  const res = await fetchClientMetricsForWorkspace(
    context.workspaceId,
    defaults.timezone,
    dateRange
  );
  return {
    dateRange: res.dateRange,
    generatedAt: res.generatedAt,
    totalActiveClients: res.totalActiveClients,
    archivedClients: res.archivedClients,
    newClientsInPeriod: res.newClientsInPeriod,
    acquisitionTrend: res.acquisitionTrend,
  };
}

export async function queryProjectTaskOverview(
  context: AnalyticsPortalContextDTO,
  dateRange: AnalyticsDateRange
): Promise<ProjectTaskOverviewDTO> {
  const defaults = await resolveAnalyticsWorkspaceDefaults(context.workspaceId);
  return fetchProjectTaskMetricsForWorkspace(
    context.workspaceId,
    defaults.timezone,
    dateRange
  );
}

export async function queryEmployeeOverview(
  context: AnalyticsPortalContextDTO
): Promise<EmployeeOverviewDTO> {
  return fetchEmployeeMetricsForWorkspace(context.workspaceId);
}

export async function queryOperationalAlerts(
  context: AnalyticsPortalContextDTO,
  dateRange: AnalyticsDateRange,
  upcomingDueDays = 7,
  preloadedDefaults?: AnalyticsWorkspaceDefaults
): Promise<OperationalAlertsDTO> {
  const [defaults, hasFinancePortalAccess] = await Promise.all([
    preloadedDefaults
      ? Promise.resolve(preloadedDefaults)
      : resolveAnalyticsWorkspaceDefaults(context.workspaceId),
    resolveFinancePortalAccessFromContext(context),
  ]);
  const access = resolveDomainAccessFlags(
    context.grantedPermissions,
    context.isMainAdmin,
    hasFinancePortalAccess
  );

  const [finance, projectTask] = await Promise.all([
    access.canReadFinance || access.canReadCollections
      ? fetchFinanceMetricsForWorkspace(
          context.workspaceId,
          defaults.timezone,
          dateRange,
          upcomingDueDays
        )
      : Promise.resolve(null),
    access.canReadOperations
      ? fetchProjectTaskMetricsForWorkspace(
          context.workspaceId,
          defaults.timezone,
          dateRange
        )
      : Promise.resolve(null),
  ]);

  const integrationBooleans = [
    defaults.integrations.razorpayConfigured,
    defaults.integrations.whatsappConfigured,
    defaults.integrations.emailConfigured,
    defaults.integrations.googleDriveConfigured,
  ];
  const unconfiguredIntegrationsCount = integrationBooleans.filter(
    (b) => !b
  ).length;
  const unimplementedDomainsCount =
    summarizeDataSourceStatuses(ANALYTICS_DATA_SOURCE_CATALOG).NOT_IMPLEMENTED;

  return {
    generatedAt: new Date().toISOString(),
    alerts: buildOperationalAlerts({
      currency: defaults.defaultCurrency,
      access,
      grantedPermissions: context.grantedPermissions,
      finance,
      projectTask,
      unconfiguredIntegrationsCount,
      unimplementedDomainsCount,
    }),
  };
}

export async function queryExecutiveDashboardBundle(
  context: AnalyticsPortalContextDTO,
  dateRange: AnalyticsDateRange,
  upcomingDueDays = 7,
  preloadedDefaults?: AnalyticsWorkspaceDefaults
): Promise<ExecutiveDashboardBundleDTO> {
  return measurePerf(
    'ba:executiveDashboard',
    async () => {
      const [defaults, hasFinancePortalAccess] = await Promise.all([
    preloadedDefaults
      ? Promise.resolve(preloadedDefaults)
      : resolveAnalyticsWorkspaceDefaults(context.workspaceId),
    resolveFinancePortalAccessFromContext(context),
  ]);
  const access = resolveDomainAccessFlags(
    context.grantedPermissions,
    context.isMainAdmin,
    hasFinancePortalAccess
  );

  const [readiness, finance, clients, projectTask, employeeOverview] =
    await Promise.all([
      loadAnalyticsOverviewFoundation(context, {}, defaults),
      access.canReadFinance || access.canReadCollections
        ? fetchFinanceMetricsForWorkspace(
            context.workspaceId,
            defaults.timezone,
            dateRange,
            upcomingDueDays
          )
        : Promise.resolve(null),
      access.canReadClients
        ? fetchClientMetricsForWorkspace(
            context.workspaceId,
            defaults.timezone,
            dateRange
          )
        : Promise.resolve(null),
      access.canReadOperations
        ? fetchProjectTaskMetricsForWorkspace(
            context.workspaceId,
            defaults.timezone,
            dateRange
          )
        : Promise.resolve(null),
      access.canReadEmployees
        ? fetchEmployeeMetricsForWorkspace(context.workspaceId)
        : Promise.resolve(null),
    ]);

  const kpis = buildExecutiveKpiSummary({
    dateRange,
    currency: defaults.defaultCurrency,
    access,
    grantedPermissions: context.grantedPermissions,
    finance,
    clients,
    projectTask,
    employees: employeeOverview,
  });

  const revenueTrend =
    access.canReadFinance && finance
      ? buildRevenueTrendDTO(dateRange, defaults.defaultCurrency, finance)
      : null;

  const clientOverview: ClientOverviewDTO | null = clients
    ? {
        dateRange: clients.dateRange,
        generatedAt: clients.generatedAt,
        totalActiveClients: clients.totalActiveClients,
        archivedClients: clients.archivedClients,
        newClientsInPeriod: clients.newClientsInPeriod,
        acquisitionTrend: clients.acquisitionTrend,
      }
    : null;

  const unconfiguredIntegrationsCount = [
    defaults.integrations.razorpayConfigured,
    defaults.integrations.whatsappConfigured,
    defaults.integrations.emailConfigured,
    defaults.integrations.googleDriveConfigured,
  ].filter((b) => !b).length;

  const unimplementedDomainsCount =
    readiness.readiness.statusCounts.NOT_IMPLEMENTED;

  const alerts: OperationalAlertsDTO = {
    generatedAt: new Date().toISOString(),
    alerts: buildOperationalAlerts({
      currency: defaults.defaultCurrency,
      access,
      grantedPermissions: context.grantedPermissions,
      finance,
      projectTask,
      unconfiguredIntegrationsCount,
      unimplementedDomainsCount,
    }),
  };

  return {
    kpis,
    revenueTrend,
    clientOverview,
    projectTaskOverview: projectTask,
    employeeOverview,
    alerts,
    readiness,
  };
    },
    'dashboard',
    { route: '/analytics' }
  );
}
