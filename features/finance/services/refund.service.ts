import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { recordAuditLog } from '@/lib/audit';
import { NotificationDispatcherService } from '@/features/notifications/services';
import { AuthError, type AuthUser } from '@/lib/rbac';
import type {
  InitiateRefundInput,
  ListRefundsQueryInput,
  ModerateRefundInput,
  RequestRefundInput,
} from '../schemas/refund.schema';
import type {
  FinanceAccessContextDTO,
  FinanceCurrencyFormat,
  FinanceProfileDTO,
  PaymentRefundDTO,
  PaymentRefundStatus,
  RefundsListResponseDTO,
} from '../types';
import { recalculateScheduleStatusesTx, type PrismaTxClient } from './installment.service';
import {
  formatCurrencyPaise,
  paiseToDecimalString,
  parseDecimalToPaise,
} from './payment-calculation.service';
import {
  createOfficialRazorpayClient,
  inspectRazorpayConfig,
  redactGatewayError,
  type RazorpayGatewayClient,
} from './razorpay.service';

async function generateNextRefundRefTx(
  tx: PrismaTxClient,
  workspaceId: string
): Promise<string> {
  const year = new Date().getUTCFullYear();
  const prefix = `RFD-${year}-`;
  const latest = await tx.paymentRefund.findFirst({
    where: { workspaceId, refundReference: { startsWith: prefix } },
    orderBy: { refundReference: 'desc' },
    select: { refundReference: true },
  });
  let nextNum = 1;
  if (latest?.refundReference) {
    const parsed = Number.parseInt(
      latest.refundReference.slice(prefix.length),
      10
    );
    if (Number.isFinite(parsed) && parsed >= 1) nextNum = parsed + 1;
  }
  return `${prefix}${String(nextNum).padStart(4, '0')}`;
}

export function assertRefundRequestEligible(params: {
  gatewayStatus: string;
  capturedPaise: number;
  refundAmountPaise: number;
  existingRefunds: Array<{ amountPaise: number; status: string }>;
}): void {
  if (params.gatewayStatus !== 'CAPTURED') {
    throw new AuthError(
      'Refunds can only be requested against CAPTURED Razorpay payments.',
      400
    );
  }
  if (params.refundAmountPaise <= 0) {
    throw new AuthError('Refund amount must be greater than zero.', 400);
  }

  // Block duplicate active request on the same captured payment while another refund is awaiting approval/processing
  const hasInFlightRefund = params.existingRefunds.some(
    (r) =>
      r.status === 'REQUESTED' ||
      r.status === 'APPROVED' ||
      r.status === 'PROCESSING'
  );
  if (hasInFlightRefund) {
    throw new AuthError(
      'An active refund request/processing entry already exists for this payment. Resolve it before opening another.',
      409
    );
  }

  const allocatedRefundsPaise = params.existingRefunds
    .filter(
      (r) =>
        r.status === 'REQUESTED' ||
        r.status === 'APPROVED' ||
        r.status === 'PROCESSING' ||
        r.status === 'PROCESSED'
    )
    .reduce((sum, r) => sum + r.amountPaise, 0);

  const refundableRemainingPaise = Math.max(
    0,
    params.capturedPaise - allocatedRefundsPaise
  );

  if (params.refundAmountPaise > refundableRemainingPaise) {
    throw new AuthError(
      `Refund amount exceeds refundable captured balance (${paiseToDecimalString(refundableRemainingPaise)}).`,
      400
    );
  }
}

export function assertRefundApprovalAllowed(params: {
  currentStatus: string;
  requestedById: string;
  actorId: string;
}): void {
  if (params.currentStatus !== 'REQUESTED') {
    throw new AuthError(
      `Only REQUESTED refunds can be approved or rejected (current status: ${params.currentStatus}).`,
      400
    );
  }
  if (params.requestedById === params.actorId) {
    throw new AuthError(
      'Segregation of duties: you cannot approve or reject a refund request that you submitted yourself.',
      403
    );
  }
}

