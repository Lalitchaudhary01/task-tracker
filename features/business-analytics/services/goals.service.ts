import { prisma } from '@/lib/prisma';
import { AuthError, type AuthUser } from '@/lib/rbac';
import { buildSafeCsv } from '@/lib/utils';
import type {
  AnalyticsDateRange,
  AnalyticsGoalDTO,
  AnalyticsPortalContextDTO,
  GoalCategoryKey,
  GoalDetailDTO,
  GoalDirectionType,
  GoalFrequencyType,
  GoalProgressStatus,
  GoalsDashboardDTO,
  GoalUnitType,
  GoalVisibilityType,
  Phase8GoalExportDataset,
} from '../types';
import { resolveAnalyticsDateRange } from './analytics-date-range.service';
import { resolveAnalyticsWorkspaceDefaults } from './analytics-workspace.service';
import { queryEmployeeAnalytics } from './employee-analytics.service';
import {
  aggregateClientMetrics,
  toIsoDateInTimezone,
} from './executive-calculations.service';
import {
  canUserViewGoal,
  computeGoalDashboardSummary,
  computeGoalProgress,
} from './goal-calculations.service';
import {
  findGoalMetricSpec,
  GOAL_METRIC_CATALOG,
  UNAVAILABLE_GOAL_CATEGORIES,
} from './goal-metric-registry.service';
import { queryOperationsAnalytics } from './operations-analytics.service';
import {
  computeCollectionsAnalytics,
  computeRevenueAnalytics,
} from './revenue-collections-calculations.service';
import {
  checkUserFinancePortalAccess,
  loadPhase3FinanceDataset,
} from './revenue-collections-dataset.service';
import { queryServiceDeliveryAnalytics } from './service-delivery.service';

function makeGoalDateRange(
  startDate: string,
  endDate: string,
  timezone: string,
  fiscalYearStartMonth: number
): AnalyticsDateRange {
  return resolveAnalyticsDateRange({
    preset: 'CUSTOM',
    startDate,
    endDate,
    timezone,
    comparePreviousPeriod: false,
    fiscalYearStartMonth,
  });
}

function resolveFyDateWindow(
  fiscalYearStart?: number,
  quarter?: number
): { windowStart: string; windowEnd: string } | null {
  if (!fiscalYearStart) return null;
  if (!quarter) {
    return {
      windowStart: `${fiscalYearStart}-04-01`,
      windowEnd: `${fiscalYearStart + 1}-03-31`,
    };
  }
  switch (quarter) {
    case 1:
      return {
        windowStart: `${fiscalYearStart}-04-01`,
        windowEnd: `${fiscalYearStart}-06-30`,
      };
    case 2:
      return {
        windowStart: `${fiscalYearStart}-07-01`,
        windowEnd: `${fiscalYearStart}-09-30`,
      };
    case 3:
      return {
        windowStart: `${fiscalYearStart}-10-01`,
        windowEnd: `${fiscalYearStart}-12-31`,
      };
    case 4:
      return {
        windowStart: `${fiscalYearStart + 1}-01-01`,
        windowEnd: `${fiscalYearStart + 1}-03-31`,
      };
    default:
      return null;
  }
}

