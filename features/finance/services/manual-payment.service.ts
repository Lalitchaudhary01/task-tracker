import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { recordAuditLog } from '@/lib/audit';
import { NotificationDispatcherService } from '@/features/notifications/services';
import { AuthError, type AuthUser } from '@/lib/rbac';
import type {
  RecordManualPaymentInput,
  RejectManualPaymentInput,
  VerifyManualPaymentInput,
} from '../schemas/manual-payment.schema';
import type {
  FinanceAccessContextDTO,
  FinanceProfileDTO,
  ManualPaymentRecordDTO,
} from '../types';
import {
  paiseToDecimalString,
  parseDecimalToPaise,
} from './payment-calculation.service';
import {
  recalculateScheduleStatusesTx,
  serializeManualPaymentRecord,
  type PrismaTxClient,
} from './installment.service';

async function generateNextManualPaymentReferenceTx(
  tx: PrismaTxClient,
  workspaceId: string
): Promise<string> {
  const year = new Date().getUTCFullYear();
  const prefix = `MP-${year}-`;
  const latest = await tx.manualPaymentRecord.findFirst({
    where: {
      workspaceId,
      paymentReference: { startsWith: prefix },
    },
    orderBy: { paymentReference: 'desc' },
    select: { paymentReference: true },
  });

  let nextNum = 1;
  if (latest?.paymentReference) {
    const parsed = Number.parseInt(latest.paymentReference.slice(prefix.length), 10);
    if (Number.isFinite(parsed) && parsed >= 1) {
      nextNum = parsed + 1;
    }
  }
  return `${prefix}${String(nextNum).padStart(4, '0')}`;
}

