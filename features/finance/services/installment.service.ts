import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { recordAuditLog } from '@/lib/audit';
import { AuthError, type AuthUser } from '@/lib/rbac';
import type { UpdateInstallmentDetailsInput, ListInstallmentsQueryInput } from '../schemas/installment.schema';
import type {
  FinanceAccessContextDTO,
  FinanceCurrencyFormat,
  FinanceProfileDTO,
  InstallmentsListResponseDTO,
  ManualPaymentMethodType,
  ManualPaymentRecordDTO,
  ManualPaymentVerificationStatus,
  PaymentInstallmentDTO,
  PaymentInstallmentStatus,
  PaymentScheduleStatus,
} from '../types';
import {
  bpsToPercentString,
  deriveInstallmentCalculation,
  deriveScheduleStatus,
  formatCurrencyPaise,
  getTodayIsoDateInTimezone,
  paiseToDecimalString,
  parseDecimalToPaise,
  parsePercentToBps,
} from './payment-calculation.service';
import { syncMilestonesForScheduleTx } from './milestone-payment.service';

export type PrismaTxClient = Prisma.TransactionClient;

export function serializeManualPaymentRecord(
  row: {
    id: string;
    workspaceId: string;
    paymentReference: string;
    paymentScheduleId: string;
    paymentInstallmentId: string;
    clientId: string;
    amount: Prisma.Decimal;
    currency: string;
    paymentMethod: string;
    paymentSource: string;
    referenceNumber: string;
    paymentDate: string;
    proofDocumentId: string | null;
    proofLabel: string;
    verificationStatus: string;
    notes: string;
    rejectionReason: string;
    recordedById: string;
    verifiedById: string | null;
    createdAt: Date;
    verifiedAt: Date | null;
    paymentSchedule?: { scheduleReference: string };
    paymentInstallment?: { installmentReference: string; name: string };
    client?: { name: string };
    recordedBy?: { name: string };
    verifiedBy?: { name: string } | null;
    proofDocument?: { name: string } | null;
  },
  locale: FinanceCurrencyFormat,
  viewerUserId: string,
  canVerifyPayments: boolean
): ManualPaymentRecordDTO {
  const amountPaise = parseDecimalToPaise(row.amount.toString());
  const verificationStatus = (
    row.verificationStatus === 'VERIFIED' ||
    row.verificationStatus === 'REJECTED'
      ? row.verificationStatus
      : 'PENDING_VERIFICATION'
  ) as ManualPaymentVerificationStatus;

  return {
    id: row.id,
    workspaceId: row.workspaceId,
    paymentReference: row.paymentReference,
    paymentScheduleId: row.paymentScheduleId,
    scheduleReference: row.paymentSchedule?.scheduleReference ?? '',
    paymentInstallmentId: row.paymentInstallmentId,
    installmentReference: row.paymentInstallment?.installmentReference ?? '',
    installmentName: row.paymentInstallment?.name ?? '',
    clientId: row.clientId,
    clientName: row.client?.name ?? '',
    amount: paiseToDecimalString(amountPaise),
    amountPaise,
    amountDisplay: formatCurrencyPaise(amountPaise, row.currency, locale),
    currency: row.currency,
    paymentMethod: row.paymentMethod as ManualPaymentMethodType,
    paymentSource: row.paymentSource,
    referenceNumber: row.referenceNumber,
    paymentDate: row.paymentDate,
    proofDocumentId: row.proofDocumentId,
    proofDocumentName: row.proofDocument?.name ?? null,
    proofLabel: row.proofLabel,
    verificationStatus,
    notes: row.notes,
    rejectionReason: row.rejectionReason,
    recordedById: row.recordedById,
    recordedByName: row.recordedBy?.name ?? 'Unknown',
    verifiedById: row.verifiedById,
    verifiedByName: row.verifiedBy?.name ?? null,
    canCurrentUserVerify:
      canVerifyPayments &&
      verificationStatus === 'PENDING_VERIFICATION' &&
      row.recordedById !== viewerUserId,
    createdAt: row.createdAt.toISOString(),
    verifiedAt: row.verifiedAt ? row.verifiedAt.toISOString() : null,
  };
}