async function computeGoalsWithLiveActuals(params: {
  user: AuthUser;
  context: AnalyticsPortalContextDTO;
  rawGoals: Array<{
    id: string;
    workspaceId: string;
    title: string;
    description: string;
    category: string;
    metricKey: string;
    targetValue: { toString(): string };
    unit: string;
    direction: string;
    frequency: string;
    startDate: string;
    endDate: string;
    departmentId: string | null;
    department: { name: string } | null;
    ownerId: string | null;
    owner: { name: string } | null;
    clientId: string | null;
    projectId: string | null;
    visibility: string;
    status: string;
    cancellationReason: string;
    createdById: string;
    createdBy: { name: string };
    createdAt: Date;
    updatedAt: Date;
  }>;
}): Promise<{
  goals: AnalyticsGoalDTO[];
  todayIso: string;
  currency: string;
  hasFinancePortalAccess: boolean;
}> {
  const { user, context, rawGoals } = params;
  const [defaults, hasFinancePortalAccess] = await Promise.all([
    resolveAnalyticsWorkspaceDefaults(context.workspaceId),
    checkUserFinancePortalAccess(user),
  ]);
  const todayIso = toIsoDateInTimezone(new Date(), defaults.timezone);

  // Lazy workspace-level caches so multi-goal computation never re-runs redundant queries
  let cachedFinanceDataset: Awaited<
    ReturnType<typeof loadPhase3FinanceDataset>
  > | null = null;
  let cachedClients: Array<{
    id: string;
    status: string;
    createdIsoDate: string;
  }> | null = null;
  const svcCache = new Map<
    string,
    Awaited<ReturnType<typeof queryServiceDeliveryAnalytics>>
  >();
  const opsCache = new Map<
    string,
    Awaited<ReturnType<typeof queryOperationsAnalytics>>
  >();
  const empCache = new Map<
    string,
    Awaited<ReturnType<typeof queryEmployeeAnalytics>>
  >();

  const getFinanceDataset = async () => {
    if (!cachedFinanceDataset) {
      cachedFinanceDataset = await loadPhase3FinanceDataset(
        context.workspaceId,
        defaults.timezone
      );
    }
    return cachedFinanceDataset;
  };

  const getClients = async () => {
    if (!cachedClients) {
      const rows = await prisma.driveClient.findMany({
        where: { workspaceId: context.workspaceId },
        select: { id: true, status: true, createdAt: true },
      });
      cachedClients = rows.map((r) => ({
        id: r.id,
        status: r.status,
        createdIsoDate: toIsoDateInTimezone(r.createdAt, defaults.timezone),
      }));
    }
    return cachedClients;
  };

  const visibleGoals = rawGoals.filter((g) =>
    canUserViewGoal({
      goal: {
        workspaceId: g.workspaceId,
        visibility: g.visibility as GoalVisibilityType,
        departmentId: g.departmentId,
        ownerId: g.ownerId,
        createdById: g.createdById,
      },
      viewer: {
        id: user.id,
        workspaceId: user.workspaceId,
        departmentId: user.departmentId,
        isAdmin: user.isAdmin,
        roleName: user.roleName,
      },
    })
  );

  const hydrated: AnalyticsGoalDTO[] = [];

  for (const g of visibleGoals) {
    const spec = findGoalMetricSpec(g.metricKey);
    const targetValue = Number(g.targetValue.toString());
    const dbStatus = g.status === 'CANCELLED' ? 'CANCELLED' : 'ACTIVE';

    let actualValue: number | null = null;
    let restricted = false;

    if (!spec || !spec.available) {
      actualValue = null;
    } else if (spec.requiresFinanceAccess && !hasFinancePortalAccess) {
      restricted = true;
      actualValue = null;
    } else {
      const range = makeGoalDateRange(
        g.startDate,
        g.endDate,
        defaults.timezone,
        defaults.fiscalYearStartMonth
      );

      switch (g.metricKey) {
        case 'REVENUE_BOOKED':
        case 'ANNUAL_REVENUE_BOOKED':
        case 'REVENUE_COLLECTED':
        case 'CLIENT_REVENUE_BOOKED':
        case 'PROJECT_REVENUE_BOOKED': {
          const ds = await getFinanceDataset();
          const rev = computeRevenueAnalytics({
            dataset: ds,
            dateRange: range,
            granularity: 'MONTHLY',
            todayIso,
            currency: defaults.defaultCurrency,
            hasFinancePortalAccess: true,
            canExportReports: false,
          });
          if (g.metricKey === 'REVENUE_COLLECTED') {
            const k = rev.kpis.find((x) => x.id === 'net_revenue_collected');
            actualValue =
              k?.value !== null && k?.value !== undefined
                ? Math.round(k.value) / 100
                : 0;
          } else if (g.metricKey === 'CLIENT_REVENUE_BOOKED' && g.clientId) {
            const row = rev.byClient.find((c) => c.clientId === g.clientId);
            actualValue = Math.round(row?.bookedPaise ?? 0) / 100;
          } else if (g.metricKey === 'PROJECT_REVENUE_BOOKED' && g.projectId) {
            const row = rev.byProject.find((p) => p.projectId === g.projectId);
            actualValue = Math.round(row?.bookedPaise ?? 0) / 100;
          } else {
            const k = rev.kpis.find((x) => x.id === 'revenue_booked');
            actualValue =
              k?.value !== null && k?.value !== undefined
                ? Math.round(k.value) / 100
                : 0;
          }
          break;
        }

        case 'OUTSTANDING_REDUCTION':
        case 'COLLECTION_RATE': {
          const ds = await getFinanceDataset();
          const col = computeCollectionsAnalytics({
            dataset: ds,
            dateRange: range,
            todayIso,
            currency: defaults.defaultCurrency,
            hasFinancePortalAccess: true,
            canExportReports: false,
          });
          if (g.metricKey === 'OUTSTANDING_REDUCTION') {
            if (g.clientId) {
              const row = col.byClient.find((c) => c.clientId === g.clientId);
              actualValue = Math.round(row?.outstandingPaise ?? 0) / 100;
            } else {
              const k = col.kpis.find((x) => x.id === 'total_outstanding');
              actualValue =
                k?.value !== null && k?.value !== undefined
                  ? Math.round(k.value) / 100
                  : 0;
            }
          } else {
            const rev = computeRevenueAnalytics({
              dataset: ds,
              dateRange: range,
              granularity: 'MONTHLY',
              todayIso,
              currency: defaults.defaultCurrency,
              hasFinancePortalAccess: true,
              canExportReports: false,
            });
            actualValue =
              rev.kpis.find((x) => x.id === 'collection_rate')?.value ?? null;
          }
          break;
        }

        case 'NEW_CLIENTS':
        case 'TOTAL_ACTIVE_CLIENTS': {
          const clients = await getClients();
          const metrics = aggregateClientMetrics(clients, range);
          actualValue =
            g.metricKey === 'NEW_CLIENTS'
              ? metrics.newClientsInPeriod
              : metrics.totalActiveClients;
          break;
        }

        case 'COMPLETED_PROJECTS':
        case 'MILESTONE_COMPLETION_RATE': {
          const cacheKey = `${g.startDate}:${g.endDate}:${g.clientId ?? ''}:${g.departmentId ?? ''}`;
          let svc = svcCache.get(cacheKey);
          if (!svc) {
            svc = await queryServiceDeliveryAnalytics({
              user,
              context,
              dateRange: range,
              clientId: g.clientId ?? undefined,
              departmentId: g.departmentId ?? undefined,
            });
            svcCache.set(cacheKey, svc);
          }
          actualValue =
            g.metricKey === 'COMPLETED_PROJECTS'
              ? svc.kpis.find((k) => k.id === 'completed_projects')?.value ?? 0
              : svc.kpis.find((k) => k.id === 'milestone_completion_rate')
                  ?.value ?? null;
          break;
        }

        case 'TASKS_COMPLETED':
        case 'TASK_ONTIME_RATE':
        case 'OVERDUE_TASKS_MAX': {
          const cacheKey = `${g.startDate}:${g.endDate}:${g.departmentId ?? ''}:${g.projectId ?? ''}`;
          let ops = opsCache.get(cacheKey);
          if (!ops) {
            ops = await queryOperationsAnalytics({
              user,
              context,
              dateRange: range,
              granularity: 'MONTHLY',
              departmentId: g.departmentId ?? undefined,
              projectId: g.projectId ?? undefined,
            });
            opsCache.set(cacheKey, ops);
          }
          if (g.metricKey === 'TASKS_COMPLETED') {
            actualValue =
              ops.kpis.find((k) => k.id === 'completed_tasks')?.value ?? 0;
          } else if (g.metricKey === 'TASK_ONTIME_RATE') {
            actualValue =
              ops.kpis.find((k) => k.id === 'ontime_completion_rate')?.value ??
              null;
          } else {
            actualValue =
              ops.kpis.find((k) => k.id === 'overdue_tasks')?.value ?? 0;
          }
          break;
        }

        case 'DEPT_PRODUCTIVITY_INDICATOR':
        case 'DEPT_TASK_COMPLETION_RATE':
        case 'DEPT_WORKLOAD_PER_STAFF': {
          const cacheKey = `${g.startDate}:${g.endDate}:${g.departmentId ?? ''}`;
          let emp = empCache.get(cacheKey);
          if (!emp) {
            emp = await queryEmployeeAnalytics({
              user,
              context,
              dateRange: range,
              departmentId: g.departmentId ?? undefined,
            });
            empCache.set(cacheKey, emp);
          }
          if (g.metricKey === 'DEPT_TASK_COMPLETION_RATE') {
            actualValue =
              emp.kpis.find((k) => k.id === 'task_completion_rate')?.value ??
              null;
          } else if (g.metricKey === 'DEPT_WORKLOAD_PER_STAFF') {
            const activeStaff = emp.overview.totalActiveEmployees;
            const assigned =
              emp.kpis.find((k) => k.id === 'tasks_assigned')?.value ?? 0;
            actualValue =
              activeStaff > 0
                ? Math.round((assigned / activeStaff) * 10) / 10
                : null;
          } else {
            const indicators = emp.employees
              .map((e) => e.taskProductivityIndicator)
              .filter((v): v is number => v !== null);
            actualValue =
              indicators.length > 0
                ? Math.round(
                    (indicators.reduce((s, n) => s + n, 0) /
                      indicators.length) *
                      10
                  ) / 10
                : null;
          }
          break;
        }
      }
    }

    const progress = computeGoalProgress({
      actualValue,
      targetValue,
      unit: g.unit as GoalUnitType,
      direction: g.direction as GoalDirectionType,
      dbStatus,
      startDate: g.startDate,
      endDate: g.endDate,
      todayIso,
      currency: defaults.defaultCurrency,
      restricted,
    });

    hydrated.push({
      id: g.id,
      workspaceId: g.workspaceId,
      title: g.title,
      description: g.description,
      category: g.category as GoalCategoryKey,
      metricKey: g.metricKey,
      metricLabel: spec?.label ?? g.metricKey,
      linkedAnalyticsHref: spec?.linkedAnalyticsHref ?? '/analytics',
      sourceModel: spec?.sourceModel ?? 'Unknown',
      targetValue,
      unit: g.unit as GoalUnitType,
      direction: g.direction as GoalDirectionType,
      frequency: g.frequency as GoalFrequencyType,
      startDate: g.startDate,
      endDate: g.endDate,
      departmentId: g.departmentId,
      departmentName: g.department?.name ?? null,
      ownerId: g.ownerId,
      ownerName: g.owner?.name ?? null,
      clientId: g.clientId,
      projectId: g.projectId,
      visibility: g.visibility as GoalVisibilityType,
      dbStatus,
      cancellationReason: g.cancellationReason,
      progress,
      createdById: g.createdById,
      createdByName: g.createdBy.name,
      createdAt: g.createdAt.toISOString(),
      updatedAt: g.updatedAt.toISOString(),
    });
  }

  return {
    goals: hydrated,
    todayIso,
    currency: defaults.defaultCurrency,
    hasFinancePortalAccess,
  };
}