export async function recordManualPayment(
  actor: AuthUser,
  context: FinanceAccessContextDTO,
  profile: FinanceProfileDTO,
  input: RecordManualPaymentInput
): Promise<ManualPaymentRecordDTO> {
  if (!context.capabilities.includes('finance.payments.record')) {
    throw new AuthError(
      'Forbidden: You do not have permission to record manual payments.',
      403
    );
  }

  const amountPaise = parseDecimalToPaise(input.amount);
  if (amountPaise <= 0) {
    throw new AuthError('Payment amount must be greater than zero.', 400);
  }

  const created = await prisma.$transaction(async (tx) => {
    const installment = await tx.paymentInstallment.findFirst({
      where: {
        id: input.paymentInstallmentId,
        workspaceId: context.workspaceId,
      },
      include: {
        paymentSchedule: {
          select: {
            id: true,
            scheduleReference: true,
            status: true,
            currency: true,
          },
        },
        client: {
          select: { id: true, name: true },
        },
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
    });

    if (!installment) {
      throw new AuthError(
        'Target payment installment was not found in this workspace.',
        404
      );
    }

    if (
      installment.paymentSchedule.status === 'DRAFT' ||
      installment.paymentSchedule.status === 'CANCELLED' ||
      installment.paymentSchedule.status === 'COMPLETED'
    ) {
      throw new AuthError(
        `Cannot record payments against a ${installment.paymentSchedule.status.toLowerCase()} schedule.`,
        400
      );
    }

    const scheduledPaise = parseDecimalToPaise(installment.amount.toString());
    const manualAllocatedPaise = installment.manualPayments
      .filter(
        (p) =>
          p.verificationStatus === 'VERIFIED' ||
          p.verificationStatus === 'PENDING_VERIFICATION'
      )
      .reduce((sum, p) => sum + parseDecimalToPaise(p.amount.toString()), 0);
    const gatewayCapturedPaise = installment.transactions
      .filter((t) => t.gatewayStatus === 'CAPTURED')
      .reduce((sum, t) => sum + parseDecimalToPaise(t.amount.toString()), 0);
    const refundedPaise = installment.refunds
      .filter((r) => r.status === 'PROCESSED')
      .reduce((sum, r) => sum + parseDecimalToPaise(r.amount.toString()), 0);
    const allocatedPaise = Math.max(
      0,
      manualAllocatedPaise + gatewayCapturedPaise - refundedPaise
    );

    const remainingAllocatablePaise = Math.max(0, scheduledPaise - allocatedPaise);
    if (amountPaise > remainingAllocatablePaise) {
      throw new AuthError(
        `Over-allocation rejected: remaining allocatable balance for ${installment.installmentReference} (accounting for pending and verified entries) is ${paiseToDecimalString(remainingAllocatablePaise)} ${installment.paymentSchedule.currency}.`,
        400
      );
    }

    let verifiedProofDocId: string | null = null;
    let verifiedProofLabel = input.proofLabel?.trim() || '';
    if (input.proofDocumentId) {
      const doc = await tx.driveDocument.findFirst({
        where: {
          id: input.proofDocumentId,
          workspaceId: context.workspaceId,
          clientId: installment.clientId,
          isArchived: false,
        },
        select: { id: true, name: true },
      });
      if (!doc) {
        throw new AuthError(
          'Selected Drive proof document does not belong to this client or workspace.',
          404
        );
      }
      verifiedProofDocId = doc.id;
      if (!verifiedProofLabel) {
        verifiedProofLabel = doc.name;
      }
    }

    const paymentReference = await generateNextManualPaymentReferenceTx(
      tx,
      context.workspaceId
    );

    const row = await tx.manualPaymentRecord.create({
      data: {
        workspaceId: context.workspaceId,
        paymentReference,
        paymentScheduleId: installment.paymentScheduleId,
        paymentInstallmentId: installment.id,
        clientId: installment.clientId,
        amount: new Prisma.Decimal(paiseToDecimalString(amountPaise)),
        currency: installment.paymentSchedule.currency || 'INR',
        paymentMethod: input.paymentMethod,
        paymentSource: 'MANUAL',
        referenceNumber: input.referenceNumber.trim(),
        paymentDate: input.paymentDate,
        proofDocumentId: verifiedProofDocId,
        proofLabel: verifiedProofLabel,
        verificationStatus: 'PENDING_VERIFICATION',
        notes: input.notes?.trim() || '',
        recordedById: actor.id,
      },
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
    });

    return row;
  });

  await recordAuditLog({
    actor,
    action: 'finance.payment.recorded',
    targetType: 'MANUAL_PAYMENT',
    targetId: created.id,
    targetLabel: `${created.paymentReference} — ${paiseToDecimalString(amountPaise)} ${created.currency} (${created.paymentMethod})`,
    metadata: {
      workspaceId: context.workspaceId,
      scheduleId: created.paymentScheduleId,
      installmentId: created.paymentInstallmentId,
      paymentMethod: created.paymentMethod,
      paymentSource: 'MANUAL',
      verificationStatus: 'PENDING_VERIFICATION',
      hasProofAttachment: Boolean(created.proofDocumentId),
    },
  });

  await NotificationDispatcherService.dispatchToFinanceApprovers({
    workspaceId: context.workspaceId,
    actorId: actor.id,
    category: 'FINANCE',
    eventType: 'FINANCE_PAYMENT_SUBMITTED',
    severity: 'INFO',
    title: `Manual payment pending verification: ${created.paymentReference}`,
    message: `${actor.name} recorded ${paiseToDecimalString(amountPaise)} ${created.currency} (${created.paymentMethod}) for installment ${created.paymentInstallment.installmentReference}.`,
    link: '/finance/transactions',
    targetId: created.id,
    targetType: 'manual_payment',
    idempotencyKey: `finance-manual-payment-submitted:${created.id}`,
  });

  return serializeManualPaymentRecord(
    created,
    profile.currencyFormat,
    context.userId,
    context.canVerifyManualPayments
  );
}

export function assertManualPaymentModerationAllowed(params: {
  verificationStatus: string;
  recordedById: string;
  actorId: string;
}): void {
  if (params.verificationStatus !== 'PENDING_VERIFICATION') {
    throw new AuthError(
      `This payment record has already been ${params.verificationStatus.toLowerCase()} and cannot be overwritten.`,
      400
    );
  }
  if (params.recordedById === params.actorId) {
    throw new AuthError(
      'Segregation of duties: you cannot verify or reject a manual payment entry that you recorded yourself.',
      403
    );
  }
}

export async function verifyManualPayment(
  actor: AuthUser,
  context: FinanceAccessContextDTO,
  profile: FinanceProfileDTO,
  input: VerifyManualPaymentInput
): Promise<ManualPaymentRecordDTO> {
  if (!context.capabilities.includes('finance.payments.verify')) {
    throw new AuthError(
      'Forbidden: Only authorized Finance Admins or Main Admins can verify manual payments.',
      403
    );
  }

  const updated = await prisma.$transaction(async (tx) => {
    const existing = await tx.manualPaymentRecord.findFirst({
      where: {
        id: input.manualPaymentId,
        workspaceId: context.workspaceId,
      },
      include: {
        paymentInstallment: {
          select: {
            id: true,
            amount: true,
            installmentReference: true,
            paymentScheduleId: true,
          },
        },
      },
    });

    if (!existing) {
      throw new AuthError('Manual payment record not found.', 404);
    }
    assertManualPaymentModerationAllowed({
      verificationStatus: existing.verificationStatus,
      recordedById: existing.recordedById,
      actorId: actor.id,
    });

    const thisAmountPaise = parseDecimalToPaise(existing.amount.toString());
    const scheduledPaise = parseDecimalToPaise(
      existing.paymentInstallment.amount.toString()
    );

    const [alreadyVerified, gatewayCaptured, processedRefunds] = await Promise.all([
      tx.manualPaymentRecord.findMany({
        where: {
          paymentInstallmentId: existing.paymentInstallmentId,
          verificationStatus: 'VERIFIED',
        },
        select: { amount: true },
      }),
      tx.paymentTransaction.findMany({
        where: {
          paymentInstallmentId: existing.paymentInstallmentId,
          gatewayStatus: 'CAPTURED',
        },
        select: { amount: true },
      }),
      tx.paymentRefund.findMany({
        where: {
          paymentInstallmentId: existing.paymentInstallmentId,
          status: 'PROCESSED',
        },
        select: { amount: true },
      }),
    ]);

    const verifiedManualSum = alreadyVerified.reduce(
      (sum, r) => sum + parseDecimalToPaise(r.amount.toString()),
      0
    );
    const verifiedGatewaySum = gatewayCaptured.reduce(
      (sum, r) => sum + parseDecimalToPaise(r.amount.toString()),
      0
    );
    const processedRefundSum = processedRefunds.reduce(
      (sum, r) => sum + parseDecimalToPaise(r.amount.toString()),
      0
    );
    const verifiedSum = Math.max(
      0,
      verifiedManualSum + verifiedGatewaySum - processedRefundSum
    );

    if (verifiedSum + thisAmountPaise > scheduledPaise) {
      throw new AuthError(
        'Verification rejected: verifying this payment would exceed the scheduled installment balance.',
        400
      );
    }

    const combinedNotes = input.verificationNote?.trim()
      ? existing.notes
        ? `${existing.notes}\n[Verified Note]: ${input.verificationNote.trim()}`
        : `[Verified Note]: ${input.verificationNote.trim()}`
      : existing.notes;

    const row = await tx.manualPaymentRecord.update({
      where: { id: existing.id },
      data: {
        verificationStatus: 'VERIFIED',
        verifiedById: actor.id,
        verifiedAt: new Date(),
        notes: combinedNotes,
      },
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
    });

    await recalculateScheduleStatusesTx(
      tx,
      existing.paymentScheduleId,
      profile.timezone
    );

    return row;
  });

  await recordAuditLog({
    actor,
    action: 'finance.payment.verified',
    targetType: 'MANUAL_PAYMENT',
    targetId: updated.id,
    targetLabel: `${updated.paymentReference} verified (${updated.paymentInstallment.installmentReference})`,
    metadata: {
      workspaceId: context.workspaceId,
      scheduleId: updated.paymentScheduleId,
      installmentId: updated.paymentInstallmentId,
      amount: updated.amount.toString(),
      recordedById: updated.recordedById,
      verifiedById: actor.id,
    },
  });

  await NotificationDispatcherService.dispatch({
    workspaceId: context.workspaceId,
    recipientIds: [updated.recordedById],
    actorId: actor.id,
    category: 'FINANCE',
    eventType: 'FINANCE_PAYMENT_VERIFIED',
    severity: 'SUCCESS',
    title: `Payment verified: ${updated.paymentReference}`,
    message: `${actor.name} verified payment ${updated.paymentReference} for installment ${updated.paymentInstallment.installmentReference}.`,
    link: '/finance/transactions',
    targetId: updated.id,
    targetType: 'manual_payment',
    idempotencyKey: `finance-manual-payment-verified:${updated.id}`,
  });

  return serializeManualPaymentRecord(
    updated,
    profile.currencyFormat,
    context.userId,
    context.canVerifyManualPayments
  );
}

export async function rejectManualPayment(
  actor: AuthUser,
  context: FinanceAccessContextDTO,
  profile: FinanceProfileDTO,
  input: RejectManualPaymentInput
): Promise<ManualPaymentRecordDTO> {
  if (!context.capabilities.includes('finance.payments.verify')) {
    throw new AuthError(
      'Forbidden: Only authorized Finance Admins or Main Admins can reject manual payments.',
      403
    );
  }

  const updated = await prisma.$transaction(async (tx) => {
    const existing = await tx.manualPaymentRecord.findFirst({
      where: {
        id: input.manualPaymentId,
        workspaceId: context.workspaceId,
      },
    });

    if (!existing) {
      throw new AuthError('Manual payment record not found.', 404);
    }
    assertManualPaymentModerationAllowed({
      verificationStatus: existing.verificationStatus,
      recordedById: existing.recordedById,
      actorId: actor.id,
    });

    const row = await tx.manualPaymentRecord.update({
      where: { id: existing.id },
      data: {
        verificationStatus: 'REJECTED',
        verifiedById: actor.id,
        verifiedAt: new Date(),
        rejectionReason: input.reason.trim(),
      },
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
    });

    await recalculateScheduleStatusesTx(
      tx,
      existing.paymentScheduleId,
      profile.timezone
    );

    return row;
  });

  await recordAuditLog({
    actor,
    action: 'finance.payment.rejected',
    targetType: 'MANUAL_PAYMENT',
    targetId: updated.id,
    targetLabel: `${updated.paymentReference} rejected`,
    metadata: {
      workspaceId: context.workspaceId,
      scheduleId: updated.paymentScheduleId,
      installmentId: updated.paymentInstallmentId,
      reason: input.reason.trim(),
      recordedById: updated.recordedById,
      rejectedById: actor.id,
    },
  });

  await NotificationDispatcherService.dispatch({
    workspaceId: context.workspaceId,
    recipientIds: [updated.recordedById],
    actorId: actor.id,
    category: 'FINANCE',
    eventType: 'FINANCE_PAYMENT_REJECTED',
    severity: 'WARNING',
    title: `Payment rejected: ${updated.paymentReference}`,
    message: `${actor.name} rejected payment ${updated.paymentReference} for installment ${updated.paymentInstallment.installmentReference}.`,
    link: '/finance/transactions',
    targetId: updated.id,
    targetType: 'manual_payment',
    idempotencyKey: `finance-manual-payment-rejected:${updated.id}`,
  });

  return serializeManualPaymentRecord(
    updated,
    profile.currencyFormat,
    context.userId,
    context.canVerifyManualPayments
  );
}