export function serializePaymentInstallment(
  row: {
    id: string;
    workspaceId: string;
    installmentReference: string;
    paymentScheduleId: string;
    clientId: string;
    sequenceNumber: number;
    name: string;
    description: string;
    percentage: Prisma.Decimal;
    amount: Prisma.Decimal;
    dueDate: string;
    milestoneReference: string | null;
    createdAt: Date;
    updatedAt: Date;
    paymentSchedule: {
      scheduleReference: string;
      status: string;
      currency: string;
      serviceName: string;
    };
    client: {
      name: string;
    };
    manualPayments: Array<{
      id: string;
      workspaceId: string;
      paymentReference: string;
      paymentScheduleId: string;
      paymentInstallmentId: string;
      clientId: string;
      amount: Prisma.Decimal;
      currency: string;
      paymentMethod: string;
      paymentSource: string;
      referenceNumber: string;
      paymentDate: string;
      proofDocumentId: string | null;
      proofLabel: string;
      verificationStatus: string;
      notes: string;
      rejectionReason: string;
      recordedById: string;
      verifiedById: string | null;
      createdAt: Date;
      verifiedAt: Date | null;
      recordedBy?: { name: string };
      verifiedBy?: { name: string } | null;
      proofDocument?: { name: string } | null;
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
  locale: FinanceCurrencyFormat,
  todayDate: string,
  viewerUserId: string,
  canVerifyPayments: boolean,
  includePaymentsList = false
): PaymentInstallmentDTO {
  const scheduledPaise = parseDecimalToPaise(row.amount.toString());
  const percentageBps = parsePercentToBps(row.percentage.toString());
  const scheduleStatus = row.paymentSchedule.status as PaymentScheduleStatus;
  const currency = row.paymentSchedule.currency || 'INR';

  let manualVerifiedPaise = 0;
  let pendingPaise = 0;

  for (const p of row.manualPayments) {
    const pPaise = parseDecimalToPaise(p.amount.toString());
    if (p.verificationStatus === 'VERIFIED') {
      manualVerifiedPaise += pPaise;
    } else if (p.verificationStatus === 'PENDING_VERIFICATION') {
      pendingPaise += pPaise;
    }
  }

  let gatewayCapturedPaise = 0;
  for (const t of row.transactions ?? []) {
    if (t.gatewayStatus === 'CAPTURED') {
      gatewayCapturedPaise += parseDecimalToPaise(t.amount.toString());
    }
  }

  let refundedPaise = 0;
  for (const r of row.refunds ?? []) {
    if (r.status === 'PROCESSED') {
      refundedPaise += parseDecimalToPaise(r.amount.toString());
    }
  }

  const verifiedPaidPaise = Math.max(
    0,
    manualVerifiedPaise + gatewayCapturedPaise - refundedPaise
  );

  const calc = deriveInstallmentCalculation({
    scheduledPaise,
    verifiedPaidPaise,
    pendingPaise,
    scheduleStatus,
    dueDate: row.dueDate,
    todayDate,
  });

  const serializedPayments = includePaymentsList
    ? row.manualPayments.map((p) =>
        serializeManualPaymentRecord(
          {
            ...p,
            paymentSchedule: {
              scheduleReference: row.paymentSchedule.scheduleReference,
            },
            paymentInstallment: {
              installmentReference: row.installmentReference,
              name: row.name,
            },
            client: { name: row.client.name },
          },
          locale,
          viewerUserId,
          canVerifyPayments
        )
      )
    : undefined;

  return {
    id: row.id,
    workspaceId: row.workspaceId,
    installmentReference: row.installmentReference,
    paymentScheduleId: row.paymentScheduleId,
    scheduleReference: row.paymentSchedule.scheduleReference,
    scheduleStatus,
    clientId: row.clientId,
    clientName: row.client.name,
    serviceName: row.paymentSchedule.serviceName,
    sequenceNumber: row.sequenceNumber,
    name: row.name,
    description: row.description,
    percentage: bpsToPercentString(percentageBps),
    percentageBps,
    amount: paiseToDecimalString(scheduledPaise),
    amountPaise: scheduledPaise,
    amountDisplay: formatCurrencyPaise(scheduledPaise, currency, locale),
    verifiedPaidAmount: paiseToDecimalString(verifiedPaidPaise),
    verifiedPaidPaise,
    verifiedPaidDisplay: formatCurrencyPaise(verifiedPaidPaise, currency, locale),
    manualVerifiedPaise,
    gatewayCapturedPaise,
    refundedPaise,
    pendingVerificationPaise: pendingPaise,
    pendingVerificationDisplay: formatCurrencyPaise(pendingPaise, currency, locale),
    remainingAmount: paiseToDecimalString(calc.remainingPaise),
    remainingPaise: calc.remainingPaise,
    remainingDisplay: formatCurrencyPaise(calc.remainingPaise, currency, locale),
    overduePaise: calc.overduePaise,
    overdueDisplay: formatCurrencyPaise(calc.overduePaise, currency, locale),
    completionPercent: calc.completionPercent,
    currency,
    dueDate: row.dueDate,
    status: calc.effectiveStatus,
    milestoneReference: row.milestoneReference,
    manualPaymentsCount: row.manualPayments.length,
    manualPayments: serializedPayments,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/**
 * Recomputes installment and parent schedule statuses from verified payment records
 * inside an active Prisma transaction.
 */
export async function recalculateScheduleStatusesTx(
  tx: PrismaTxClient,
  scheduleId: string,
  timezone: string
): Promise<PaymentScheduleStatus> {
  const schedule = await tx.paymentSchedule.findUnique({
    where: { id: scheduleId },
    include: {
      installments: {
        orderBy: { sequenceNumber: 'asc' },
        include: {
          manualPayments: {
            select: {
              amount: true,
              verificationStatus: true,
            },
          },
          transactions: {
            select: {
              amount: true,
              gatewayStatus: true,
            },
          },
          refunds: {
            select: {
              amount: true,
              status: true,
            },
          },
        },
      },
    },
  });

  if (!schedule) {
    throw new AuthError('Payment schedule not found during recalculation.', 404);
  }

  const todayDate = getTodayIsoDateInTimezone(timezone);
  const currentScheduleStatus = schedule.status as PaymentScheduleStatus;
  const installmentStatuses: PaymentInstallmentStatus[] = [];
  let totalVerifiedPaidPaise = 0;

  for (const inst of schedule.installments) {
    const scheduledPaise = parseDecimalToPaise(inst.amount.toString());
    let instManualPaise = 0;
    let instPendingPaise = 0;

    for (const pay of inst.manualPayments) {
      const pPaise = parseDecimalToPaise(pay.amount.toString());
      if (pay.verificationStatus === 'VERIFIED') {
        instManualPaise += pPaise;
      } else if (pay.verificationStatus === 'PENDING_VERIFICATION') {
        instPendingPaise += pPaise;
      }
    }

    const instGatewayPaise = inst.transactions
      .filter((t) => t.gatewayStatus === 'CAPTURED')
      .reduce((sum, t) => sum + parseDecimalToPaise(t.amount.toString()), 0);
    const instRefundedPaise = inst.refunds
      .filter((r) => r.status === 'PROCESSED')
      .reduce((sum, r) => sum + parseDecimalToPaise(r.amount.toString()), 0);

    const instVerifiedPaise = Math.max(
      0,
      instManualPaise + instGatewayPaise - instRefundedPaise
    );

    totalVerifiedPaidPaise += instVerifiedPaise;

    const calc = deriveInstallmentCalculation({
      scheduledPaise,
      verifiedPaidPaise: instVerifiedPaise,
      pendingPaise: instPendingPaise,
      scheduleStatus: currentScheduleStatus,
      dueDate: inst.dueDate,
      todayDate,
    });

    installmentStatuses.push(calc.effectiveStatus);

    if (inst.status !== calc.effectiveStatus) {
      await tx.paymentInstallment.update({
        where: { id: inst.id },
        data: { status: calc.effectiveStatus },
      });
    }

    if (
      calc.effectiveStatus === 'PAID' ||
      calc.effectiveStatus === 'CANCELLED'
    ) {
      const cancelReason =
        calc.effectiveStatus === 'PAID'
          ? 'Installment settled in full; pending payment reminders automatically cancelled.'
          : 'Installment/schedule cancelled; pending payment reminders automatically cancelled.';

      const cancelledJobs = await tx.financeReminderJob.updateMany({
        where: {
          workspaceId: schedule.workspaceId,
          paymentInstallmentId: inst.id,
          status: { in: ['SCHEDULED', 'FAILED'] },
        },
        data: {
          status: 'CANCELLED',
          nextRetryAt: null,
          lockedAt: null,
          workerToken: null,
          skipOrCancelReason: cancelReason,
        },
      });

      if (cancelledJobs.count > 0) {
        await tx.financeCollectionActivity.create({
          data: {
            workspaceId: schedule.workspaceId,
            clientId: schedule.clientId,
            paymentScheduleId: schedule.id,
            paymentInstallmentId: inst.id,
            activityType:
              calc.effectiveStatus === 'PAID'
                ? 'PAYMENT_RECEIVED'
                : 'REMINDER_CANCELLED',
            summary: `${cancelledJobs.count} scheduled reminder(s) cancelled`,
            notes: cancelReason,
            actorName: 'Finance Ledger Sync',
          },
        });
      }
    }
  }

  const nextScheduleStatus = deriveScheduleStatus({
    currentStatus: currentScheduleStatus,
    installmentStatuses,
    totalVerifiedPaidPaise,
  });

  if (schedule.status !== nextScheduleStatus) {
    await tx.paymentSchedule.update({
      where: { id: schedule.id },
      data: { status: nextScheduleStatus },
    });
  }

  await syncMilestonesForScheduleTx(tx, {
    scheduleId: schedule.id,
    timezone,
  });

  return nextScheduleStatus;
}

export async function listInstallmentsForWorkspace(
  context: FinanceAccessContextDTO,
  profile: FinanceProfileDTO,
  query: ListInstallmentsQueryInput
): Promise<InstallmentsListResponseDTO> {
  const todayDate = getTodayIsoDateInTimezone(profile.timezone);

  const [rows, pendingRows, clientRows, docRows] = await Promise.all([
    prisma.paymentInstallment.findMany({
      where: {
        workspaceId: context.workspaceId,
        ...(query.clientId !== 'ALL' ? { clientId: query.clientId } : {}),
        ...(query.dueFrom || query.dueTo
          ? {
              dueDate: {
                ...(query.dueFrom ? { gte: query.dueFrom } : {}),
                ...(query.dueTo ? { lte: query.dueTo } : {}),
              },
            }
          : {}),
      },
      include: {
        paymentSchedule: {
          select: {
            scheduleReference: true,
            status: true,
            currency: true,
            serviceName: true,
          },
        },
        client: {
          select: { name: true },
        },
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
      orderBy: [{ dueDate: 'asc' }, { sequenceNumber: 'asc' }],
    }),
    prisma.manualPaymentRecord.findMany({
      where: {
        workspaceId: context.workspaceId,
        verificationStatus: 'PENDING_VERIFICATION',
      },
      orderBy: { createdAt: 'desc' },
      include: {
        paymentSchedule: { select: { scheduleReference: true } },
        paymentInstallment: { select: { installmentReference: true, name: true } },
        client: { select: { name: true } },
        recordedBy: { select: { name: true } },
        verifiedBy: { select: { name: true } },
        proofDocument: { select: { name: true } },
      },
    }),
    prisma.driveClient.findMany({
      where: { workspaceId: context.workspaceId },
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
    prisma.driveDocument.findMany({
      where: {
        workspaceId: context.workspaceId,
        isArchived: false,
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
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

  let items = rows.map((row) =>
    serializePaymentInstallment(
      row,
      profile.currencyFormat,
      todayDate,
      context.userId,
      context.canVerifyManualPayments,
      true
    )
  );

  const searchLower = query.search.trim().toLowerCase();
  if (searchLower) {
    items = items.filter(
      (item) =>
        item.installmentReference.toLowerCase().includes(searchLower) ||
        item.scheduleReference.toLowerCase().includes(searchLower) ||
        item.clientName.toLowerCase().includes(searchLower) ||
        item.name.toLowerCase().includes(searchLower)
    );
  }

  if (query.status !== 'ALL') {
    items = items.filter((item) => item.status === query.status);
  }

  items.sort((a, b) => {
    const dir = query.sortDir === 'desc' ? -1 : 1;
    if (query.sortBy === 'amount') {
      return (a.amountPaise - b.amountPaise) * dir;
    }
    if (query.sortBy === 'remainingAmount') {
      return (a.remainingPaise - b.remainingPaise) * dir;
    }
    return a.dueDate.localeCompare(b.dueDate) * dir;
  });

  const totalCount = items.length;
  const start = (query.page - 1) * query.pageSize;
  const paged = items.slice(start, start + query.pageSize);

  const pendingPayments = pendingRows.map((p) =>
    serializeManualPaymentRecord(
      p,
      profile.currencyFormat,
      context.userId,
      context.canVerifyManualPayments
    )
  );

  return {
    context,
    profile,
    items: paged,
    pendingPayments,
    totalCount,
    page: query.page,
    pageSize: query.pageSize,
    clients: clientRows,
    proofDocs: docRows.map((d) => ({
      id: d.id,
      name: d.name,
      clientId: d.clientId,
      folderPath: d.folder.path,
      sizeBytes: d.sizeBytes,
      storageProvider: d.storageProvider,
    })),
  };
}

export async function updateInstallmentDetails(
  actor: AuthUser,
  context: FinanceAccessContextDTO,
  profile: FinanceProfileDTO,
  input: UpdateInstallmentDetailsInput
): Promise<PaymentInstallmentDTO> {
  if (!context.capabilities.includes('finance.installments.manage')) {
    throw new AuthError(
      'Forbidden: Only authorized Finance Admins can edit installment details.',
      403
    );
  }

  const existing = await prisma.paymentInstallment.findFirst({
    where: {
      id: input.installmentId,
      workspaceId: context.workspaceId,
    },
    include: {
      paymentSchedule: {
        select: { id: true, status: true, scheduleReference: true },
      },
    },
  });

  if (!existing) {
    throw new AuthError('Payment installment not found in this workspace.', 404);
  }
  if (existing.paymentSchedule.status === 'CANCELLED') {
    throw new AuthError(
      'Cannot modify installments belonging to a cancelled payment schedule.',
      400
    );
  }

  await prisma.$transaction(async (tx) => {
    await tx.paymentInstallment.update({
      where: { id: existing.id },
      data: {
        name: input.name,
        description: input.description ?? '',
        dueDate: input.dueDate,
        milestoneReference: input.milestoneReference?.trim() || null,
      },
    });
    await recalculateScheduleStatusesTx(
      tx,
      existing.paymentScheduleId,
      profile.timezone
    );
  });

  await recordAuditLog({
    actor,
    action: 'finance.installment.updated',
    targetType: 'PAYMENT_INSTALLMENT',
    targetId: existing.id,
    targetLabel: `${existing.installmentReference} — ${input.name}`,
    metadata: {
      workspaceId: context.workspaceId,
      scheduleId: existing.paymentScheduleId,
      scheduleReference: existing.paymentSchedule.scheduleReference,
      previousDueDate: existing.dueDate,
      newDueDate: input.dueDate,
      milestoneReference: input.milestoneReference || null,
    },
  });

  const reloaded = await prisma.paymentInstallment.findUniqueOrThrow({
    where: { id: existing.id },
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
    },
  });

  return serializePaymentInstallment(
    reloaded,
    profile.currencyFormat,
    getTodayIsoDateInTimezone(profile.timezone),
    context.userId,
    context.canVerifyManualPayments,
    true
  );
}