export async function queryGoalsDashboard(params: {
  user: AuthUser;
  context: AnalyticsPortalContextDTO;
  filters?: {
    category?: 'ALL' | GoalCategoryKey;
    status?: 'ALL' | GoalProgressStatus;
    departmentId?: string;
    ownerId?: string;
    fiscalYearStart?: number;
    quarter?: number;
    monthKey?: string;
  };
}): Promise<GoalsDashboardDTO> {
  const { user, context, filters = {} } = params;
  const workspaceId = context.workspaceId;

  const [rawGoals, departments, owners, clients, projects] = await Promise.all([
    prisma.analyticsGoal.findMany({
      where: {
        workspaceId,
        ...(filters.category && filters.category !== 'ALL'
          ? { category: filters.category }
          : {}),
        ...(filters.departmentId ? { departmentId: filters.departmentId } : {}),
        ...(filters.ownerId ? { ownerId: filters.ownerId } : {}),
      },
      include: {
        department: { select: { name: true } },
        owner: { select: { name: true } },
        createdBy: { select: { name: true } },
      },
      orderBy: [{ status: 'asc' }, { endDate: 'asc' }],
    }),
    prisma.department.findMany({
      where: { workspaceId, isActive: true },
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    }),
    prisma.user.findMany({
      where: { workspaceId, deletedAt: null, status: 'ACTIVE' },
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    }),
    prisma.driveClient.findMany({
      where: { workspaceId, status: { not: 'ARCHIVED' } },
      select: { id: true, name: true, code: true },
      orderBy: { name: 'asc' },
    }),
    prisma.project.findMany({
      where: { department: { workspaceId } },
      select: { id: true, code: true, name: true },
      orderBy: { name: 'asc' },
    }),
  ]);

  const { goals: allVisibleGoals, todayIso, currency, hasFinancePortalAccess } =
    await computeGoalsWithLiveActuals({
      user,
      context,
      rawGoals,
    });

  // Apply time-period & computed-status filters
  const fyWindow = resolveFyDateWindow(filters.fiscalYearStart, filters.quarter);
  const filteredGoals = allVisibleGoals.filter((g) => {
    if (
      filters.status &&
      filters.status !== 'ALL' &&
      g.progress.computedStatus !== filters.status
    ) {
      return false;
    }
    if (fyWindow) {
      if (g.endDate < fyWindow.windowStart || g.startDate > fyWindow.windowEnd) {
        return false;
      }
    }
    if (filters.monthKey) {
      const mStart = `${filters.monthKey}-01`;
      const mEnd = `${filters.monthKey}-31`;
      if (g.endDate < mStart || g.startDate > mEnd) return false;
    }
    return true;
  });

  const canManageGoals = Boolean(
    context.isMainAdmin ||
      context.grantedPermissions.includes('analytics.goals.manage')
  );

  const visibleMetricCatalog = GOAL_METRIC_CATALOG.filter(
    (m) => !m.requiresFinanceAccess || hasFinancePortalAccess
  );

  return {
    todayIso,
    currency,
    generatedAt: new Date().toISOString(),
    canManageGoals,
    canExportReports: context.confidentialBoundaries.canExportReports,
    hasFinancePortalAccess,
    summary: computeGoalDashboardSummary(filteredGoals, todayIso),
    goals: filteredGoals,
    metricCatalog: visibleMetricCatalog,
    unavailableCategories: UNAVAILABLE_GOAL_CATEGORIES,
    filterOptions: {
      departments,
      owners,
      clients,
      projects,
    },
  };
}

