import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { recordAuditLog } from '@/lib/audit';
import { AuthError, type AuthUser } from '@/lib/rbac';
import {
  batchCreatePaymentInstallmentsInTx,
  findActiveFinanceWorkspaceUsers,
} from '../repositories';
import type {
  CancelPaymentScheduleInput,
  CreatePaymentScheduleInput,
  ListSchedulesQueryInput,
  UpdatePaymentScheduleInput,
} from '../schemas/payment-schedule.schema';
import type {
  FinanceAccessContextDTO,
  FinanceActivityEventDTO,
  FinanceCurrencyFormat,
  FinanceProfileDTO,
  PaymentScheduleDetailDTO,
  PaymentScheduleStatus,
  PaymentScheduleSummaryDTO,
  PaymentSchedulesListResponseDTO,
  PaymentTemplateType,
} from '../types';
import {
  bpsToPercentString,
  formatCurrencyPaise,
  getTodayIsoDateInTimezone,
  paiseToDecimalString,
  parseDecimalToPaise,
  validateAndComputeInstallmentPlan,
} from './payment-calculation.service';
import {
  recalculateScheduleStatusesTx,
  serializeManualPaymentRecord,
  serializePaymentInstallment,
  type PrismaTxClient,
} from './installment.service';
import { syncMilestonesForScheduleTx } from './milestone-payment.service';

async function generateNextScheduleReferenceTx(
  tx: PrismaTxClient,
  workspaceId: string
): Promise<string> {
  const year = new Date().getUTCFullYear();
  const prefix = `PS-${year}-`;
  const latest = await tx.paymentSchedule.findFirst({
    where: {
      workspaceId,
      scheduleReference: { startsWith: prefix },
    },
    orderBy: { scheduleReference: 'desc' },
    select: { scheduleReference: true },
  });

  let nextNum = 1;
  if (latest?.scheduleReference) {
    const suffix = latest.scheduleReference.slice(prefix.length);
    const parsed = Number.parseInt(suffix, 10);
    if (Number.isFinite(parsed) && parsed >= 1) {
      nextNum = parsed + 1;
    }
  }
  return `${prefix}${String(nextNum).padStart(4, '0')}`;
}