function serializePaymentRefund(
  row: {
    id: string;
    workspaceId: string;
    refundReference: string;
    paymentTransactionId: string;
    razorpayRefundId: string | null;
    paymentScheduleId: string;
    paymentInstallmentId: string;
    clientId: string;
    amount: Prisma.Decimal;
    currency: string;
    reason: string;
    status: string;
    rejectionReason: string;
    failureReason: string;
    requestedById: string;
    approvedById: string | null;
    initiatedById: string | null;
    approvedAt: Date | null;
    initiatedAt: Date | null;
    processedAt: Date | null;
    createdAt: Date;
    paymentTransaction: {
      internalReference: string;
      razorpayPaymentId: string;
    };
    paymentSchedule: { scheduleReference: string };
    paymentInstallment: { installmentReference: string };
    client: { name: string };
    requestedBy: { name: string };
    approvedBy?: { name: string } | null;
    initiatedBy?: { name: string } | null;
  },
  locale: FinanceCurrencyFormat,
  viewerUserId: string,
  canApproveRefunds: boolean,
  canInitiateRefunds: boolean
): PaymentRefundDTO {
  const amountPaise = parseDecimalToPaise(row.amount.toString());
  const status = row.status as PaymentRefundStatus;

  return {
    id: row.id,
    workspaceId: row.workspaceId,
    refundReference: row.refundReference,
    paymentTransactionId: row.paymentTransactionId,
    transactionReference: row.paymentTransaction.internalReference,
    razorpayPaymentId: row.paymentTransaction.razorpayPaymentId,
    razorpayRefundId: row.razorpayRefundId,
    paymentScheduleId: row.paymentScheduleId,
    scheduleReference: row.paymentSchedule.scheduleReference,
    paymentInstallmentId: row.paymentInstallmentId,
    installmentReference: row.paymentInstallment.installmentReference,
    clientId: row.clientId,
    clientName: row.client.name,
    amount: paiseToDecimalString(amountPaise),
    amountPaise,
    amountDisplay: formatCurrencyPaise(amountPaise, row.currency, locale),
    currency: row.currency,
    reason: row.reason,
    status,
    rejectionReason: row.rejectionReason,
    failureReason: row.failureReason,
    requestedById: row.requestedById,
    requestedByName: row.requestedBy.name,
    approvedById: row.approvedById,
    approvedByName: row.approvedBy?.name ?? null,
    initiatedById: row.initiatedById,
    initiatedByName: row.initiatedBy?.name ?? null,
    canCurrentUserApprove:
      canApproveRefunds &&
      status === 'REQUESTED' &&
      row.requestedById !== viewerUserId,
    canCurrentUserInitiate:
      canInitiateRefunds && status === 'APPROVED' && !row.razorpayRefundId,
    approvedAt: row.approvedAt ? row.approvedAt.toISOString() : null,
    initiatedAt: row.initiatedAt ? row.initiatedAt.toISOString() : null,
    processedAt: row.processedAt ? row.processedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function listRefundsForWorkspace(
  context: FinanceAccessContextDTO,
  profile: FinanceProfileDTO,
  query: ListRefundsQueryInput
): Promise<RefundsListResponseDTO> {
  const razorpayStatus = inspectRazorpayConfig();
  const locale = profile.currencyFormat;

  const [refundRows, capturedTxRows] = await Promise.all([
    prisma.paymentRefund.findMany({
      where: {
        workspaceId: context.workspaceId,
        ...(query.status !== 'ALL' ? { status: query.status } : {}),
      },
      include: {
        paymentTransaction: {
          select: { internalReference: true, razorpayPaymentId: true },
        },
        paymentSchedule: { select: { scheduleReference: true } },
        paymentInstallment: { select: { installmentReference: true } },
        client: { select: { name: true } },
        requestedBy: { select: { name: true } },
        approvedBy: { select: { name: true } },
        initiatedBy: { select: { name: true } },
      },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.paymentTransaction.findMany({
      where: {
        workspaceId: context.workspaceId,
        gatewayStatus: 'CAPTURED',
      },
      include: {
        client: { select: { name: true } },
        paymentSchedule: { select: { scheduleReference: true } },
        paymentInstallment: { select: { installmentReference: true } },
        refunds: {
          where: {
            status: { in: ['REQUESTED', 'APPROVED', 'PROCESSING', 'PROCESSED'] },
          },
          select: { amount: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    }),
  ]);

  let items = refundRows.map((r) =>
    serializePaymentRefund(
      r,
      locale,
      context.userId,
      context.canApproveRefunds,
      context.canInitiateRefunds
    )
  );

  const q = query.search.trim().toLowerCase();
  if (q) {
    items = items.filter(
      (i) =>
        i.refundReference.toLowerCase().includes(q) ||
        i.transactionReference.toLowerCase().includes(q) ||
        i.razorpayPaymentId.toLowerCase().includes(q) ||
        (i.razorpayRefundId ?? '').toLowerCase().includes(q) ||
        i.clientName.toLowerCase().includes(q)
    );
  }

  const refundableTransactions = capturedTxRows
    .map((tx) => {
      const capturedPaise = parseDecimalToPaise(tx.amount.toString());
      const allocatedPaise = tx.refunds.reduce(
        (s, r) => s + parseDecimalToPaise(r.amount.toString()),
        0
      );
      const refundableRemainingPaise = Math.max(
        0,
        capturedPaise - allocatedPaise
      );
      return {
        id: tx.id,
        internalReference: tx.internalReference,
        razorpayPaymentId: tx.razorpayPaymentId,
        clientName: tx.client.name,
        scheduleReference: tx.paymentSchedule.scheduleReference,
        installmentReference: tx.paymentInstallment.installmentReference,
        capturedAmountDisplay: formatCurrencyPaise(
          capturedPaise,
          tx.currency,
          locale
        ),
        refundableRemainingPaise,
        refundableRemainingDisplay: formatCurrencyPaise(
          refundableRemainingPaise,
          tx.currency,
          locale
        ),
        currency: tx.currency,
      };
    })
    .filter((t) => t.refundableRemainingPaise > 0);

  return {
    context,
    profile,
    razorpayStatus,
    items,
    refundableTransactions,
    summary: {
      pendingCount: refundRows.filter((r) => r.status === 'REQUESTED').length,
      approvedCount: refundRows.filter((r) => r.status === 'APPROVED').length,
      processingCount: refundRows.filter((r) => r.status === 'PROCESSING')
        .length,
      processedCount: refundRows.filter((r) => r.status === 'PROCESSED').length,
      failedOrRejectedCount: refundRows.filter(
        (r) =>
          r.status === 'FAILED' ||
          r.status === 'REJECTED' ||
          r.status === 'CANCELLED'
      ).length,
    },
  };
}

export async function requestPaymentRefund(
  actor: AuthUser,
  context: FinanceAccessContextDTO,
  profile: FinanceProfileDTO,
  input: RequestRefundInput
): Promise<PaymentRefundDTO> {
  if (!context.capabilities.includes('finance.refunds.request')) {
    throw new AuthError(
      'Forbidden: You do not have permission to request payment refunds.',
      403
    );
  }

  const refundAmountPaise = parseDecimalToPaise(input.amount);

  const created = await prisma.$transaction(async (tx) => {
    const gatewayTx = await tx.paymentTransaction.findFirst({
      where: {
        id: input.paymentTransactionId,
        workspaceId: context.workspaceId,
      },
      include: {
        refunds: {
          select: { amount: true, status: true },
        },
      },
    });

    if (!gatewayTx) {
      throw new AuthError(
        'Captured gateway transaction not found in this workspace.',
        404
      );
    }

    const capturedPaise = parseDecimalToPaise(gatewayTx.amount.toString());
    assertRefundRequestEligible({
      gatewayStatus: gatewayTx.gatewayStatus,
      capturedPaise,
      refundAmountPaise,
      existingRefunds: gatewayTx.refunds.map((r) => ({
        amountPaise: parseDecimalToPaise(r.amount.toString()),
        status: r.status,
      })),
    });

    const refundReference = await generateNextRefundRefTx(
      tx,
      context.workspaceId
    );

    return tx.paymentRefund.create({
      data: {
        workspaceId: context.workspaceId,
        refundReference,
        paymentTransactionId: gatewayTx.id,
        paymentScheduleId: gatewayTx.paymentScheduleId,
        paymentInstallmentId: gatewayTx.paymentInstallmentId,
        clientId: gatewayTx.clientId,
        amount: new Prisma.Decimal(paiseToDecimalString(refundAmountPaise)),
        currency: gatewayTx.currency,
        reason: input.reason.trim(),
        status: 'REQUESTED',
        requestedById: actor.id,
      },
      include: {
        paymentTransaction: {
          select: { internalReference: true, razorpayPaymentId: true },
        },
        paymentSchedule: { select: { scheduleReference: true } },
        paymentInstallment: { select: { installmentReference: true } },
        client: { select: { name: true } },
        requestedBy: { select: { name: true } },
        approvedBy: { select: { name: true } },
        initiatedBy: { select: { name: true } },
      },
    });
  });

  await recordAuditLog({
    actor,
    action: 'finance.refund.requested',
    targetType: 'PAYMENT_REFUND',
    targetId: created.id,
    targetLabel: `${created.refundReference} — ${paiseToDecimalString(refundAmountPaise)} ${created.currency}`,
    metadata: {
      workspaceId: context.workspaceId,
      paymentTransactionId: created.paymentTransactionId,
      razorpayPaymentId: created.paymentTransaction.razorpayPaymentId,
      amount: paiseToDecimalString(refundAmountPaise),
    },
  });

  await NotificationDispatcherService.dispatchToFinanceApprovers({
    workspaceId: context.workspaceId,
    actorId: actor.id,
    category: 'FINANCE',
    eventType: 'FINANCE_REFUND_REQUESTED',
    severity: 'WARNING',
    title: `Refund approval requested: ${created.refundReference}`,
    message: `${actor.name} requested a refund of ${paiseToDecimalString(refundAmountPaise)} ${created.currency} (${created.paymentTransaction.internalReference}).`,
    link: '/finance/refunds',
    targetId: created.id,
    targetType: 'payment_refund',
    idempotencyKey: `finance-refund-requested:${created.id}`,
  });

  return serializePaymentRefund(
    created,
    profile.currencyFormat,
    context.userId,
    context.canApproveRefunds,
    context.canInitiateRefunds
  );
}

export async function moderatePaymentRefund(
  actor: AuthUser,
  context: FinanceAccessContextDTO,
  profile: FinanceProfileDTO,
  input: ModerateRefundInput
): Promise<PaymentRefundDTO> {
  if (!context.capabilities.includes('finance.refunds.approve')) {
    throw new AuthError(
      'Forbidden: Only authorized Finance Admins or Main Admins can approve or reject refunds.',
      403
    );
  }

  const existing = await prisma.paymentRefund.findFirst({
    where: { id: input.refundId, workspaceId: context.workspaceId },
  });
  if (!existing) {
    throw new AuthError('Refund request not found in this workspace.', 404);
  }

  assertRefundApprovalAllowed({
    currentStatus: existing.status,
    requestedById: existing.requestedById,
    actorId: actor.id,
  });

  const nextStatus = input.action === 'APPROVE' ? 'APPROVED' : 'REJECTED';

  const updated = await prisma.paymentRefund.update({
    where: { id: existing.id },
    data: {
      status: nextStatus,
      approvedById: actor.id,
      approvedAt: new Date(),
      ...(input.action === 'REJECT'
        ? { rejectionReason: input.reason.trim() }
        : {}),
    },
    include: {
      paymentTransaction: {
        select: { internalReference: true, razorpayPaymentId: true },
      },
      paymentSchedule: { select: { scheduleReference: true } },
      paymentInstallment: { select: { installmentReference: true } },
      client: { select: { name: true } },
      requestedBy: { select: { name: true } },
      approvedBy: { select: { name: true } },
      initiatedBy: { select: { name: true } },
    },
  });

  await recordAuditLog({
    actor,
    action:
      input.action === 'APPROVE'
        ? 'finance.refund.approved'
        : 'finance.refund.rejected',
    targetType: 'PAYMENT_REFUND',
    targetId: updated.id,
    targetLabel: `${updated.refundReference} (${nextStatus})`,
    metadata: {
      workspaceId: context.workspaceId,
      action: input.action,
      reason: input.reason || '',
    },
  });

  await NotificationDispatcherService.dispatch({
    workspaceId: context.workspaceId,
    recipientIds: [updated.requestedById],
    actorId: actor.id,
    category: 'FINANCE',
    eventType:
      input.action === 'APPROVE'
        ? 'FINANCE_REFUND_APPROVED'
        : 'FINANCE_REFUND_REJECTED',
    severity: input.action === 'APPROVE' ? 'SUCCESS' : 'WARNING',
    title:
      input.action === 'APPROVE'
        ? `Refund approved: ${updated.refundReference}`
        : `Refund rejected: ${updated.refundReference}`,
    message: `${actor.name} ${input.action === 'APPROVE' ? 'approved' : 'rejected'} refund request ${updated.refundReference}.`,
    link: '/finance/refunds',
    targetId: updated.id,
    targetType: 'payment_refund',
    idempotencyKey: `finance-refund-moderated:${updated.id}:${nextStatus}`,
  });

  return serializePaymentRefund(
    updated,
    profile.currencyFormat,
    context.userId,
    context.canApproveRefunds,
    context.canInitiateRefunds
  );
}

export async function initiateGatewayRefund(
  actor: AuthUser,
  context: FinanceAccessContextDTO,
  profile: FinanceProfileDTO,
  input: InitiateRefundInput,
  gatewayOverride?: RazorpayGatewayClient
): Promise<PaymentRefundDTO> {
  if (!context.capabilities.includes('finance.refunds.initiate')) {
    throw new AuthError(
      'Forbidden: Only authorized Finance Admins or Main Admins can initiate Razorpay refunds.',
      403
    );
  }

  const config = inspectRazorpayConfig();
  if (!gatewayOverride && !config.isConfigured) {
    throw new AuthError(config.message, 400);
  }

  const existing = await prisma.paymentRefund.findFirst({
    where: { id: input.refundId, workspaceId: context.workspaceId },
    include: {
      paymentTransaction: {
        select: {
          id: true,
          internalReference: true,
          razorpayPaymentId: true,
          gatewayStatus: true,
        },
      },
    },
  });

  if (!existing) {
    throw new AuthError('Refund request not found.', 404);
  }
  if (existing.status !== 'APPROVED') {
    throw new AuthError(
      `Refund must be APPROVED before gateway initiation (current status: ${existing.status}).`,
      400
    );
  }
  if (existing.razorpayRefundId) {
    throw new AuthError(
      `Duplicate gateway refund prevented: Razorpay refund ${existing.razorpayRefundId} already exists.`,
      409
    );
  }
  if (existing.paymentTransaction.gatewayStatus !== 'CAPTURED') {
    throw new AuthError(
      'Cannot refund a payment that is not CAPTURED.',
      400
    );
  }

  const refundPaise = parseDecimalToPaise(existing.amount.toString());
  const gateway = gatewayOverride ?? createOfficialRazorpayClient();

  try {
    const gatewayRefund = await gateway.payments.refund(
      existing.paymentTransaction.razorpayPaymentId,
      {
        amount: refundPaise,
        speed: 'normal',
        receipt: existing.refundReference,
        notes: {
          workspaceId: context.workspaceId,
          refundReference: existing.refundReference,
          reason: existing.reason.slice(0, 200),
        },
      }
    );

    // Only mark PROCESSED immediately if gateway confirms status === 'processed'
    const nextStatus =
      gatewayRefund.status === 'processed' ? 'PROCESSED' : 'PROCESSING';
    const now = new Date();

    const updated = await prisma.$transaction(async (tx) => {
      const row = await tx.paymentRefund.update({
        where: { id: existing.id },
        data: {
          razorpayRefundId: gatewayRefund.id,
          status: nextStatus,
          initiatedById: actor.id,
          initiatedAt: now,
          ...(nextStatus === 'PROCESSED' ? { processedAt: now } : {}),
        },
        include: {
          paymentTransaction: {
            select: { internalReference: true, razorpayPaymentId: true },
          },
          paymentSchedule: { select: { scheduleReference: true } },
          paymentInstallment: { select: { installmentReference: true } },
          client: { select: { name: true } },
          requestedBy: { select: { name: true } },
          approvedBy: { select: { name: true } },
          initiatedBy: { select: { name: true } },
        },
      });

      if (nextStatus === 'PROCESSED') {
        await recalculateScheduleStatusesTx(
          tx,
          row.paymentScheduleId,
          profile.timezone
        );
      }

      return row;
    });

    await recordAuditLog({
      actor,
      action: 'finance.refund.initiated',
      targetType: 'PAYMENT_REFUND',
      targetId: updated.id,
      targetLabel: `${updated.refundReference} -> ${gatewayRefund.id} (${nextStatus})`,
      metadata: {
        workspaceId: context.workspaceId,
        razorpayRefundId: gatewayRefund.id,
        razorpayPaymentId: existing.paymentTransaction.razorpayPaymentId,
        amount: paiseToDecimalString(refundPaise),
        status: nextStatus,
      },
    });

    await NotificationDispatcherService.dispatch({
      workspaceId: context.workspaceId,
      recipientIds: [updated.requestedById, updated.approvedById].filter(
        (id): id is string => Boolean(id)
      ),
      actorId: actor.id,
      category: 'FINANCE',
      eventType: 'FINANCE_REFUND_INITIATED',
      severity: 'SUCCESS',
      title: `Gateway refund initiated: ${updated.refundReference}`,
      message: `${actor.name} initiated gateway refund ${updated.refundReference} (${paiseToDecimalString(refundPaise)} ${updated.currency}, ${nextStatus}).`,
      link: '/finance/refunds',
      targetId: updated.id,
      targetType: 'payment_refund',
      idempotencyKey: `finance-refund-initiated:${updated.id}`,
    });

    return serializePaymentRefund(
      updated,
      profile.currencyFormat,
      context.userId,
      context.canApproveRefunds,
      context.canInitiateRefunds
    );
  } catch (err) {
    const safeReason = redactGatewayError(err);
    await prisma.paymentRefund.update({
      where: { id: existing.id },
      data: {
        status: 'FAILED',
        initiatedById: actor.id,
        initiatedAt: new Date(),
        failureReason: safeReason,
      },
    });
    throw new AuthError(`Razorpay refund failed: ${safeReason}`, 502);
  }
}