export async function queryGoalDetail(params: {
  user: AuthUser;
  context: AnalyticsPortalContextDTO;
  goalId: string;
}): Promise<GoalDetailDTO> {
  const { user, context, goalId } = params;
  const row = await prisma.analyticsGoal.findUnique({
    where: { id: goalId },
    include: {
      department: { select: { name: true } },
      owner: { select: { name: true } },
      createdBy: { select: { name: true } },
      history: {
        orderBy: { createdAt: 'desc' },
        take: 50,
      },
    },
  });

  if (!row || row.workspaceId !== context.workspaceId) {
    throw new AuthError('Goal not found in your workspace.', 404);
  }

  const allowed = canUserViewGoal({
    goal: {
      workspaceId: row.workspaceId,
      visibility: row.visibility as GoalVisibilityType,
      departmentId: row.departmentId,
      ownerId: row.ownerId,
      createdById: row.createdById,
    },
    viewer: {
      id: user.id,
      workspaceId: user.workspaceId,
      departmentId: user.departmentId,
      isAdmin: user.isAdmin,
      roleName: user.roleName,
    },
  });

  if (!allowed) {
    throw new AuthError(
      'Forbidden: This goal is restricted to its assigned department or owner.',
      403
    );
  }

  const { goals } = await computeGoalsWithLiveActuals({
    user,
    context,
    rawGoals: [row],
  });

  return {
    goal: goals[0],
    history: row.history.map((h) => ({
      id: h.id,
      goalId: h.goalId,
      actionType: h.actionType,
      summary: h.summary,
      actorName: h.actorName,
      createdAt: h.createdAt.toISOString(),
    })),
  };
}