export function serializePaymentScheduleSummary(
  row: {
    id: string;
    workspaceId: string;
    scheduleReference: string;
    clientId: string;
    projectId: string | null;
    dealReference: string | null;
    serviceName: string;
    totalAmount: Prisma.Decimal;
    currency: string;
    templateType: string;
    status: string;
    assignedEmployeeId: string | null;
    notes: string;
    cancellationReason: string;
    activatedAt: Date | null;
    cancelledAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
    createdById: string;
    client: {
      name: string;
      code: string;
      industry: string;
    };
    project?: { name: string } | null;
    assignedEmployee?: { name: string } | null;
    createdBy: { name: string };
    installments: Array<{
      dueDate: string;
      status: string;
      amount: Prisma.Decimal;
    }>;
    manualPayments: Array<{
      amount: Prisma.Decimal;
      verificationStatus: string;
    }>;
    transactions?: Array<{
      amount: Prisma.Decimal;
      gatewayStatus: string;
    }>;
    refunds?: Array<{
      amount: Prisma.Decimal;
      status: string;
    }>;
  },
  locale: FinanceCurrencyFormat
): PaymentScheduleSummaryDTO {
  const totalAmountPaise = parseDecimalToPaise(row.totalAmount.toString());
  const manualVerifiedPaise = row.manualPayments
    .filter((p) => p.verificationStatus === 'VERIFIED')
    .reduce((sum, p) => sum + parseDecimalToPaise(p.amount.toString()), 0);
  const gatewayCapturedPaise = (row.transactions ?? [])
    .filter((t) => t.gatewayStatus === 'CAPTURED')
    .reduce((sum, t) => sum + parseDecimalToPaise(t.amount.toString()), 0);
  const refundedPaise = (row.refunds ?? [])
    .filter((r) => r.status === 'PROCESSED')
    .reduce((sum, r) => sum + parseDecimalToPaise(r.amount.toString()), 0);
  const verifiedPaidPaise = Math.max(
    0,
    manualVerifiedPaise + gatewayCapturedPaise - refundedPaise
  );

  const isCancelled = row.status === 'CANCELLED';
  const remainingPaise = isCancelled
    ? 0
    : Math.max(0, totalAmountPaise - verifiedPaidPaise);

  const completionPercent =
    !isCancelled && totalAmountPaise > 0
      ? Math.min(100, Math.round((verifiedPaidPaise * 100) / totalAmountPaise))
      : 0;

  const unpaidDueDates = row.installments
    .filter((i) => i.status !== 'PAID' && i.status !== 'CANCELLED')
    .map((i) => i.dueDate)
    .sort();

  return {
    id: row.id,
    workspaceId: row.workspaceId,
    scheduleReference: row.scheduleReference,
    clientId: row.clientId,
    clientName: row.client.name,
    clientCode: row.client.code,
    companyName: row.client.name,
    projectId: row.projectId,
    projectName: row.project?.name ?? null,
    dealReference: row.dealReference,
    serviceName: row.serviceName,
    totalAmount: paiseToDecimalString(totalAmountPaise),
    totalAmountPaise,
    totalAmountDisplay: formatCurrencyPaise(totalAmountPaise, row.currency, locale),
    verifiedPaidPaise,
    verifiedPaidDisplay: formatCurrencyPaise(verifiedPaidPaise, row.currency, locale),
    remainingPaise,
    remainingDisplay: formatCurrencyPaise(remainingPaise, row.currency, locale),
    completionPercent,
    currency: row.currency,
    templateType: row.templateType as PaymentTemplateType,
    installmentsCount: row.installments.length,
    nextDueDate: unpaidDueDates[0] ?? null,
    status: row.status as PaymentScheduleStatus,
    assignedEmployeeId: row.assignedEmployeeId,
    assignedEmployeeName: row.assignedEmployee?.name ?? null,
    createdById: row.createdById,
    createdByName: row.createdBy.name,
    notes: row.notes,
    cancellationReason: row.cancellationReason,
    activatedAt: row.activatedAt ? row.activatedAt.toISOString() : null,
    cancelledAt: row.cancelledAt ? row.cancelledAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listPaymentSchedulesForWorkspace(
  context: FinanceAccessContextDTO,
  profile: FinanceProfileDTO,
  query: ListSchedulesQueryInput
): Promise<PaymentSchedulesListResponseDTO> {
  const [scheduleRows, clients, projects, users] = await Promise.all([
    prisma.paymentSchedule.findMany({
      where: {
        workspaceId: context.workspaceId,
        ...(query.status !== 'ALL' ? { status: query.status } : {}),
        ...(query.service !== 'ALL' ? { serviceName: query.service } : {}),
        ...(query.assignedEmployeeId !== 'ALL'
          ? { assignedEmployeeId: query.assignedEmployeeId }
          : {}),
        ...(query.dateFrom || query.dateTo
          ? {
              createdAt: {
                ...(query.dateFrom ? { gte: new Date(`${query.dateFrom}T00:00:00.000Z`) } : {}),
                ...(query.dateTo ? { lte: new Date(`${query.dateTo}T23:59:59.999Z`) } : {}),
              },
            }
          : {}),
      },
      include: {
        client: { select: { name: true, code: true, industry: true } },
        project: { select: { name: true } },
        assignedEmployee: { select: { name: true } },
        createdBy: { select: { name: true } },
        installments: {
          orderBy: { sequenceNumber: 'asc' },
          select: { dueDate: true, status: true, amount: true },
        },
        manualPayments: {
          select: { amount: true, verificationStatus: true },
        },
        transactions: {
          select: { amount: true, gatewayStatus: true },
        },
        refunds: {
          select: { amount: true, status: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.driveClient.findMany({
      where: { workspaceId: context.workspaceId, status: 'ACTIVE' },
      orderBy: { name: 'asc' },
      select: {
        id: true,
        name: true,
        code: true,
        contactPerson: true,
        industry: true,
        status: true,
      },
    }),
    prisma.project.findMany({
      where: { department: { workspaceId: context.workspaceId } },
      orderBy: { name: 'asc' },
      select: { id: true, code: true, name: true, status: true },
    }),
    findActiveFinanceWorkspaceUsers(context.workspaceId),
  ]);

  let items = scheduleRows.map((row) =>
    serializePaymentScheduleSummary(row, profile.currencyFormat)
  );

  const searchLower = query.search.trim().toLowerCase();
  if (searchLower) {
    items = items.filter(
      (item) =>
        item.scheduleReference.toLowerCase().includes(searchLower) ||
        item.clientName.toLowerCase().includes(searchLower) ||
        item.clientCode.toLowerCase().includes(searchLower) ||
        item.serviceName.toLowerCase().includes(searchLower) ||
        (item.dealReference ?? '').toLowerCase().includes(searchLower)
    );
  }

  items.sort((a, b) => {
    const dir = query.sortDir === 'asc' ? 1 : -1;
    if (query.sortBy === 'totalAmount') {
      return (a.totalAmountPaise - b.totalAmountPaise) * dir;
    }
    if (query.sortBy === 'nextDueDate') {
      return (a.nextDueDate ?? '9999-12-31').localeCompare(
        b.nextDueDate ?? '9999-12-31'
      ) * dir;
    }
    return a.createdAt.localeCompare(b.createdAt) * dir;
  });

  const services = Array.from(
    new Set(scheduleRows.map((s) => s.serviceName).filter(Boolean))
  ).sort();

  const totalCount = items.length;
  const start = (query.page - 1) * query.pageSize;
  const paged = items.slice(start, start + query.pageSize);

  return {
    context,
    profile,
    items: paged,
    totalCount,
    page: query.page,
    pageSize: query.pageSize,
    clients,
    projects,
    employees: users.map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      departmentName: u.department.name,
    })),
    services,
  };
}

export async function getPaymentScheduleDetail(
  context: FinanceAccessContextDTO,
  profile: FinanceProfileDTO,
  scheduleId: string
): Promise<PaymentScheduleDetailDTO> {
  const row = await prisma.paymentSchedule.findFirst({
    where: {
      id: scheduleId,
      workspaceId: context.workspaceId,
    },
    include: {
      client: { select: { name: true, code: true, industry: true } },
      project: { select: { name: true } },
      assignedEmployee: { select: { name: true } },
      createdBy: { select: { name: true } },
      installments: {
        orderBy: { sequenceNumber: 'asc' },
        include: {
          paymentSchedule: {
            select: {
              scheduleReference: true,
              status: true,
              currency: true,
              serviceName: true,
            },
          },
          client: { select: { name: true } },
          manualPayments: {
            orderBy: { createdAt: 'desc' },
            include: {
              recordedBy: { select: { name: true } },
              verifiedBy: { select: { name: true } },
              proofDocument: { select: { name: true } },
            },
          },
          transactions: {
            select: { amount: true, gatewayStatus: true },
          },
          refunds: {
            select: { amount: true, status: true },
          },
        },
      },
      transactions: {
        select: { amount: true, gatewayStatus: true },
      },
      refunds: {
        select: { amount: true, status: true },
      },
      manualPayments: {
        orderBy: { createdAt: 'desc' },
        include: {
          paymentSchedule: { select: { scheduleReference: true } },
          paymentInstallment: {
            select: { installmentReference: true, name: true },
          },
          client: { select: { name: true } },
          recordedBy: { select: { name: true } },
          verifiedBy: { select: { name: true } },
          proofDocument: { select: { name: true } },
        },
      },
    },
  });

  if (!row) {
    throw new AuthError('Payment schedule not found in this workspace.', 404);
  }

  const todayDate = getTodayIsoDateInTimezone(profile.timezone);
  const installmentIds = row.installments.map((i) => i.id);
  const paymentIds = row.manualPayments.map((p) => p.id);

  const [auditRows, proofDocs] = await Promise.all([
    prisma.auditLog.findMany({
      where: {
        targetType: {
          in: ['PAYMENT_SCHEDULE', 'PAYMENT_INSTALLMENT', 'MANUAL_PAYMENT'],
        },
        targetId: {
          in: [row.id, ...installmentIds, ...paymentIds],
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 30,
      select: {
        id: true,
        action: true,
        targetType: true,
        targetId: true,
        targetLabel: true,
        actorName: true,
        actorEmail: true,
        actorRole: true,
        createdAt: true,
      },
    }),
    prisma.driveDocument.findMany({
      where: {
        workspaceId: context.workspaceId,
        clientId: row.clientId,
        isArchived: false,
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
      select: {
        id: true,
        name: true,
        clientId: true,
        sizeBytes: true,
        storageProvider: true,
        folder: { select: { path: true } },
      },
    }),
  ]);

  const summary = serializePaymentScheduleSummary(row, profile.currencyFormat);
  const installments = row.installments.map((inst) =>
    serializePaymentInstallment(
      inst,
      profile.currencyFormat,
      todayDate,
      context.userId,
      context.canVerifyManualPayments,
      true
    )
  );
  const manualPayments = row.manualPayments.map((pay) =>
    serializeManualPaymentRecord(
      pay,
      profile.currencyFormat,
      context.userId,
      context.canVerifyManualPayments
    )
  );
  const auditHistory: FinanceActivityEventDTO[] = auditRows.map((a) => ({
    id: a.id,
    action: a.action,
    targetType: a.targetType,
    targetId: a.targetId,
    targetLabel: a.targetLabel,
    actorName: a.actorName,
    actorEmail: a.actorEmail,
    actorRole: a.actorRole,
    createdAt: a.createdAt.toISOString(),
  }));

  return {
    ...summary,
    installments,
    manualPayments,
    auditHistory,
    availableProofDocs: proofDocs.map((d) => ({
      id: d.id,
      name: d.name,
      clientId: d.clientId,
      folderPath: d.folder.path,
      sizeBytes: d.sizeBytes,
      storageProvider: d.storageProvider,
    })),
  };
}

export async function createPaymentSchedule(
  actor: AuthUser,
  context: FinanceAccessContextDTO,
  profile: FinanceProfileDTO,
  input: CreatePaymentScheduleInput
): Promise<PaymentScheduleDetailDTO> {
  if (!context.capabilities.includes('finance.schedules.create')) {
    throw new AuthError(
      'Forbidden: You do not have permission to create payment schedules.',
      403
    );
  }

  const totalDealPaise = parseDecimalToPaise(input.totalAmount);
  const validatedPlan = validateAndComputeInstallmentPlan({
    totalDealPaise,
    entryMode: input.entryMode,
    installments: input.installments,
  });

  const client = await prisma.driveClient.findFirst({
    where: {
      id: input.clientId,
      workspaceId: context.workspaceId,
    },
    select: { id: true, name: true, status: true },
  });

  if (!client || client.status !== 'ACTIVE') {
    throw new AuthError(
      'Selected client was not found or is archived in this workspace.',
      404
    );
  }

  let verifiedProjectId: string | null = null;
  if (input.projectId) {
    const project = await prisma.project.findUnique({
      where: { id: input.projectId },
      select: { id: true },
    });
    if (!project) {
      throw new AuthError('Selected project reference does not exist.', 404);
    }
    verifiedProjectId = project.id;
  }

  let verifiedEmployeeId: string | null = null;
  if (input.assignedEmployeeId) {
    const emp = await prisma.user.findUnique({
      where: { id: input.assignedEmployeeId },
      select: { id: true, status: true },
    });
    if (!emp || emp.status !== 'ACTIVE') {
      throw new AuthError('Selected assigned employee is not active.', 400);
    }
    verifiedEmployeeId = emp.id;
  }

  const now = new Date();
  const todayDate = getTodayIsoDateInTimezone(profile.timezone);
  const isActivating = input.saveMode === 'ACTIVE';

  const created = await prisma.$transaction(async (tx) => {
    const scheduleReference = await generateNextScheduleReferenceTx(
      tx,
      context.workspaceId
    );

    const schedule = await tx.paymentSchedule.create({
      data: {
        workspaceId: context.workspaceId,
        scheduleReference,
        clientId: client.id,
        projectId: verifiedProjectId,
        dealReference: input.dealReference?.trim() || null,
        serviceName: input.serviceName.trim(),
        totalAmount: new Prisma.Decimal(paiseToDecimalString(totalDealPaise)),
        currency: input.currency || profile.defaultCurrency || 'INR',
        templateType: input.templateType,
        status: isActivating ? 'ACTIVE' : 'DRAFT',
        assignedEmployeeId: verifiedEmployeeId,
        notes: input.notes ?? '',
        createdById: actor.id,
        activatedById: isActivating ? actor.id : null,
        activatedAt: isActivating ? now : null,
      },
    });

    await batchCreatePaymentInstallmentsInTx(
      tx,
      validatedPlan.map((item) => {
        const seqLabel = String(item.sequenceNumber).padStart(2, '0');
        const instRef = `${scheduleReference}-${seqLabel}`;
        const derivedStatus =
          item.dueDate < todayDate
            ? 'OVERDUE'
            : item.dueDate === todayDate
              ? 'DUE'
              : 'UPCOMING';
        return {
          workspaceId: context.workspaceId,
          installmentReference: instRef,
          paymentScheduleId: schedule.id,
          clientId: client.id,
          sequenceNumber: item.sequenceNumber,
          name: item.name,
          description: item.description,
          percentage: new Prisma.Decimal(
            bpsToPercentString(item.percentageBps)
          ),
          amount: new Prisma.Decimal(paiseToDecimalString(item.amountPaise)),
          dueDate: item.dueDate,
          status: derivedStatus,
          milestoneReference: item.milestoneReference,
        };
      })
    );

    return schedule;
  });

  await recordAuditLog({
    actor,
    action: 'finance.schedule.created',
    targetType: 'PAYMENT_SCHEDULE',
    targetId: created.id,
    targetLabel: `${created.scheduleReference} — ${client.name} (${paiseToDecimalString(totalDealPaise)} ${created.currency})`,
    metadata: {
      workspaceId: context.workspaceId,
      clientId: client.id,
      templateType: created.templateType,
      status: created.status,
      installmentsCount: validatedPlan.length,
    },
  });

  if (isActivating) {
    await recordAuditLog({
      actor,
      action: 'finance.schedule.activated',
      targetType: 'PAYMENT_SCHEDULE',
      targetId: created.id,
      targetLabel: `${created.scheduleReference} activated`,
      metadata: {
        workspaceId: context.workspaceId,
        totalAmount: paiseToDecimalString(totalDealPaise),
      },
    });
  }

  return getPaymentScheduleDetail(context, profile, created.id);
}

export async function activateDraftPaymentSchedule(
  actor: AuthUser,
  context: FinanceAccessContextDTO,
  profile: FinanceProfileDTO,
  scheduleId: string
): Promise<PaymentScheduleDetailDTO> {
  if (!context.capabilities.includes('finance.schedules.update')) {
    throw new AuthError(
      'Forbidden: You do not have permission to activate payment schedules.',
      403
    );
  }

  const existing = await prisma.paymentSchedule.findFirst({
    where: {
      id: scheduleId,
      workspaceId: context.workspaceId,
    },
    include: {
      installments: { orderBy: { sequenceNumber: 'asc' } },
      client: { select: { name: true } },
    },
  });

  if (!existing) {
    throw new AuthError('Payment schedule not found in this workspace.', 404);
  }
  if (existing.status !== 'DRAFT') {
    throw new AuthError('Only DRAFT payment schedules can be activated.', 400);
  }

  const totalPaise = parseDecimalToPaise(existing.totalAmount.toString());
  const instSumPaise = existing.installments.reduce(
    (sum, i) => sum + parseDecimalToPaise(i.amount.toString()),
    0
  );
  if (existing.installments.length === 0 || instSumPaise !== totalPaise) {
    throw new AuthError(
      'Invalid schedule: installment total does not equal agreed deal value.',
      400
    );
  }

  await prisma.$transaction(async (tx) => {
    await tx.paymentSchedule.update({
      where: { id: existing.id },
      data: {
        status: 'ACTIVE',
        activatedById: actor.id,
        activatedAt: new Date(),
      },
    });
    await recalculateScheduleStatusesTx(tx, existing.id, profile.timezone);
  });

  await recordAuditLog({
    actor,
    action: 'finance.schedule.activated',
    targetType: 'PAYMENT_SCHEDULE',
    targetId: existing.id,
    targetLabel: `${existing.scheduleReference} — ${existing.client.name}`,
    metadata: {
      workspaceId: context.workspaceId,
      previousStatus: 'DRAFT',
      newStatus: 'ACTIVE',
    },
  });

  return getPaymentScheduleDetail(context, profile, existing.id);
}

export async function updatePaymentSchedule(
  actor: AuthUser,
  context: FinanceAccessContextDTO,
  profile: FinanceProfileDTO,
  input: UpdatePaymentScheduleInput
): Promise<PaymentScheduleDetailDTO> {
  if (!context.capabilities.includes('finance.schedules.update')) {
    throw new AuthError(
      'Forbidden: You do not have permission to edit payment schedules.',
      403
    );
  }

  const existing = await prisma.paymentSchedule.findFirst({
    where: {
      id: input.scheduleId,
      workspaceId: context.workspaceId,
    },
    include: {
      manualPayments: { select: { id: true } },
      client: { select: { id: true, name: true } },
    },
  });

  if (!existing) {
    throw new AuthError('Payment schedule not found in this workspace.', 404);
  }
  if (existing.status === 'CANCELLED' || existing.status === 'COMPLETED') {
    throw new AuthError(
      `Cannot edit a ${existing.status.toLowerCase()} payment schedule.`,
      400
    );
  }

  // Finance Executives can only edit DRAFT schedules
  if (
    context.effectiveRole === 'FINANCE_EXECUTIVE' &&
    existing.status !== 'DRAFT'
  ) {
    throw new AuthError(
      'Forbidden: Finance Executives can only edit DRAFT schedules.',
      403
    );
  }

  let verifiedProjectId: string | null = existing.projectId;
  if (input.projectId !== undefined) {
    if (!input.projectId) {
      verifiedProjectId = null;
    } else {
      const proj = await prisma.project.findUnique({
        where: { id: input.projectId },
        select: { id: true },
      });
      if (!proj) throw new AuthError('Project reference does not exist.', 404);
      verifiedProjectId = proj.id;
    }
  }

  let verifiedEmployeeId: string | null = existing.assignedEmployeeId;
  if (input.assignedEmployeeId !== undefined) {
    if (!input.assignedEmployeeId) {
      verifiedEmployeeId = null;
    } else {
      const emp = await prisma.user.findUnique({
        where: { id: input.assignedEmployeeId },
        select: { id: true, status: true },
      });
      if (!emp || emp.status !== 'ACTIVE') {
        throw new AuthError('Assigned employee must be an active user.', 400);
      }
      verifiedEmployeeId = emp.id;
    }
  }

  const wantsFinancialReplan =
    input.installments !== undefined || input.totalAmount !== undefined;

  if (wantsFinancialReplan && existing.status !== 'DRAFT') {
    throw new AuthError(
      'Financial installment splits can only be restructured while a schedule is in DRAFT status.',
      400
    );
  }

  const todayDate = getTodayIsoDateInTimezone(profile.timezone);

  await prisma.$transaction(async (tx) => {
    let nextTotalDecimal: Prisma.Decimal | undefined;
    if (wantsFinancialReplan) {
      const nextTotalPaise = parseDecimalToPaise(
        input.totalAmount ?? existing.totalAmount.toString()
      );
      const plan = validateAndComputeInstallmentPlan({
        totalDealPaise: nextTotalPaise,
        entryMode: input.entryMode ?? 'PERCENTAGE',
        installments: input.installments ?? [],
      });
      nextTotalDecimal = new Prisma.Decimal(paiseToDecimalString(nextTotalPaise));

      if (existing.manualPayments.length > 0) {
        throw new AuthError(
          'Cannot replace installments after payment records have been logged.',
          400
        );
      }

      await tx.paymentInstallment.deleteMany({
        where: { paymentScheduleId: existing.id },
      });

      await batchCreatePaymentInstallmentsInTx(
        tx,
        plan.map((item) => {
          const seqLabel = String(item.sequenceNumber).padStart(2, '0');
          return {
            workspaceId: context.workspaceId,
            installmentReference: `${existing.scheduleReference}-${seqLabel}`,
            paymentScheduleId: existing.id,
            clientId: existing.clientId,
            sequenceNumber: item.sequenceNumber,
            name: item.name,
            description: item.description,
            percentage: new Prisma.Decimal(
              bpsToPercentString(item.percentageBps)
            ),
            amount: new Prisma.Decimal(paiseToDecimalString(item.amountPaise)),
            dueDate: item.dueDate,
            status:
              item.dueDate < todayDate
                ? 'OVERDUE'
                : item.dueDate === todayDate
                  ? 'DUE'
                  : 'UPCOMING',
            milestoneReference: item.milestoneReference,
          };
        })
      );
    }

    await tx.paymentSchedule.update({
      where: { id: existing.id },
      data: {
        projectId: verifiedProjectId,
        dealReference:
          input.dealReference !== undefined
            ? input.dealReference?.trim() || null
            : existing.dealReference,
        serviceName: input.serviceName.trim(),
        assignedEmployeeId: verifiedEmployeeId,
        notes: input.notes ?? existing.notes,
        ...(input.templateType ? { templateType: input.templateType } : {}),
        ...(nextTotalDecimal ? { totalAmount: nextTotalDecimal } : {}),
      },
    });
  });

  await recordAuditLog({
    actor,
    action: 'finance.schedule.updated',
    targetType: 'PAYMENT_SCHEDULE',
    targetId: existing.id,
    targetLabel: `${existing.scheduleReference} — ${existing.client.name}`,
    metadata: {
      workspaceId: context.workspaceId,
      restructuredInstallments: wantsFinancialReplan,
      serviceName: input.serviceName,
    },
  });

  return getPaymentScheduleDetail(context, profile, existing.id);
}

export async function cancelPaymentSchedule(
  actor: AuthUser,
  context: FinanceAccessContextDTO,
  profile: FinanceProfileDTO,
  input: CancelPaymentScheduleInput
): Promise<PaymentScheduleDetailDTO> {
  if (!context.capabilities.includes('finance.schedules.cancel')) {
    throw new AuthError(
      'Forbidden: Only Finance Admins or Main Admins can cancel payment schedules.',
      403
    );
  }

  const existing = await prisma.paymentSchedule.findFirst({
    where: {
      id: input.scheduleId,
      workspaceId: context.workspaceId,
    },
    include: {
      client: { select: { name: true } },
    },
  });

  if (!existing) {
    throw new AuthError('Payment schedule not found in this workspace.', 404);
  }
  if (existing.status === 'CANCELLED') {
    throw new AuthError('Payment schedule is already cancelled.', 400);
  }
  if (existing.status === 'COMPLETED') {
    throw new AuthError('Completed payment schedules cannot be cancelled.', 400);
  }

  const cancelledAt = new Date();

  await prisma.$transaction(async (tx) => {
    await tx.paymentSchedule.update({
      where: { id: existing.id },
      data: {
        status: 'CANCELLED',
        cancelledById: actor.id,
        cancelledAt,
        cancellationReason: input.reason.trim(),
      },
    });

    // Preserve PAID installments historically; mark unpaid installments CANCELLED
    await tx.paymentInstallment.updateMany({
      where: {
        paymentScheduleId: existing.id,
        status: { not: 'PAID' },
      },
      data: {
        status: 'CANCELLED',
      },
    });

    await syncMilestonesForScheduleTx(tx, {
      scheduleId: existing.id,
      timezone: profile.timezone,
      locale: profile.currencyFormat,
    });
  });

  await recordAuditLog({
    actor,
    action: 'finance.schedule.cancelled',
    targetType: 'PAYMENT_SCHEDULE',
    targetId: existing.id,
    targetLabel: `${existing.scheduleReference} — ${existing.client.name}`,
    metadata: {
      workspaceId: context.workspaceId,
      previousStatus: existing.status,
      cancellationReason: input.reason.trim(),
    },
  });

  return getPaymentScheduleDetail(context, profile, existing.id);
}
