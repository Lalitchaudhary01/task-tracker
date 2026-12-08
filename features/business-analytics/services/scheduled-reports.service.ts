import { randomUUID } from 'node:crypto';
import type { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { AuthError, loadAuthUserById, type AuthUser } from '@/lib/rbac';
import { redactEmailError } from '@/features/finance/services/email.service';
import { NotificationDispatcherService } from '@/features/notifications/services';
import {
  buildAnalyticsPortalAccessContext,
  resolveAnalyticsPortalAuthorizationForUser,
} from '../lib/authorization';
import {
  customReportDefinitionSchema,
  scheduledReportCreateSchema,
  scheduledReportsListQuerySchema,
  scheduledReportUpdateSchema,
} from '../schemas';
import type {
  AnalyticsDateRangePreset,
  AnalyticsPortalContextDTO,
  AnalyticsScheduledReportDTO,
  ScheduledReportDeliveryDetailDTO,
  ScheduledReportDetailDTO,
  ScheduledReportExecutionDTO,
  ScheduledReportExecutionStatus,
  ScheduledReportExecutionTrigger,
  ScheduledReportFormat,
  ScheduledReportFrequency,
  ScheduledReportMutationResult,
  ScheduledReportQuarterTiming,
  ScheduledReportRecipientDTO,
  ScheduledReportsDashboardDTO,
  ScheduledReportSourceOptionDTO,
  ScheduledReportStatus,
  ScheduledReportUserOptionDTO,
} from '../types';
import { resolveAnalyticsDateRange } from './analytics-date-range.service';
import { resolveAnalyticsWorkspaceDefaults } from './analytics-workspace.service';
import { listSavedCustomReports } from './custom-report-persistence.service';
import {
  runCustomReportPreview,
  validateCustomReportDefinition,
} from './custom-report-query.service';
import {
  checkUserHrPortalReadAccess,
  executeMisReport,
} from './mis-report-execution.service';
import {
  findMisCatalogDefinition,
  getAuthorizedMisReportCatalog,
} from './mis-report-registry.service';
import { checkUserFinancePortalAccess } from './revenue-collections-dataset.service';
import {
  buildCronExecutionKey,
  buildDuplicateScheduleSignature,
  computeNextRunAt,
  computeRetryDelayMinutes,
  isValidIanaTimeZone,
} from './schedule-timing.service';
import {
  dispatchScheduledReport,
  inspectScheduledReportIntegrations,
  renderScheduledReportArtifact,
  revalidateWorkspaceRecipientAccess,
  type AuthorizedSourceRequirements,
  type EmailDispatchTransport,
} from './scheduled-report-delivery.service';

export type CreateScheduledReportInput = z.infer<
  typeof scheduledReportCreateSchema
>;
export type UpdateScheduledReportInput = z.infer<
  typeof scheduledReportUpdateSchema
>;
export type ScheduledReportsListQueryInput = z.infer<
  typeof scheduledReportsListQuerySchema
>;

function parseSavedReportJson(raw: string): unknown {
  try {
    return JSON.parse(raw || '{}');
  } catch {
    throw new AuthError('Saved custom report definition JSON is malformed.', 400);
  }
}

const LOCK_TIMEOUT_MS = 15 * 60 * 1000;

function mapRecipientRow(row: {
  id: string;
  recipientType: string;
  userId: string | null;
  email: string | null;
  displayName: string;
  isActive: boolean;
  user?: {
    name: string;
    email: string;
    role: { name: string };
  } | null;
}): ScheduledReportRecipientDTO {
  return {
    id: row.id,
    recipientType:
      row.recipientType === 'EXTERNAL_EMAIL'
        ? 'EXTERNAL_EMAIL'
        : 'WORKSPACE_USER',
    userId: row.userId,
    userName: row.user?.name ?? null,
    userEmail: row.user?.email ?? null,
    roleName: row.user?.role.name ?? null,
    email: row.email ?? row.user?.email ?? null,
    displayName:
      row.displayName || row.user?.name || row.email || 'Workspace Recipient',
    isActive: row.isActive,
  };
}

function parseDeliveryDetailsJson(
  raw: string
): ScheduledReportDeliveryDetailDTO[] {
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is ScheduledReportDeliveryDetailDTO =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof item.recipientLabel === 'string' &&
        typeof item.status === 'string'
    );
  } catch {
    return [];
  }
}

function mapExecutionRow(row: {
  id: string;
  scheduleId: string;
  executionKey: string;
  triggerType: string;
  triggeredByName: string;
  parentExecutionId: string | null;
  scheduledFor: Date;
  startedAt: Date;
  completedAt: Date | null;
  durationMs: number | null;
  status: string;
  deliveryChannel: string;
  exportFormat: string;
  rowCount: number;
  recipientCount: number;
  deliveredCount: number;
  failedCount: number;
  skippedCount: number;
  retryCount: number;
  nextRetryAt: Date | null;
  artifactName: string | null;
  artifactSizeBytes: number | null;
  errorSummary: string;
  deliveryDetailsJson: string;
  schedule: { name: string };
}): ScheduledReportExecutionDTO {
  return {
    id: row.id,
    scheduleId: row.scheduleId,
    scheduleName: row.schedule.name,
    executionKey: row.executionKey,
    triggerType: (row.triggerType as ScheduledReportExecutionTrigger) || 'CRON',
    triggeredByName: row.triggeredByName,
    parentExecutionId: row.parentExecutionId,
    scheduledFor: row.scheduledFor.toISOString(),
    startedAt: row.startedAt.toISOString(),
    completedAt: row.completedAt ? row.completedAt.toISOString() : null,
    durationMs: row.durationMs,
    status: (row.status as ScheduledReportExecutionStatus) || 'PENDING',
    deliveryChannel: row.deliveryChannel as AnalyticsScheduledReportDTO['deliveryChannel'],
    exportFormat: row.exportFormat as ScheduledReportFormat,
    rowCount: row.rowCount,
    recipientCount: row.recipientCount,
    deliveredCount: row.deliveredCount,
    failedCount: row.failedCount,
    skippedCount: row.skippedCount,
    retryCount: row.retryCount,
    nextRetryAt: row.nextRetryAt ? row.nextRetryAt.toISOString() : null,
    artifactName: row.artifactName,
    artifactSizeBytes: row.artifactSizeBytes,
    errorSummary: row.errorSummary,
    deliveryDetails: parseDeliveryDetailsJson(row.deliveryDetailsJson),
  };
}

function resolveSourceMeta(row: {
  reportType: string;
  reportKey: string | null;
  savedReportId: string | null;
  savedReport?: { name: string; dataSource: string } | null;
}): { label: string; categoryLabel: string } {
  if (row.reportType === 'STANDARD_MIS' && row.reportKey) {
    const def = findMisCatalogDefinition(row.reportKey as never);
    if (def) {
      return { label: def.name, categoryLabel: def.categoryLabel };
    }
    return { label: row.reportKey, categoryLabel: 'Standard MIS' };
  }
  return {
    label: row.savedReport?.name ?? 'Saved Custom Report',
    categoryLabel: row.savedReport
      ? `Custom (${row.savedReport.dataSource})`
      : 'Custom Report',
  };
}