export async function createAnalyticsGoal(params: {
  user: AuthUser;
  context: AnalyticsPortalContextDTO;
  input: {
    title: string;
    description: string;
    category: GoalCategoryKey;
    metricKey: string;
    targetValue: number;
    unit: GoalUnitType;
    direction: GoalDirectionType;
    frequency: GoalFrequencyType;
    startDate: string;
    endDate: string;
    departmentId?: string | null;
    ownerId?: string | null;
    clientId?: string | null;
    projectId?: string | null;
    visibility: GoalVisibilityType;
  };
}): Promise<{ id: string }> {
  const { user, context, input } = params;
  const spec = findGoalMetricSpec(input.metricKey);
  if (!spec) {
    throw new AuthError(`Unknown KPI metric "${input.metricKey}".`, 400);
  }
  if (!spec.available) {
    throw new AuthError(
      spec.unavailableReason ||
        `Metric "${spec.label}" is unavailable because its source module is not implemented.`,
      400
    );
  }
  if (spec.category !== input.category) {
    throw new AuthError(
      `Metric "${spec.label}" belongs to category ${spec.category}, not ${input.category}.`,
      400
    );
  }
  if (spec.requiresFinanceAccess) {
    const hasFin = await checkUserFinancePortalAccess(user);
    if (!hasFin) {
      throw new AuthError(
        'Forbidden: Creating Finance/Revenue goals requires Finance authorization.',
        403
      );
    }
  }

  // Verify foreign references inside workspace concurrently
  const [dept, owner, cli, prj] = await Promise.all([
    input.departmentId
      ? prisma.department.findFirst({
          where: { id: input.departmentId, workspaceId: context.workspaceId },
          select: { id: true },
        })
      : Promise.resolve(null),
    input.ownerId
      ? prisma.user.findFirst({
          where: {
            id: input.ownerId,
            workspaceId: context.workspaceId,
            deletedAt: null,
            status: 'ACTIVE',
          },
          select: { id: true },
        })
      : Promise.resolve(null),
    input.clientId
      ? prisma.driveClient.findFirst({
          where: { id: input.clientId, workspaceId: context.workspaceId },
          select: { id: true },
        })
      : Promise.resolve(null),
    input.projectId
      ? prisma.project.findFirst({
          where: {
            id: input.projectId,
            department: { workspaceId: context.workspaceId },
          },
          select: { id: true },
        })
      : Promise.resolve(null),
  ]);

  if (input.departmentId && !dept) {
    throw new AuthError('Invalid workspace department.', 400);
  }
  if (input.ownerId && !owner) {
    throw new AuthError('Invalid or inactive goal owner.', 400);
  }
  if (input.clientId && !cli) {
    throw new AuthError('Invalid workspace client.', 400);
  }
  if (input.projectId && !prj) {
    throw new AuthError('Invalid workspace project.', 400);
  }

  const created = await prisma.$transaction(async (tx) => {
    const g = await tx.analyticsGoal.create({
      data: {
        workspaceId: context.workspaceId,
        title: input.title,
        description: input.description,
        category: input.category,
        metricKey: input.metricKey,
        targetValue: input.targetValue,
        unit: input.unit,
        direction: input.direction,
        frequency: input.frequency,
        startDate: input.startDate,
        endDate: input.endDate,
        departmentId: input.departmentId || null,
        ownerId: input.ownerId || null,
        clientId: input.clientId || null,
        projectId: input.projectId || null,
        visibility: input.visibility,
        status: 'ACTIVE',
        createdById: user.id,
        updatedById: user.id,
      },
      select: { id: true },
    });

    await tx.analyticsGoalHistory.create({
      data: {
        workspaceId: context.workspaceId,
        goalId: g.id,
        actionType: 'CREATED',
        summary: `Created goal "${input.title}" targeting ${input.targetValue} (${input.unit}) on ${spec.label}.`,
        previousStateJson: '{}',
        newStateJson: JSON.stringify({
          title: input.title,
          metricKey: input.metricKey,
          targetValue: input.targetValue,
          direction: input.direction,
          startDate: input.startDate,
          endDate: input.endDate,
          visibility: input.visibility,
        }),
        actorId: user.id,
        actorName: user.name,
      },
    });
    return g;
  });

  return { id: created.id };
}

export async function updateAnalyticsGoal(params: {
  user: AuthUser;
  context: AnalyticsPortalContextDTO;
  input: {
    goalId: string;
    title: string;
    description: string;
    targetValue: number;
    direction: GoalDirectionType;
    frequency: GoalFrequencyType;
    startDate: string;
    endDate: string;
    departmentId?: string | null;
    ownerId?: string | null;
    visibility: GoalVisibilityType;
  };
}): Promise<void> {
  const { user, context, input } = params;
  const existing = await prisma.analyticsGoal.findUnique({
    where: { id: input.goalId },
    select: {
      id: true,
      workspaceId: true,
      status: true,
      title: true,
      targetValue: true,
      ownerId: true,
      departmentId: true,
      visibility: true,
    },
  });

  if (!existing || existing.workspaceId !== context.workspaceId) {
    throw new AuthError('Goal not found in your workspace.', 404);
  }
  if (existing.status === 'CANCELLED') {
    throw new AuthError('Cancelled goals cannot be edited.', 400);
  }

  if (input.departmentId) {
    const dept = await prisma.department.findFirst({
      where: { id: input.departmentId, workspaceId: context.workspaceId },
      select: { id: true },
    });
    if (!dept) throw new AuthError('Invalid workspace department.', 400);
  }
  if (input.ownerId) {
    const owner = await prisma.user.findFirst({
      where: {
        id: input.ownerId,
        workspaceId: context.workspaceId,
        deletedAt: null,
        status: 'ACTIVE',
      },
      select: { id: true },
    });
    if (!owner) throw new AuthError('Invalid or inactive goal owner.', 400);
  }

  const ownerChanged = (existing.ownerId ?? null) !== (input.ownerId ?? null);

  await prisma.$transaction(async (tx) => {
    await tx.analyticsGoal.update({
      where: { id: existing.id },
      data: {
        title: input.title,
        description: input.description,
        targetValue: input.targetValue,
        direction: input.direction,
        frequency: input.frequency,
        startDate: input.startDate,
        endDate: input.endDate,
        departmentId: input.departmentId || null,
        ownerId: input.ownerId || null,
        visibility: input.visibility,
        updatedById: user.id,
      },
    });

    await tx.analyticsGoalHistory.create({
      data: {
        workspaceId: context.workspaceId,
        goalId: existing.id,
        actionType: ownerChanged ? 'OWNER_CHANGED' : 'UPDATED',
        summary: ownerChanged
          ? `Updated goal "${input.title}" & reassigned owner.`
          : `Updated goal "${input.title}" target/schedule.`,
        previousStateJson: JSON.stringify({
          title: existing.title,
          targetValue: existing.targetValue.toString(),
          ownerId: existing.ownerId,
          departmentId: existing.departmentId,
          visibility: existing.visibility,
        }),
        newStateJson: JSON.stringify({
          title: input.title,
          targetValue: input.targetValue,
          ownerId: input.ownerId ?? null,
          departmentId: input.departmentId ?? null,
          visibility: input.visibility,
        }),
        actorId: user.id,
        actorName: user.name,
      },
    });
  });
}