function mapScheduleRow(row: {
  id: string;
  workspaceId: string;
  name: string;
  description: string;
  reportType: string;
  reportKey: string | null;
  savedReportId: string | null;
  savedReport?: { name: string; dataSource: string } | null;
  frequency: string;
  timezone: string;
  runTime: string;
  dayOfWeek: number | null;
  dayOfMonth: number | null;
  quarterTiming: string;
  dateRangePreset: string;
  startDate: string;
  endDate: string | null;
  deliveryChannel: string;
  exportFormat: string;
  status: string;
  nextRunAt: Date | null;
  lastRunAt: Date | null;
  lastRunStatus: string | null;
  consecutiveFailures: number;
  maxRetries: number;
  createdById: string;
  createdBy: { name: string };
  pausedAt: Date | null;
  cancelledAt: Date | null;
  cancellationReason: string;
  createdAt: Date;
  updatedAt: Date;
  recipients: Array<{
    id: string;
    recipientType: string;
    userId: string | null;
    email: string | null;
    displayName: string;
    isActive: boolean;
    user?: { name: string; email: string; role: { name: string } } | null;
  }>;
}): AnalyticsScheduledReportDTO {
  const sourceMeta = resolveSourceMeta(row);
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    name: row.name,
    description: row.description,
    reportType:
      row.reportType === 'CUSTOM_REPORT' ? 'CUSTOM_REPORT' : 'STANDARD_MIS',
    reportKey: row.reportKey,
    savedReportId: row.savedReportId,
    reportLabel: sourceMeta.label,
    reportCategoryLabel: sourceMeta.categoryLabel,
    frequency: row.frequency as ScheduledReportFrequency,
    timezone: row.timezone,
    runTime: row.runTime,
    dayOfWeek: row.dayOfWeek,
    dayOfMonth: row.dayOfMonth,
    quarterTiming:
      row.quarterTiming === 'QUARTER_END' ? 'QUARTER_END' : 'QUARTER_START',
    dateRangePreset:
      (row.dateRangePreset as AnalyticsDateRangePreset) || 'LAST_30_DAYS',
    startDate: row.startDate,
    endDate: row.endDate,
    deliveryChannel: row.deliveryChannel as AnalyticsScheduledReportDTO['deliveryChannel'],
    exportFormat: row.exportFormat as ScheduledReportFormat,
    status: row.status as ScheduledReportStatus,
    nextRunAt: row.nextRunAt ? row.nextRunAt.toISOString() : null,
    lastRunAt: row.lastRunAt ? row.lastRunAt.toISOString() : null,
    lastRunStatus: row.lastRunStatus
      ? (row.lastRunStatus as ScheduledReportExecutionStatus)
      : null,
    consecutiveFailures: row.consecutiveFailures,
    maxRetries: row.maxRetries,
    createdById: row.createdById,
    createdByName: row.createdBy.name,
    pausedAt: row.pausedAt ? row.pausedAt.toISOString() : null,
    cancelledAt: row.cancelledAt ? row.cancelledAt.toISOString() : null,
    cancellationReason: row.cancellationReason,
    recipients: row.recipients.map(mapRecipientRow),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listScheduledReportSources(
  user: AuthUser,
  context: AnalyticsPortalContextDTO
): Promise<ScheduledReportSourceOptionDTO[]> {
  const [hasFinancePortalAccess, savedReports] = await Promise.all([
    checkUserFinancePortalAccess(user),
    listSavedCustomReports(context),
  ]);
  const hasHrPortalAccess = checkUserHrPortalReadAccess(user);

  const canRunStandardMis =
    context.isMainAdmin ||
    context.grantedPermissions.includes('analytics.reports.view');

  const options: ScheduledReportSourceOptionDTO[] = [];

  if (canRunStandardMis) {
    const misCatalog = getAuthorizedMisReportCatalog({
      context,
      hasFinancePortalAccess,
      hasHrPortalAccess,
    });
    for (const item of misCatalog) {
      if (!item.authorized) continue;
      options.push({
        sourceType: 'STANDARD_MIS',
        reportKey: item.reportKey,
        savedReportId: null,
        label: item.name,
        categoryLabel: item.categoryLabel,
        description: item.description,
        availability: item.availability,
        unavailableReason: item.availabilityNote,
      });
    }
  }

  for (const saved of savedReports) {
    try {
      validateCustomReportDefinition({
        definition: saved.definition,
        context,
        hasFinancePortalAccess,
      });
      options.push({
        sourceType: 'CUSTOM_REPORT',
        reportKey: null,
        savedReportId: saved.id,
        label: saved.name,
        categoryLabel: `Custom Report (${saved.dataSource})`,
        description: saved.description || `Custom builder definition on ${saved.dataSource}`,
        availability: 'AVAILABLE',
      });
    } catch {
      // Omit custom reports whose underlying data sources or fields are unauthorized for actor
    }
  }

  return options;
}

export async function listAuthorizedWorkspaceUsers(
  workspaceId: string
): Promise<ScheduledReportUserOptionDTO[]> {
  const users = await prisma.user.findMany({
    where: {
      workspaceId,
      status: 'ACTIVE',
      deletedAt: null,
      OR: [
        { role: { isAdmin: true } },
        { role: { name: 'ADMIN' } },
        {
          role: {
            rolePermissions: {
              some: {
                permission: { key: 'analytics.portal.view' },
              },
            },
          },
        },
      ],
    },
    select: {
      id: true,
      name: true,
      email: true,
      role: { select: { name: true } },
      department: { select: { name: true } },
    },
    orderBy: { name: 'asc' },
    take: 250,
  });

  return users.map((u) => ({
    id: u.id,
    name: u.name,
    email: u.email,
    roleName: u.role.name,
    departmentName: u.department.name,
  }));
}

async function resolveAndValidateSourceForActor(params: {
  user: AuthUser;
  context: AnalyticsPortalContextDTO;
  reportType: 'STANDARD_MIS' | 'CUSTOM_REPORT';
  reportKey?: string | null;
  savedReportId?: string | null;
}): Promise<{
  requirements: AuthorizedSourceRequirements;
  reportLabel: string;
}> {
  const { user, context, reportType, reportKey, savedReportId } = params;
  const hasFinancePortalAccess = await checkUserFinancePortalAccess(user);
  const hasHrPortalAccess = checkUserHrPortalReadAccess(user);
  const perms = new Set(context.grantedPermissions);

  if (reportType === 'STANDARD_MIS') {
    if (!reportKey) {
      throw new AuthError('Standard MIS reportKey is required.', 400);
    }
    const def = findMisCatalogDefinition(reportKey as never);
    if (!def) {
      throw new AuthError('Unknown Standard MIS report selected.', 400);
    }
    if (!context.isMainAdmin && !perms.has('analytics.reports.view')) {
      throw new AuthError(
        'Forbidden: Scheduling Standard MIS reports requires analytics.reports.view.',
        403
      );
    }
    if (!context.isMainAdmin && !perms.has(def.requiredPermission)) {
      throw new AuthError(
        `Forbidden: Scheduling "${def.name}" requires ${def.requiredPermission}.`,
        403
      );
    }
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
    if (def.availability === 'UNAVAILABLE') {
      throw new AuthError(
        def.availabilityNote ||
          `"${def.name}" cannot be scheduled because its underlying data source is unavailable.`,
        400
      );
    }
    return {
      reportLabel: def.name,
      requirements: {
        requiredPermission: def.requiredPermission,
        requiresFinanceAccess: Boolean(def.requiresFinanceAccess),
        requiresHrAccess: Boolean(def.requiresHrAccess),
        targetLink: '/analytics/reports',
      },
    };
  }

  if (!savedReportId) {
    throw new AuthError('savedReportId is required for Custom Report schedules.', 400);
  }
  const saved = await prisma.analyticsSavedReport.findUnique({
    where: { id: savedReportId },
  });
  if (!saved || saved.workspaceId !== context.workspaceId) {
    throw new AuthError(
      'Saved custom report not found in this workspace.',
      404
    );
  }

  const parsedDef = customReportDefinitionSchema.safeParse(
    parseSavedReportJson(saved.definitionJson)
  );
  if (!parsedDef.success) {
    throw new AuthError('Saved custom report definition is malformed.', 400);
  }

  const { sourceSpec } = validateCustomReportDefinition({
    definition: parsedDef.data,
    context,
    hasFinancePortalAccess,
  });

  return {
    reportLabel: saved.name,
    requirements: {
      requiredPermission: sourceSpec.requiredPermission,
      requiresFinanceAccess: sourceSpec.requiresFinanceAccess,
      requiresHrAccess: false,
      targetLink: '/analytics/custom-reports',
    },
  };
}

async function normalizeAndAuthorizeRecipients(params: {
  workspaceId: string;
  recipients: CreateScheduledReportInput['recipients'];
  requirements: AuthorizedSourceRequirements;
}): Promise<
  Array<{
    recipientType: 'WORKSPACE_USER' | 'EXTERNAL_EMAIL';
    userId: string | null;
    email: string | null;
    displayName: string;
  }>
> {
  const seenKeys = new Set<string>();
  const normalized: Array<{
    recipientType: 'WORKSPACE_USER' | 'EXTERNAL_EMAIL';
    userId: string | null;
    email: string | null;
    displayName: string;
  }> = [];

  const uniqueUserIds: string[] = [];
  const seenUid = new Set<string>();
  for (const r of params.recipients) {
    if (r.recipientType === 'WORKSPACE_USER') {
      const uid = r.userId?.trim() ?? '';
      if (uid && !seenUid.has(uid)) {
        seenUid.add(uid);
        uniqueUserIds.push(uid);
      }
    }
  }

  const revalidatedEntries = await Promise.all(
    uniqueUserIds.map(async (uid) => {
      const check = await revalidateWorkspaceRecipientAccess({
        recipientUserId: uid,
        workspaceId: params.workspaceId,
        requirements: params.requirements,
      });
      return [uid, check] as const;
    })
  );
  const revalidatedById = new Map(revalidatedEntries);

  for (const r of params.recipients) {
    if (r.recipientType === 'WORKSPACE_USER') {
      const uid = r.userId?.trim() ?? '';
      if (!uid || seenKeys.has(`U:${uid}`)) continue;

      const check = revalidatedById.get(uid);
      if (!check || !check.authorized || !check.user) {
        throw new AuthError(
          `Recipient cannot receive this report: ${check?.reason ?? 'Unauthorized workspace user.'}`,
          403
        );
      }

      seenKeys.add(`U:${uid}`);
      normalized.push({
        recipientType: 'WORKSPACE_USER',
        userId: check.user.id,
        email: check.user.email,
        displayName: check.user.name,
      });
    } else {
      const email = r.email?.trim().toLowerCase() ?? '';
      if (!email || seenKeys.has(`E:${email}`)) continue;
      seenKeys.add(`E:${email}`);
      normalized.push({
        recipientType: 'EXTERNAL_EMAIL',
        userId: null,
        email,
        displayName: r.displayName?.trim() || email,
      });
    }
  }

  if (normalized.length === 0) {
    throw new AuthError('At least one valid recipient is required.', 400);
  }

  return normalized;
}

const scheduleInclude = {
  savedReport: { select: { name: true, dataSource: true } },
  createdBy: { select: { name: true } },
  recipients: {
    include: {
      user: {
        select: {
          name: true,
          email: true,
          role: { select: { name: true } },
        },
      },
    },
    orderBy: { createdAt: 'asc' as const },
  },
};

export async function createScheduledReport(params: {
  user: AuthUser;
  context: AnalyticsPortalContextDTO;
  input: CreateScheduledReportInput;
}): Promise<AnalyticsScheduledReportDTO> {
  const { user, context, input } = params;
  const canManage =
    context.isMainAdmin ||
    context.grantedPermissions.includes('analytics.schedules.manage');
  if (!canManage) {
    throw new AuthError(
      'Forbidden: Creating scheduled reports requires analytics.schedules.manage.',
      403
    );
  }

  if (!isValidIanaTimeZone(input.timezone)) {
    throw new AuthError(`Invalid timezone "${input.timezone}".`, 400);
  }

  const { requirements } = await resolveAndValidateSourceForActor({
    user,
    context,
    reportType: input.reportType,
    reportKey: input.reportKey,
    savedReportId: input.savedReportId,
  });

  const normalizedRecipients = await normalizeAndAuthorizeRecipients({
    workspaceId: context.workspaceId,
    recipients: input.recipients,
    requirements,
  });

  const duplicateSignature = buildDuplicateScheduleSignature({
    reportType: input.reportType,
    reportKey: input.reportKey,
    savedReportId: input.savedReportId,
    frequency: input.frequency,
    timezone: input.timezone,
    runTime: input.runTime,
    dayOfWeek: input.dayOfWeek ?? null,
    dayOfMonth: input.dayOfMonth ?? null,
    quarterTiming: input.quarterTiming,
    deliveryChannel: input.deliveryChannel,
    exportFormat: input.exportFormat,
    recipients: normalizedRecipients,
  });

  const duplicate = await prisma.analyticsScheduledReport.findFirst({
    where: {
      workspaceId: context.workspaceId,
      duplicateSignature,
      status: { in: ['ACTIVE', 'PAUSED'] },
    },
    select: { id: true, name: true },
  });
  if (duplicate) {
    throw new AuthError(
      `Duplicate schedule detected ("${duplicate.name}"). Modify timing, format, or recipients instead of creating an identical active schedule.`,
      409
    );
  }

  const nextRunAt = computeNextRunAt({
    frequency: input.frequency,
    timezone: input.timezone,
    runTime: input.runTime,
    dayOfWeek: input.dayOfWeek ?? null,
    dayOfMonth: input.dayOfMonth ?? null,
    quarterTiming: input.quarterTiming,
    startDate: input.startDate,
    endDate: input.endDate ?? null,
  });

  if (!nextRunAt) {
    throw new AuthError(
      'No future execution window exists between startDate and endDate for the chosen cadence.',
      400
    );
  }

  const created = await prisma.analyticsScheduledReport.create({
    data: {
      workspaceId: context.workspaceId,
      name: input.name,
      description: input.description,
      reportType: input.reportType,
      reportKey: input.reportType === 'STANDARD_MIS' ? input.reportKey ?? null : null,
      savedReportId:
        input.reportType === 'CUSTOM_REPORT' ? input.savedReportId ?? null : null,
      frequency: input.frequency,
      timezone: input.timezone,
      runTime: input.runTime,
      dayOfWeek: input.frequency === 'WEEKLY' ? input.dayOfWeek ?? null : null,
      dayOfMonth: input.frequency === 'MONTHLY' ? input.dayOfMonth ?? null : null,
      quarterTiming: input.quarterTiming,
      dateRangePreset: input.dateRangePreset,
      startDate: input.startDate,
      endDate: input.endDate ?? null,
      deliveryChannel: input.deliveryChannel,
      exportFormat: input.exportFormat,
      status: 'ACTIVE',
      duplicateSignature,
      nextRunAt,
      createdById: user.id,
      updatedById: user.id,
      recipients: {
        create: normalizedRecipients.map((r) => ({
          workspaceId: context.workspaceId,
          recipientType: r.recipientType,
          userId: r.userId,
          email: r.email,
          displayName: r.displayName,
        })),
      },
    },
    include: scheduleInclude,
  });

  return mapScheduleRow(created);
}

export async function updateScheduledReport(params: {
  user: AuthUser;
  context: AnalyticsPortalContextDTO;
  input: UpdateScheduledReportInput;
}): Promise<AnalyticsScheduledReportDTO> {
  const { user, context, input } = params;
  const canManage =
    context.isMainAdmin ||
    context.grantedPermissions.includes('analytics.schedules.manage');
  if (!canManage) {
    throw new AuthError(
      'Forbidden: Editing scheduled reports requires analytics.schedules.manage.',
      403
    );
  }
  if (!isValidIanaTimeZone(input.timezone)) {
    throw new AuthError(`Invalid timezone "${input.timezone}".`, 400);
  }

  const existing = await prisma.analyticsScheduledReport.findUnique({
    where: { id: input.scheduleId },
  });
  if (!existing || existing.workspaceId !== context.workspaceId) {
    throw new AuthError('Scheduled report not found in this workspace.', 404);
  }
  if (existing.status === 'CANCELLED') {
    throw new AuthError('Cancelled schedules cannot be edited.', 400);
  }

  const { requirements } = await resolveAndValidateSourceForActor({
    user,
    context,
    reportType:
      existing.reportType === 'CUSTOM_REPORT' ? 'CUSTOM_REPORT' : 'STANDARD_MIS',
    reportKey: existing.reportKey,
    savedReportId: existing.savedReportId,
  });

  const normalizedRecipients = await normalizeAndAuthorizeRecipients({
    workspaceId: context.workspaceId,
    recipients: input.recipients,
    requirements,
  });

  const duplicateSignature = buildDuplicateScheduleSignature({
    reportType:
      existing.reportType === 'CUSTOM_REPORT' ? 'CUSTOM_REPORT' : 'STANDARD_MIS',
    reportKey: existing.reportKey,
    savedReportId: existing.savedReportId,
    frequency: input.frequency,
    timezone: input.timezone,
    runTime: input.runTime,
    dayOfWeek: input.dayOfWeek ?? null,
    dayOfMonth: input.dayOfMonth ?? null,
    quarterTiming: input.quarterTiming,
    deliveryChannel: input.deliveryChannel,
    exportFormat: input.exportFormat,
    recipients: normalizedRecipients,
  });

  const duplicate = await prisma.analyticsScheduledReport.findFirst({
    where: {
      id: { not: existing.id },
      workspaceId: context.workspaceId,
      duplicateSignature,
      status: { in: ['ACTIVE', 'PAUSED'] },
    },
    select: { id: true, name: true },
  });
  if (duplicate) {
    throw new AuthError(
      `An identical active or paused schedule ("${duplicate.name}") already exists.`,
      409
    );
  }

  const nextRunAt =
    existing.status === 'ACTIVE'
      ? computeNextRunAt({
          frequency: input.frequency,
          timezone: input.timezone,
          runTime: input.runTime,
          dayOfWeek: input.dayOfWeek ?? null,
          dayOfMonth: input.dayOfMonth ?? null,
          quarterTiming: input.quarterTiming,
          startDate: input.startDate,
          endDate: input.endDate ?? null,
        })
      : null;

  const updated = await prisma.$transaction(async (tx) => {
    await tx.analyticsScheduledReportRecipient.deleteMany({
      where: { scheduleId: existing.id, workspaceId: context.workspaceId },
    });

    return tx.analyticsScheduledReport.update({
      where: { id: existing.id },
      data: {
        name: input.name,
        description: input.description,
        frequency: input.frequency,
        timezone: input.timezone,
        runTime: input.runTime,
        dayOfWeek: input.frequency === 'WEEKLY' ? input.dayOfWeek ?? null : null,
        dayOfMonth: input.frequency === 'MONTHLY' ? input.dayOfMonth ?? null : null,
        quarterTiming: input.quarterTiming,
        dateRangePreset: input.dateRangePreset,
        startDate: input.startDate,
        endDate: input.endDate ?? null,
        deliveryChannel: input.deliveryChannel,
        exportFormat: input.exportFormat,
        duplicateSignature,
        nextRunAt,
        updatedById: user.id,
        recipients: {
          create: normalizedRecipients.map((r) => ({
            workspaceId: context.workspaceId,
            recipientType: r.recipientType,
            userId: r.userId,
            email: r.email,
            displayName: r.displayName,
          })),
        },
      },
      include: scheduleInclude,
    });
  });

  return mapScheduleRow(updated);
}

export async function pauseScheduledReport(params: {
  user: AuthUser;
  context: AnalyticsPortalContextDTO;
  scheduleId: string;
}): Promise<AnalyticsScheduledReportDTO> {
  const canManage =
    params.context.isMainAdmin ||
    params.context.grantedPermissions.includes('analytics.schedules.manage');
  if (!canManage) {
    throw new AuthError(
      'Forbidden: Pausing schedules requires analytics.schedules.manage.',
      403
    );
  }

  const existing = await prisma.analyticsScheduledReport.findUnique({
    where: { id: params.scheduleId },
  });
  if (!existing || existing.workspaceId !== params.context.workspaceId) {
    throw new AuthError('Scheduled report not found in this workspace.', 404);
  }
  if (existing.status !== 'ACTIVE') {
    throw new AuthError('Only ACTIVE schedules can be paused.', 400);
  }

  const updated = await prisma.analyticsScheduledReport.update({
    where: { id: existing.id },
    data: {
      status: 'PAUSED',
      nextRunAt: null,
      pausedAt: new Date(),
      pausedById: params.user.id,
      updatedById: params.user.id,
    },
    include: scheduleInclude,
  });

  return mapScheduleRow(updated);
}

export async function resumeScheduledReport(params: {
  user: AuthUser;
  context: AnalyticsPortalContextDTO;
  scheduleId: string;
}): Promise<AnalyticsScheduledReportDTO> {
  const canManage =
    params.context.isMainAdmin ||
    params.context.grantedPermissions.includes('analytics.schedules.manage');
  if (!canManage) {
    throw new AuthError(
      'Forbidden: Resuming schedules requires analytics.schedules.manage.',
      403
    );
  }

  const existing = await prisma.analyticsScheduledReport.findUnique({
    where: { id: params.scheduleId },
  });
  if (!existing || existing.workspaceId !== params.context.workspaceId) {
    throw new AuthError('Scheduled report not found in this workspace.', 404);
  }
  if (existing.status !== 'PAUSED') {
    throw new AuthError('Only PAUSED schedules can be resumed.', 400);
  }

  const nextRunAt = computeNextRunAt({
    frequency: existing.frequency as ScheduledReportFrequency,
    timezone: existing.timezone,
    runTime: existing.runTime,
    dayOfWeek: existing.dayOfWeek,
    dayOfMonth: existing.dayOfMonth,
    quarterTiming: existing.quarterTiming as ScheduledReportQuarterTiming,
    startDate: existing.startDate,
    endDate: existing.endDate,
  });

  if (!nextRunAt) {
    throw new AuthError(
      'Cannot resume schedule because its endDate window has already elapsed.',
      400
    );
  }

  const updated = await prisma.analyticsScheduledReport.update({
    where: { id: existing.id },
    data: {
      status: 'ACTIVE',
      nextRunAt,
      pausedAt: null,
      pausedById: null,
      consecutiveFailures: 0,
      updatedById: params.user.id,
    },
    include: scheduleInclude,
  });

  return mapScheduleRow(updated);
}

export async function cancelScheduledReport(params: {
  user: AuthUser;
  context: AnalyticsPortalContextDTO;
  scheduleId: string;
  reason?: string;
}): Promise<AnalyticsScheduledReportDTO> {
  const canManage =
    params.context.isMainAdmin ||
    params.context.grantedPermissions.includes('analytics.schedules.manage');
  if (!canManage) {
    throw new AuthError(
      'Forbidden: Cancelling schedules requires analytics.schedules.manage.',
      403
    );
  }

  const existing = await prisma.analyticsScheduledReport.findUnique({
    where: { id: params.scheduleId },
  });
  if (!existing || existing.workspaceId !== params.context.workspaceId) {
    throw new AuthError('Scheduled report not found in this workspace.', 404);
  }
  if (existing.status === 'CANCELLED') {
    throw new AuthError('Schedule is already cancelled.', 400);
  }

  const updated = await prisma.analyticsScheduledReport.update({
    where: { id: existing.id },
    data: {
      status: 'CANCELLED',
      nextRunAt: null,
      cancelledAt: new Date(),
      cancelledById: params.user.id,
      cancellationReason:
        params.reason?.trim() || 'Cancelled by authorized analytics manager.',
      updatedById: params.user.id,
    },
    include: scheduleInclude,
  });

  return mapScheduleRow(updated);
}

export async function executeScheduleInternal(params: {
  scheduleId: string;
  triggerType: ScheduledReportExecutionTrigger;
  triggeredByUser: AuthUser | null;
  executionKey: string;
  scheduledFor: Date;
  parentExecutionId?: string | null;
  retryCount?: number;
  emailTransport?: EmailDispatchTransport;
}): Promise<{
  alreadyExecuted: boolean;
  lockedByAnotherWorker: boolean;
  execution?: ScheduledReportExecutionDTO;
}> {
  const {
    scheduleId,
    triggerType,
    triggeredByUser,
    executionKey,
    scheduledFor,
    parentExecutionId = null,
    retryCount = 0,
    emailTransport,
  } = params;

  const lockToken = randomUUID();
  const now = new Date();
  const staleLockCutoff = new Date(now.getTime() - LOCK_TIMEOUT_MS);

  const allowedStatuses =
    triggerType === 'CRON' ? ['ACTIVE'] : ['ACTIVE', 'PAUSED'];

  const lockClaim = await prisma.analyticsScheduledReport.updateMany({
    where: {
      id: scheduleId,
      status: { in: allowedStatuses },
      OR: [{ lockedAt: null }, { lockedAt: { lt: staleLockCutoff } }],
    },
    data: {
      lockedAt: now,
      lockToken,
    },
  });

  if (lockClaim.count === 0) {
    return { alreadyExecuted: false, lockedByAnotherWorker: true };
  }

  let executionRecordId: string | null = null;

  try {
    const schedule = await prisma.analyticsScheduledReport.findUnique({
      where: { id: scheduleId },
      include: scheduleInclude,
    });
    if (!schedule) {
      throw new AuthError('Schedule not found.', 404);
    }

    // Create idempotent execution record first
    try {
      const createdExec = await prisma.analyticsReportExecution.create({
        data: {
          workspaceId: schedule.workspaceId,
          scheduleId: schedule.id,
          executionKey,
          triggerType,
          triggeredById: triggeredByUser?.id ?? null,
          triggeredByName: triggeredByUser?.name ?? 'System Scheduler',
          parentExecutionId,
          scheduledFor,
          startedAt: now,
          status: 'RUNNING',
          deliveryChannel: schedule.deliveryChannel,
          exportFormat: schedule.exportFormat,
          recipientCount: schedule.recipients.length,
          retryCount,
        },
      });
      executionRecordId = createdExec.id;
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? (err as { code?: string }).code
          : undefined;
      if (code === 'P2002') {
        return { alreadyExecuted: true, lockedByAnotherWorker: false };
      }
      throw err;
    }

    // Revalidate live RBAC permissions of schedule creator (never trust stale snapshot!)
    const creatorAuth = await loadAuthUserById(schedule.createdById);
    if (
      !creatorAuth ||
      creatorAuth.status !== 'ACTIVE' ||
      creatorAuth.deletedAt !== null ||
      creatorAuth.workspaceId !== schedule.workspaceId
    ) {
      throw new AuthError(
        'Schedule creator account is inactive or no longer belongs to this workspace.',
        403
      );
    }

    const creatorPortalDecision = resolveAnalyticsPortalAuthorizationForUser(
      creatorAuth,
      schedule.workspaceId
    );
    if (!creatorPortalDecision.authorized) {
      throw new AuthError(
        'Schedule creator no longer has analytics.portal.view authorization.',
        403
      );
    }

    const creatorContext = buildAnalyticsPortalAccessContext(
      creatorAuth,
      creatorPortalDecision.grantedPermissions,
      schedule.workspaceId,
      schedule.workspaceId
    );

    const { requirements, reportLabel } = await resolveAndValidateSourceForActor({
      user: creatorAuth,
      context: creatorContext,
      reportType:
        schedule.reportType === 'CUSTOM_REPORT'
          ? 'CUSTOM_REPORT'
          : 'STANDARD_MIS',
      reportKey: schedule.reportKey,
      savedReportId: schedule.savedReportId,
    });

    const defaults = await resolveAnalyticsWorkspaceDefaults(
      schedule.workspaceId
    );
    const resolvedDateRange = resolveAnalyticsDateRange({
      preset:
        (schedule.dateRangePreset as AnalyticsDateRangePreset) ||
        'LAST_30_DAYS',
      timezone: schedule.timezone || defaults.timezone,
      fiscalYearStartMonth: defaults.fiscalYearStartMonth,
      comparePreviousPeriod: false,
      referenceDate: now,
    });

    let columns: Array<{ key: string; label: string }> = [];
    let rows: Array<Record<string, unknown>> = [];
    let periodLabel = `${resolvedDateRange.startDate} to ${resolvedDateRange.endDate}`;
    let unavailableReason: string | undefined;

    if (schedule.reportType === 'STANDARD_MIS' && schedule.reportKey) {
      const misResult = await executeMisReport({
        user: creatorAuth,
        context: creatorContext,
        reportKey: schedule.reportKey as never,
        dateRange: resolvedDateRange,
      });
      columns = misResult.columns.map((c) => ({ key: c.key, label: c.label }));
      rows = misResult.rows;
      periodLabel = `${misResult.dateRange.startDate} to ${misResult.dateRange.endDate}`;
      unavailableReason = misResult.unavailableReason ?? undefined;
    } else if (schedule.savedReportId) {
      const saved = await prisma.analyticsSavedReport.findUnique({
        where: { id: schedule.savedReportId },
      });
      if (!saved || saved.workspaceId !== schedule.workspaceId) {
        throw new AuthError(
          'Referenced custom report no longer exists in this workspace.',
          404
        );
      }
      const parsedDef = customReportDefinitionSchema.safeParse(
        JSON.parse(saved.definitionJson || '{}')
      );
      if (!parsedDef.success) {
        throw new AuthError('Saved custom report definition is invalid.', 400);
      }
      const preview = await runCustomReportPreview({
        user: creatorAuth,
        context: creatorContext,
        definition: parsedDef.data,
        page: 1,
        pageSize: 2000,
      });
      columns = preview.columns.map((c) => ({ key: c.key, label: c.label }));
      rows = preview.rows;
    }

    const artifact = renderScheduledReportArtifact({
      scheduleName: schedule.name,
      reportLabel,
      generatedAtIso: now.toISOString(),
      periodLabel,
      timezone: schedule.timezone,
      columns,
      rows,
      exportFormat: schedule.exportFormat as ScheduledReportFormat,
      unavailableReason,
    });

    const dispatchResult = await dispatchScheduledReport({
      scheduleId: schedule.id,
      scheduleName: schedule.name,
      reportLabel,
      workspaceId: schedule.workspaceId,
      periodLabel,
      deliveryChannel: schedule.deliveryChannel as AnalyticsScheduledReportDTO['deliveryChannel'],
      recipients: schedule.recipients.map((r) => ({
        recipientType:
          r.recipientType === 'EXTERNAL_EMAIL'
            ? 'EXTERNAL_EMAIL'
            : 'WORKSPACE_USER',
        userId: r.userId,
        email: r.email,
        displayName: r.displayName,
      })),
      artifact,
      requirements,
      emailTransport,
    });

    const completedAt = new Date();
    const durationMs = Math.max(0, completedAt.getTime() - now.getTime());

    let finalStatus: ScheduledReportExecutionStatus = 'COMPLETED';
    if (
      dispatchResult.deliveredCount === 0 &&
      dispatchResult.failedCount > 0
    ) {
      finalStatus = 'FAILED';
    } else if (
      dispatchResult.deliveredCount > 0 &&
      dispatchResult.failedCount > 0
    ) {
      finalStatus = 'PARTIALLY_FAILED';
    } else if (
      dispatchResult.deliveredCount === 0 &&
      dispatchResult.failedCount === 0 &&
      dispatchResult.skippedCount > 0
    ) {
      finalStatus = 'SKIPPED';
    }

    const shouldScheduleRetry =
      (finalStatus === 'FAILED' || finalStatus === 'PARTIALLY_FAILED') &&
      retryCount < schedule.maxRetries;
    const nextRetryAt = shouldScheduleRetry
      ? new Date(
          completedAt.getTime() +
            computeRetryDelayMinutes(retryCount + 1) * 60 * 1000
        )
      : null;

    const updatedExec = await prisma.analyticsReportExecution.update({
      where: { id: executionRecordId },
      data: {
        completedAt,
        durationMs,
        status: finalStatus,
        rowCount: rows.length,
        deliveredCount: dispatchResult.deliveredCount,
        failedCount: dispatchResult.failedCount,
        skippedCount: dispatchResult.skippedCount,
        nextRetryAt,
        artifactName: artifact.artifactName,
        artifactSizeBytes: artifact.sizeBytes,
        errorSummary: dispatchResult.errorSummary.slice(0, 400),
        deliveryDetailsJson: JSON.stringify(
          dispatchResult.deliveryDetails.slice(0, 50)
        ),
      },
      include: { schedule: { select: { name: true } } },
    });

    const nextRunAtUpdate =
      triggerType === 'CRON' && schedule.status === 'ACTIVE'
        ? computeNextRunAt({
            frequency: schedule.frequency as ScheduledReportFrequency,
            timezone: schedule.timezone,
            runTime: schedule.runTime,
            dayOfWeek: schedule.dayOfWeek,
            dayOfMonth: schedule.dayOfMonth,
            quarterTiming:
              schedule.quarterTiming as ScheduledReportQuarterTiming,
            startDate: schedule.startDate,
            endDate: schedule.endDate,
            referenceNow: scheduledFor,
          })
        : schedule.nextRunAt;

    const nextScheduleStatus =
      triggerType === 'CRON' &&
      schedule.status === 'ACTIVE' &&
      nextRunAtUpdate === null
        ? 'COMPLETED'
        : schedule.status;

    await prisma.analyticsScheduledReport.update({
      where: { id: schedule.id },
      data: {
        lastRunAt: completedAt,
        lastRunStatus: finalStatus,
        nextRunAt: nextRunAtUpdate,
        status: nextScheduleStatus,
        consecutiveFailures:
          finalStatus === 'FAILED' ? { increment: 1 } : 0,
      },
    });

    return {
      alreadyExecuted: false,
      lockedByAnotherWorker: false,
      execution: mapExecutionRow(updatedExec),
    };
  } catch (err) {
    const completedAt = new Date();
    const rawMsg =
      err instanceof Error ? err.message : 'Scheduled execution failed.';
    const safeError = redactEmailError(rawMsg).slice(0, 400);

    const scheduleAfterErr = await prisma.analyticsScheduledReport.findUnique({
      where: { id: scheduleId },
      select: {
        id: true,
        workspaceId: true,
        name: true,
        createdById: true,
        status: true,
        frequency: true,
        timezone: true,
        runTime: true,
        dayOfWeek: true,
        dayOfMonth: true,
        quarterTiming: true,
        startDate: true,
        endDate: true,
        nextRunAt: true,
        maxRetries: true,
      },
    });

    let mappedErrExec: ScheduledReportExecutionDTO | undefined;
    if (executionRecordId) {
      const canRetry =
        scheduleAfterErr !== null && retryCount < scheduleAfterErr.maxRetries;
      const nextRetryAt = canRetry
        ? new Date(
            completedAt.getTime() +
              computeRetryDelayMinutes(retryCount + 1) * 60 * 1000
          )
        : null;

      const updatedErrExec = await prisma.analyticsReportExecution.update({
        where: { id: executionRecordId },
        data: {
          completedAt,
          durationMs: Math.max(0, completedAt.getTime() - now.getTime()),
          status: 'FAILED',
          failedCount: 1,
          nextRetryAt,
          errorSummary: safeError,
        },
        include: { schedule: { select: { name: true } } },
      });
      mappedErrExec = mapExecutionRow(updatedErrExec);
    }

    if (scheduleAfterErr) {
      const nextRunAtUpdate =
        triggerType === 'CRON' && scheduleAfterErr.status === 'ACTIVE'
          ? computeNextRunAt({
              frequency: scheduleAfterErr.frequency as ScheduledReportFrequency,
              timezone: scheduleAfterErr.timezone,
              runTime: scheduleAfterErr.runTime,
              dayOfWeek: scheduleAfterErr.dayOfWeek,
              dayOfMonth: scheduleAfterErr.dayOfMonth,
              quarterTiming:
                scheduleAfterErr.quarterTiming as ScheduledReportQuarterTiming,
              startDate: scheduleAfterErr.startDate,
              endDate: scheduleAfterErr.endDate,
              referenceNow: scheduledFor,
            })
          : scheduleAfterErr.nextRunAt;

      await prisma.analyticsScheduledReport.update({
        where: { id: scheduleId },
        data: {
          lastRunAt: completedAt,
          lastRunStatus: 'FAILED',
          nextRunAt: nextRunAtUpdate,
          consecutiveFailures: { increment: 1 },
        },
      });

      await NotificationDispatcherService.dispatch({
        workspaceId: scheduleAfterErr.workspaceId,
        recipientIds: [scheduleAfterErr.createdById],
        category: 'ANALYTICS',
        eventType: 'ANALYTICS_SCHEDULED_REPORT_FAILED',
        severity: 'WARNING',
        title: `Analytics report delivery failed: ${scheduleAfterErr.name}`,
        message: `Execution for scheduled report "${scheduleAfterErr.name}" failed. Review delivery history in Analytics.`,
        link: '/analytics/scheduled-reports',
        targetId: scheduleAfterErr.id,
        targetType: 'analytics_scheduled_report',
        deduplicate: 'UNREAD_OR_SAME_DAY',
      });
    }

    return {
      alreadyExecuted: false,
      lockedByAnotherWorker: false,
      execution: mappedErrExec,
    };
  } finally {
    await prisma.analyticsScheduledReport.updateMany({
      where: { id: scheduleId, lockToken },
      data: { lockedAt: null, lockToken: null },
    });
  }
}

export async function runScheduledReportNow(params: {
  user: AuthUser;
  context: AnalyticsPortalContextDTO;
  scheduleId: string;
  emailTransport?: EmailDispatchTransport;
}): Promise<ScheduledReportMutationResult> {
  const canExecute =
    params.context.isMainAdmin ||
    params.context.grantedPermissions.includes('analytics.schedules.execute');
  if (!canExecute) {
    throw new AuthError(
      'Forbidden: Running schedules manually requires analytics.schedules.execute.',
      403
    );
  }

  const existing = await prisma.analyticsScheduledReport.findUnique({
    where: { id: params.scheduleId },
    select: { id: true, workspaceId: true, status: true },
  });
  if (!existing || existing.workspaceId !== params.context.workspaceId) {
    throw new AuthError('Scheduled report not found in this workspace.', 404);
  }
  if (existing.status === 'CANCELLED') {
    throw new AuthError('Cancelled schedules cannot be executed.', 400);
  }

  const now = new Date();
  const res = await executeScheduleInternal({
    scheduleId: existing.id,
    triggerType: 'MANUAL',
    triggeredByUser: params.user,
    executionKey: `MANUAL:${randomUUID()}`,
    scheduledFor: now,
    emailTransport: params.emailTransport,
  });

  if (res.lockedByAnotherWorker) {
    throw new AuthError(
      'This schedule is currently being executed by another worker. Try again shortly.',
      409
    );
  }

  const updated = await prisma.analyticsScheduledReport.findUniqueOrThrow({
    where: { id: existing.id },
    include: scheduleInclude,
  });

  return {
    schedule: mapScheduleRow(updated),
    execution: res.execution,
  };
}

export async function retryScheduledExecution(params: {
  user: AuthUser;
  context: AnalyticsPortalContextDTO;
  executionId: string;
  emailTransport?: EmailDispatchTransport;
}): Promise<ScheduledReportMutationResult> {
  const canExecute =
    params.context.isMainAdmin ||
    params.context.grantedPermissions.includes('analytics.schedules.execute');
  if (!canExecute) {
    throw new AuthError(
      'Forbidden: Retrying failed executions requires analytics.schedules.execute.',
      403
    );
  }

  const prev = await prisma.analyticsReportExecution.findUnique({
    where: { id: params.executionId },
    include: { schedule: true },
  });
  if (!prev || prev.workspaceId !== params.context.workspaceId) {
    throw new AuthError('Execution log not found in this workspace.', 404);
  }
  if (prev.status !== 'FAILED' && prev.status !== 'PARTIALLY_FAILED') {
    throw new AuthError(
      'Only FAILED or PARTIALLY_FAILED executions can be retried.',
      400
    );
  }
  if (prev.retryCount >= prev.schedule.maxRetries) {
    throw new AuthError(
      `Maximum retry limit (${prev.schedule.maxRetries}) already reached for this execution chain.`,
      400
    );
  }
  if (prev.schedule.status === 'CANCELLED') {
    throw new AuthError('Cancelled schedules cannot be retried.', 400);
  }

  const nextAttempt = prev.retryCount + 1;
  const rootId = prev.parentExecutionId ?? prev.id;

  const res = await executeScheduleInternal({
    scheduleId: prev.scheduleId,
    triggerType: 'RETRY',
    triggeredByUser: params.user,
    executionKey: `RETRY:${rootId}:#${nextAttempt}:${randomUUID().slice(0, 8)}`,
    scheduledFor: prev.scheduledFor,
    parentExecutionId: rootId,
    retryCount: nextAttempt,
    emailTransport: params.emailTransport,
  });

  if (res.lockedByAnotherWorker) {
    throw new AuthError(
      'Schedule is currently locked by an active execution.',
      409
    );
  }

  // Clear nextRetryAt on the superseded execution row so cron doesn't retry it twice
  await prisma.analyticsReportExecution.update({
    where: { id: prev.id },
    data: { nextRetryAt: null },
  });

  const updated = await prisma.analyticsScheduledReport.findUniqueOrThrow({
    where: { id: prev.scheduleId },
    include: scheduleInclude,
  });

  return {
    schedule: mapScheduleRow(updated),
    execution: res.execution,
  };
}

export async function runDueScheduledReportsCron(params?: {
  batchLimit?: number;
  now?: Date;
  emailTransport?: EmailDispatchTransport;
}): Promise<{
  processedCount: number;
  retriedCount: number;
  succeededCount: number;
  failedCount: number;
  skippedCount: number;
  alreadyExecutedCount: number;
}> {
  const now = params?.now ?? new Date();
  const batchLimit = Math.min(50, Math.max(1, params?.batchLimit ?? 20));
  const staleLockCutoff = new Date(now.getTime() - LOCK_TIMEOUT_MS);

  const dueSchedules = await prisma.analyticsScheduledReport.findMany({
    where: {
      status: 'ACTIVE',
      nextRunAt: { lte: now },
      OR: [{ lockedAt: null }, { lockedAt: { lt: staleLockCutoff } }],
    },
    orderBy: { nextRunAt: 'asc' },
    take: batchLimit,
  });

  let processedCount = 0;
  let retriedCount = 0;
  let succeededCount = 0;
  let failedCount = 0;
  let skippedCount = 0;
  let alreadyExecutedCount = 0;

  for (const s of dueSchedules) {
    if (!s.nextRunAt) continue;
    const execKey = buildCronExecutionKey(s.nextRunAt);
    const res = await executeScheduleInternal({
      scheduleId: s.id,
      triggerType: 'CRON',
      triggeredByUser: null,
      executionKey: execKey,
      scheduledFor: s.nextRunAt,
      emailTransport: params?.emailTransport,
    });
    if (res.alreadyExecuted) {
      alreadyExecutedCount++;
      continue;
    }
    if (res.lockedByAnotherWorker) continue;
    processedCount++;
    const st = res.execution?.status;
    if (st === 'COMPLETED') succeededCount++;
    else if (st === 'SKIPPED') skippedCount++;
    else failedCount++;
  }

  // Bounded automatic retries for failed runs with nextRetryAt <= now
  const remainingSlots = Math.max(0, batchLimit - processedCount);
  if (remainingSlots > 0) {
    const dueRetries = await prisma.analyticsReportExecution.findMany({
      where: {
        status: { in: ['FAILED', 'PARTIALLY_FAILED'] },
        nextRetryAt: { lte: now },
        schedule: {
          status: 'ACTIVE',
          OR: [{ lockedAt: null }, { lockedAt: { lt: staleLockCutoff } }],
        },
      },
      include: { schedule: { select: { maxRetries: true } } },
      orderBy: { nextRetryAt: 'asc' },
      take: remainingSlots,
    });

    for (const prev of dueRetries) {
      if (prev.retryCount >= prev.schedule.maxRetries) {
        await prisma.analyticsReportExecution.update({
          where: { id: prev.id },
          data: { nextRetryAt: null },
        });
        continue;
      }
      const nextAttempt = prev.retryCount + 1;
      const rootId = prev.parentExecutionId ?? prev.id;
      const res = await executeScheduleInternal({
        scheduleId: prev.scheduleId,
        triggerType: 'RETRY',
        triggeredByUser: null,
        executionKey: `AUTO_RETRY:${rootId}:#${nextAttempt}`,
        scheduledFor: prev.scheduledFor,
        parentExecutionId: rootId,
        retryCount: nextAttempt,
        emailTransport: params?.emailTransport,
      });
      await prisma.analyticsReportExecution.update({
        where: { id: prev.id },
        data: { nextRetryAt: null },
      });
      if (!res.lockedByAnotherWorker && !res.alreadyExecuted) {
        retriedCount++;
        const st = res.execution?.status;
        if (st === 'COMPLETED') succeededCount++;
        else if (st === 'SKIPPED') skippedCount++;
        else failedCount++;
      }
    }
  }

  return {
    processedCount,
    retriedCount,
    succeededCount,
    failedCount,
    skippedCount,
    alreadyExecutedCount,
  };
}

export async function getScheduledReportsDashboard(params: {
  user: AuthUser;
  context: AnalyticsPortalContextDTO;
  query: ScheduledReportsListQueryInput;
}): Promise<ScheduledReportsDashboardDTO> {
  const { user, context, query } = params;
  const canViewSchedules =
    context.isMainAdmin ||
    context.grantedPermissions.includes('analytics.schedules.view');
  if (!canViewSchedules) {
    throw new AuthError(
      'Forbidden: Missing analytics.schedules.view permission.',
      403
    );
  }

  const canManageSchedules =
    context.isMainAdmin ||
    context.grantedPermissions.includes('analytics.schedules.manage');
  const canExecuteSchedules =
    context.isMainAdmin ||
    context.grantedPermissions.includes('analytics.schedules.execute');

  const defaults = await resolveAnalyticsWorkspaceDefaults(context.workspaceId);

  const whereFilter: Record<string, unknown> = {
    workspaceId: context.workspaceId,
  };
  if (query.status !== 'ALL') whereFilter.status = query.status;
  if (query.frequency !== 'ALL') whereFilter.frequency = query.frequency;
  if (query.deliveryChannel !== 'ALL') {
    whereFilter.deliveryChannel = query.deliveryChannel;
  }
  if (query.search?.trim()) {
    const q = query.search.trim();
    whereFilter.OR = [
      { name: { contains: q, mode: 'insensitive' } },
      { description: { contains: q, mode: 'insensitive' } },
      { reportKey: { contains: q, mode: 'insensitive' } },
    ];
  }

  const [
    allWorkspaceScheduleCounts,
    execStatusCounts,
    nextActiveSchedule,
    totalScheduleCount,
    scheduleRows,
    recentExecutionRows,
    availableSources,
    workspaceUsers,
  ] = await Promise.all([
    prisma.analyticsScheduledReport.groupBy({
      by: ['status'],
      where: { workspaceId: context.workspaceId },
      _count: { _all: true },
    }),
    prisma.analyticsReportExecution.groupBy({
      by: ['status'],
      where: { workspaceId: context.workspaceId },
      _count: { _all: true },
    }),
    prisma.analyticsScheduledReport.findFirst({
      where: {
        workspaceId: context.workspaceId,
        status: 'ACTIVE',
        nextRunAt: { not: null },
      },
      orderBy: { nextRunAt: 'asc' },
      select: { name: true, nextRunAt: true },
    }),
    prisma.analyticsScheduledReport.count({ where: whereFilter }),
    prisma.analyticsScheduledReport.findMany({
      where: whereFilter,
      include: scheduleInclude,
      orderBy: [{ status: 'asc' }, { nextRunAt: 'asc' }, { updatedAt: 'desc' }],
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    }),
    prisma.analyticsReportExecution.findMany({
      where: { workspaceId: context.workspaceId },
      include: { schedule: { select: { name: true } } },
      orderBy: { startedAt: 'desc' },
      take: 25,
    }),
    canManageSchedules
      ? listScheduledReportSources(user, context)
      : Promise.resolve([]),
    canManageSchedules
      ? listAuthorizedWorkspaceUsers(context.workspaceId)
      : Promise.resolve([]),
  ]);

  const statusCountMap = new Map<string, number>();
  for (const g of allWorkspaceScheduleCounts) {
    statusCountMap.set(g.status, g._count._all);
  }
  const execCountMap = new Map<string, number>();
  for (const g of execStatusCounts) {
    execCountMap.set(g.status, g._count._all);
  }

  const totalSchedules = Array.from(statusCountMap.values()).reduce(
    (sum, n) => sum + n,
    0
  );

  return {
    workspaceId: context.workspaceId,
    generatedAt: new Date().toISOString(),
    timezone: defaults.timezone,
    canViewSchedules,
    canManageSchedules,
    canExecuteSchedules,
    integrations: inspectScheduledReportIntegrations(),
    summary: {
      totalSchedules,
      activeSchedules: statusCountMap.get('ACTIVE') ?? 0,
      pausedSchedules: statusCountMap.get('PAUSED') ?? 0,
      cancelledSchedules: statusCountMap.get('CANCELLED') ?? 0,
      completedSchedules: statusCountMap.get('COMPLETED') ?? 0,
      successfulExecutions: execCountMap.get('COMPLETED') ?? 0,
      failedExecutions: execCountMap.get('FAILED') ?? 0,
      partiallyFailedExecutions: execCountMap.get('PARTIALLY_FAILED') ?? 0,
      nextScheduledExecutionAt: nextActiveSchedule?.nextRunAt
        ? nextActiveSchedule.nextRunAt.toISOString()
        : null,
      nextScheduledReportName: nextActiveSchedule?.name ?? null,
    },
    schedules: scheduleRows.map(mapScheduleRow),
    totalScheduleCount,
    page: query.page,
    pageSize: query.pageSize,
    recentExecutions: recentExecutionRows.map(mapExecutionRow),
    availableSources,
    workspaceUsers,
  };
}

export async function getScheduledReportDetail(params: {
  context: AnalyticsPortalContextDTO;
  scheduleId: string;
}): Promise<ScheduledReportDetailDTO> {
  const canViewSchedules =
    params.context.isMainAdmin ||
    params.context.grantedPermissions.includes('analytics.schedules.view');
  if (!canViewSchedules) {
    throw new AuthError(
      'Forbidden: Missing analytics.schedules.view permission.',
      403
    );
  }

  const schedule = await prisma.analyticsScheduledReport.findUnique({
    where: { id: params.scheduleId },
    include: scheduleInclude,
  });
  if (!schedule || schedule.workspaceId !== params.context.workspaceId) {
    throw new AuthError('Scheduled report not found in this workspace.', 404);
  }

  const executions = await prisma.analyticsReportExecution.findMany({
    where: {
      scheduleId: schedule.id,
      workspaceId: params.context.workspaceId,
    },
    include: { schedule: { select: { name: true } } },
    orderBy: { startedAt: 'desc' },
    take: 40,
  });

  return {
    schedule: mapScheduleRow(schedule),
    executions: executions.map(mapExecutionRow),
    auditNote:
      'Executions revalidate creator and workspace recipient permissions on every run; credentials and report payloads are never written to execution logs.',
  };
}