export async function cancelAnalyticsGoal(params: {
  user: AuthUser;
  context: AnalyticsPortalContextDTO;
  goalId: string;
  reason: string;
}): Promise<void> {
  const { user, context, goalId, reason } = params;
  const existing = await prisma.analyticsGoal.findUnique({
    where: { id: goalId },
    select: { id: true, workspaceId: true, status: true, title: true },
  });
  if (!existing || existing.workspaceId !== context.workspaceId) {
    throw new AuthError('Goal not found in your workspace.', 404);
  }
  if (existing.status === 'CANCELLED') {
    throw new AuthError('Goal is already cancelled.', 400);
  }

  await prisma.$transaction(async (tx) => {
    await tx.analyticsGoal.update({
      where: { id: existing.id },
      data: {
        status: 'CANCELLED',
        cancellationReason: reason,
        cancelledAt: new Date(),
        cancelledById: user.id,
        updatedById: user.id,
      },
    });

    await tx.analyticsGoalHistory.create({
      data: {
        workspaceId: context.workspaceId,
        goalId: existing.id,
        actionType: 'CANCELLED',
        summary: `Cancelled goal "${existing.title}": ${reason}`,
        previousStateJson: JSON.stringify({ status: 'ACTIVE' }),
        newStateJson: JSON.stringify({ status: 'CANCELLED', reason }),
        actorId: user.id,
        actorName: user.name,
      },
    });
  });
}

export function buildGoalsCsvFromDashboard(params: {
  dataset: Phase8GoalExportDataset;
  dashboard: GoalsDashboardDTO;
}): { fileName: string; csvContent: string; rowCount: number } {
  const { dataset, dashboard } = params;
  const stamp = new Date().toISOString().slice(0, 10);

  if (dataset === 'DEPARTMENT_GOALS') {
    const byDept = new Map<
      string,
      { total: number; achieved: number; overdue: number; sumPct: number; pctCount: number }
    >();
    for (const g of dashboard.goals) {
      if (g.progress.computedStatus === 'CANCELLED') continue;
      const dName = g.departmentName ?? 'Workspace-Wide';
      const entry = byDept.get(dName) ?? {
        total: 0,
        achieved: 0,
        overdue: 0,
        sumPct: 0,
        pctCount: 0,
      };
      entry.total += 1;
      if (g.progress.computedStatus === 'ACHIEVED') entry.achieved += 1;
      if (g.progress.computedStatus === 'OVERDUE') entry.overdue += 1;
      if (g.progress.achievementPercent !== null) {
        entry.sumPct += Math.min(100, g.progress.achievementPercent);
        entry.pctCount += 1;
      }
      byDept.set(dName, entry);
    }

    const headers = [
      'Department',
      'Active Goals',
      'Achieved Goals',
      'Overdue Goals',
      'Avg Achievement (%)',
    ];
    const rows = Array.from(byDept.entries()).map(([dept, stats]) => [
      dept,
      stats.total,
      stats.achieved,
      stats.overdue,
      stats.pctCount > 0 ? `${(stats.sumPct / stats.pctCount).toFixed(1)}%` : 'N/A',
    ]);
    return {
      fileName: `arthovista-department-goals-${stamp}.csv`,
      csvContent: buildSafeCsv(headers, rows),
      rowCount: rows.length,
    };
  }

  const subset =
    dataset === 'OVERDUE_GOALS'
      ? dashboard.goals.filter((g) => g.progress.computedStatus === 'OVERDUE')
      : dashboard.goals;

  const headers = [
    'Goal Title',
    'Category',
    'KPI Metric',
    'Direction',
    'Department',
    'Owner',
    'Start Date',
    'End Date',
    'Target',
    'Actual',
    'Remaining',
    'Achievement (%)',
    'Computed Status',
  ];
  const rows = subset.map((g) => [
    g.title,
    g.category,
    g.metricLabel,
    g.direction,
    g.departmentName ?? 'Workspace-Wide',
    g.ownerName ?? 'Unassigned',
    g.startDate,
    g.endDate,
    g.progress.targetFormatted,
    g.progress.actualFormatted,
    g.progress.remainingFormatted,
    g.progress.achievementPercent !== null
      ? `${g.progress.achievementPercent.toFixed(1)}%`
      : 'N/A',
    g.progress.computedStatus,
  ]);

  return {
    fileName: `arthovista-${dataset.toLowerCase()}-${stamp}.csv`,
    csvContent: buildSafeCsv(headers, rows),
    rowCount: rows.length,
  };
}

export async function exportGoalsCsv(params: {
  user: AuthUser;
  context: AnalyticsPortalContextDTO;
  dataset: Phase8GoalExportDataset;
  filters?: Parameters<typeof queryGoalsDashboard>[0]['filters'];
}): Promise<{ fileName: string; csvContent: string; rowCount: number }> {
  if (!params.context.confidentialBoundaries.canExportReports) {
    throw new AuthError(
      'Forbidden: Missing analytics.reports.export permission.',
      403
    );
  }
  const dashboard = await queryGoalsDashboard({
    user: params.user,
    context: params.context,
    filters: params.filters,
  });
  return buildGoalsCsvFromDashboard({ dataset: params.dataset, dashboard });
}
