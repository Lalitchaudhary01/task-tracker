import { createHash } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { recordAuditLog } from '@/lib/audit';
import { NotificationDispatcherService } from '@/features/notifications/services';
import { DEFAULT_FINANCE_WORKSPACE_ID } from '../constants/navigation';
import { recalculateScheduleStatusesTx, type PrismaTxClient } from './installment.service';
import {
  paiseToDecimalString,
  parseDecimalToPaise,
} from './payment-calculation.service';
import {
  redactGatewayError,
  verifyRazorpayWebhookSignatureStrict,
} from './razorpay.service';

export interface RazorpayWebhookEnvelope {
  entity?: string;
  account_id?: string;
  event: string;
  contains?: string[];
  created_at?: number;
  payload?: {
    payment_link?: {
      entity?: {
        id: string;
        amount?: number;
        amount_paid?: number;
        currency?: string;
        status?: string;
        reference_id?: string;
        notes?: Record<string, string>;
      };
    };
    payment?: {
      entity?: {
        id: string;
        amount?: number;
        currency?: string;
        status?: string;
        order_id?: string | null;
        method?: string;
        captured?: boolean;
        created_at?: number;
        error_code?: string | null;
        error_description?: string | null;
        notes?: Record<string, string>;
      };
    };
    order?: {
      entity?: {
        id: string;
        amount?: number;
        amount_paid?: number;
        currency?: string;
        status?: string;
      };
    };
    refund?: {
      entity?: {
        id: string;
        amount?: number;
        currency?: string;
        payment_id?: string;
        status?: string;
        receipt?: string | null;
        notes?: Record<string, string>;
        created_at?: number;
      };
    };
  };
}

export const SUPPORTED_RAZORPAY_WEBHOOK_EVENTS = new Set([
  'payment_link.paid',
  'payment_link.partially_paid',
  'payment_link.cancelled',
  'payment_link.expired',
  'payment.captured',
  'payment.failed',
  'refund.created',
  'refund.processed',
  'refund.failed',
]);

async function generateNextTransactionRefTx(
  tx: PrismaTxClient,
  workspaceId: string
): Promise<string> {
  const year = new Date().getUTCFullYear();
  const prefix = `GTX-${year}-`;
  const latest = await tx.paymentTransaction.findFirst({
    where: { workspaceId, internalReference: { startsWith: prefix } },
    orderBy: { internalReference: 'desc' },
    select: { internalReference: true },
  });
  let nextNum = 1;
  if (latest?.internalReference) {
    const parsed = Number.parseInt(
      latest.internalReference.slice(prefix.length),
      10
    );
    if (Number.isFinite(parsed) && parsed >= 1) nextNum = parsed + 1;
  }
  return `${prefix}${String(nextNum).padStart(4, '0')}`;
}

async function generateNextReconIssueRefTx(
  tx: PrismaTxClient,
  workspaceId: string
): Promise<string> {
  const year = new Date().getUTCFullYear();
  const prefix = `REC-${year}-`;
  const latest = await tx.paymentReconciliationIssue.findFirst({
    where: { workspaceId, issueReference: { startsWith: prefix } },
    orderBy: { issueReference: 'desc' },
    select: { issueReference: true },
  });
  let nextNum = 1;
  if (latest?.issueReference) {
    const parsed = Number.parseInt(
      latest.issueReference.slice(prefix.length),
      10
    );
    if (Number.isFinite(parsed) && parsed >= 1) nextNum = parsed + 1;
  }
  return `${prefix}${String(nextNum).padStart(4, '0')}`;
}

export function sanitizeWebhookPayloadSummary(
  envelope: RazorpayWebhookEnvelope
): Record<string, unknown> {
  return {
    event: envelope.event,
    createdAt: envelope.created_at ?? null,
    contains: envelope.contains ?? [],
    paymentLinkId: envelope.payload?.payment_link?.entity?.id ?? null,
    paymentLinkStatus: envelope.payload?.payment_link?.entity?.status ?? null,
    paymentId: envelope.payload?.payment?.entity?.id ?? null,
    paymentStatus: envelope.payload?.payment?.entity?.status ?? null,
    paymentMethod: envelope.payload?.payment?.entity?.method ?? null,
    paymentAmountMinor: envelope.payload?.payment?.entity?.amount ?? null,
    refundId: envelope.payload?.refund?.entity?.id ?? null,
    refundStatus: envelope.payload?.refund?.entity?.status ?? null,
  };
}

export async function processRazorpayWebhookRequest(params: {
  rawBody: string;
  signature: string | null | undefined;
  headerEventId?: string | null;
  webhookSecret?: string | null;
}): Promise<{
  httpStatus: number;
  ok: boolean;
  status: string;
  eventId?: string;
  duplicate?: boolean;
  message: string;
}> {
  const signatureOk = verifyRazorpayWebhookSignatureStrict({
    rawBody: params.rawBody,
    signature: params.signature,
    webhookSecret: params.webhookSecret,
  });

  if (!signatureOk) {
    return {
      httpStatus: 401,
      ok: false,
      status: 'INVALID_SIGNATURE',
      message: 'Webhook signature verification failed.',
    };
  }

  let envelope: RazorpayWebhookEnvelope;
  try {
    envelope = JSON.parse(params.rawBody) as RazorpayWebhookEnvelope;
  } catch {
    return {
      httpStatus: 400,
      ok: false,
      status: 'INVALID_JSON',
      message: 'Malformed webhook JSON payload.',
    };
  }

  if (!envelope?.event || typeof envelope.event !== 'string') {
    return {
      httpStatus: 400,
      ok: false,
      status: 'MISSING_EVENT',
      message: 'Webhook event field is required.',
    };
  }

  const eventId =
    params.headerEventId?.trim() ||
    createHash('sha256').update(params.rawBody).digest('hex');

  const entityId =
    envelope.payload?.payment?.entity?.id ||
    envelope.payload?.payment_link?.entity?.id ||
    envelope.payload?.refund?.entity?.id ||
    '';

  const summaryJson = JSON.stringify(sanitizeWebhookPayloadSummary(envelope));

  // Idempotent event reservation
  const existingEvent = await prisma.paymentWebhookEvent.findUnique({
    where: { eventId },
  });

  if (existingEvent && existingEvent.processingStatus === 'PROCESSED') {
    return {
      httpStatus: 200,
      ok: true,
      status: 'IGNORED_DUPLICATE',
      eventId,
      duplicate: true,
      message: 'Webhook event already processed.',
    };
  }

  let webhookRecordId: string;
  if (existingEvent) {
    const updated = await prisma.paymentWebhookEvent.update({
      where: { id: existingEvent.id },
      data: {
        signatureVerified: true,
        processingStatus: 'PENDING',
        failureReason: '',
        payloadSummaryJson: summaryJson,
      },
    });
    webhookRecordId = updated.id;
  } else {
    try {
      const created = await prisma.paymentWebhookEvent.create({
        data: {
          workspaceId: DEFAULT_FINANCE_WORKSPACE_ID,
          gateway: 'RAZORPAY',
          eventId,
          eventType: envelope.event,
          entityId,
          signatureVerified: true,
          processingStatus: 'PENDING',
          payloadSummaryJson: summaryJson,
        },
      });
      webhookRecordId = created.id;
    } catch {
      // Unique violation race from concurrent identical webhook delivery
      return {
        httpStatus: 200,
        ok: true,
        status: 'IGNORED_DUPLICATE',
        eventId,
        duplicate: true,
        message: 'Concurrent duplicate webhook event ignored.',
      };
    }
  }

  if (!SUPPORTED_RAZORPAY_WEBHOOK_EVENTS.has(envelope.event)) {
    await prisma.paymentWebhookEvent.update({
      where: { id: webhookRecordId },
      data: {
        processingStatus: 'PROCESSED',
        processedAt: new Date(),
      },
    });
    return {
      httpStatus: 200,
      ok: true,
      status: 'UNHANDLED_IGNORED',
      eventId,
      message: `Verified webhook event (${envelope.event}) acknowledged.`,
    };
  }

  try {
    const outcome = await prisma.$transaction(async (tx) => {
      return applyVerifiedWebhookEventTx(tx, {
        eventId,
        envelope,
      });
    });

    await prisma.paymentWebhookEvent.update({
      where: { id: webhookRecordId },
      data: {
        workspaceId: outcome.workspaceId,
        processingStatus: 'PROCESSED',
        processedAt: new Date(),
      },
    });

    if (outcome.auditAction) {
      await recordAuditLog({
        actor: {
          id: null,
          name: 'Razorpay Webhook',
          email: 'webhooks@razorpay.gateway',
          roleName: 'GATEWAY_WEBHOOK',
        },
        action: outcome.auditAction,
        targetType: outcome.auditTargetType ?? 'PAYMENT_TRANSACTION',
        targetId: outcome.auditTargetId ?? eventId,
        targetLabel: outcome.auditLabel ?? `${envelope.event} (${entityId})`,
        metadata: {
          workspaceId: outcome.workspaceId,
          eventId,
          eventType: envelope.event,
          entityId,
        },
      });
    }

    if (
      outcome.auditAction === 'finance.gateway_payment.captured' ||
      outcome.auditAction === 'finance.gateway_payment.failed'
    ) {
      const isCapturedEvent =
        outcome.auditAction === 'finance.gateway_payment.captured';
      await NotificationDispatcherService.dispatchToFinanceApprovers({
        workspaceId: outcome.workspaceId,
        category: 'FINANCE',
        eventType: isCapturedEvent
          ? 'FINANCE_PAYMENT_CAPTURED'
          : 'FINANCE_PAYMENT_FAILED',
        severity: isCapturedEvent ? 'SUCCESS' : 'WARNING',
        title: isCapturedEvent
          ? 'Gateway payment captured'
          : 'Gateway payment failed',
        message: outcome.auditLabel || `Razorpay webhook event ${envelope.event}.`,
        link: '/finance/transactions',
        targetId: outcome.auditTargetId ?? eventId,
        targetType: 'payment_transaction',
        idempotencyKey: `razorpay-webhook:${eventId}`,
      });
    }

    return {
      httpStatus: 200,
      ok: true,
      status: 'PROCESSED',
      eventId,
      message: `Processed webhook event ${envelope.event}.`,
    };
  } catch (err) {
    const safeReason = redactGatewayError(err);
    await prisma.paymentWebhookEvent.update({
      where: { id: webhookRecordId },
      data: {
        processingStatus: 'FAILED',
        failureReason: safeReason,
      },
    });
    return {
      httpStatus: 500,
      ok: false,
      status: 'FAILED',
      eventId,
      message: 'Failed to process webhook event.',
    };
  }
}

async function applyVerifiedWebhookEventTx(
  tx: PrismaTxClient,
  params: {
    eventId: string;
    envelope: RazorpayWebhookEnvelope;
  }
): Promise<{
  workspaceId: string;
  auditAction?: string;
  auditTargetType?:
    | 'FINANCE_PAYMENT_LINK'
    | 'PAYMENT_TRANSACTION'
    | 'PAYMENT_REFUND'
    | 'RECONCILIATION_ISSUE';
  auditTargetId?: string;
  auditLabel?: string;
}> {
  const { envelope, eventId } = params;
  const plEntity = envelope.payload?.payment_link?.entity;
  const payEntity = envelope.payload?.payment?.entity;
  const rfndEntity = envelope.payload?.refund?.entity;

  // 1. Handle payment_link.* and payment.captured / payment.failed
  if (
    envelope.event === 'payment_link.paid' ||
    envelope.event === 'payment_link.partially_paid' ||
    envelope.event === 'payment.captured' ||
    envelope.event === 'payment.failed'
  ) {
    const noteInstallmentId =
      plEntity?.notes?.paymentInstallmentId ||
      payEntity?.notes?.paymentInstallmentId;
    const noteInternalRef =
      plEntity?.reference_id || payEntity?.notes?.internalReference;

    const matchedLink =
      (plEntity?.id
        ? await tx.financePaymentLink.findUnique({
            where: { razorpayPaymentLinkId: plEntity.id },
          })
        : null) ??
      (noteInternalRef
        ? await tx.financePaymentLink.findUnique({
            where: { internalReference: noteInternalRef },
          })
        : null) ??
      (payEntity?.notes?.razorpayPaymentLinkId
        ? await tx.financePaymentLink.findUnique({
            where: {
              razorpayPaymentLinkId: payEntity.notes.razorpayPaymentLinkId,
            },
          })
        : null);

    const workspaceId =
      matchedLink?.workspaceId ||
      payEntity?.notes?.workspaceId ||
      plEntity?.notes?.workspaceId ||
      DEFAULT_FINANCE_WORKSPACE_ID;

    // Update PaymentLink paid tracking if present
    if (matchedLink && plEntity) {
      const nextPaidPaise =
        typeof plEntity.amount_paid === 'number'
          ? plEntity.amount_paid
          : parseDecimalToPaise(matchedLink.amountPaid.toString());

      const nextLinkStatus =
        envelope.event === 'payment_link.paid' || plEntity.status === 'paid'
          ? 'PAID'
          : envelope.event === 'payment_link.partially_paid' ||
              plEntity.status === 'partially_paid'
            ? 'PARTIALLY_PAID'
            : matchedLink.status;

      await tx.financePaymentLink.update({
        where: { id: matchedLink.id },
        data: {
          amountPaid: new Prisma.Decimal(paiseToDecimalString(nextPaidPaise)),
          status: nextLinkStatus,
        },
      });
    }

    if (!payEntity?.id) {
      return {
        workspaceId,
        auditAction: 'finance.webhook.payment_link_updated',
        auditTargetType: 'FINANCE_PAYMENT_LINK',
        auditTargetId: matchedLink?.id ?? eventId,
        auditLabel: `${envelope.event} (${plEntity?.id ?? 'link'})`,
      };
    }

    // Never record non-captured as received unless payment.failed
    const isCaptured =
      envelope.event === 'payment.captured' ||
      payEntity.captured === true ||
      payEntity.status === 'captured';
    const isFailed =
      envelope.event === 'payment.failed' || payEntity.status === 'failed';

    if (!isCaptured && !isFailed) {
      return { workspaceId };
    }

    // Deduplicate on razorpayPaymentId (covers out-of-order payment.captured + payment_link.paid!)
    const existingTx = await tx.paymentTransaction.findUnique({
      where: { razorpayPaymentId: payEntity.id },
    });

    if (existingTx) {
      // Backfill financePaymentLinkId if payment.captured arrived before payment_link metadata
      if (matchedLink && !existingTx.financePaymentLinkId) {
        await tx.paymentTransaction.update({
          where: { id: existingTx.id },
          data: {
            financePaymentLinkId: matchedLink.id,
            razorpayPaymentLinkId:
              plEntity?.id ?? existingTx.razorpayPaymentLinkId,
          },
        });
      }
      return { workspaceId: existingTx.workspaceId };
    }

    const installmentId = matchedLink?.paymentInstallmentId ?? noteInstallmentId;
    const installment = installmentId
      ? await tx.paymentInstallment.findFirst({
          where: { id: installmentId, workspaceId },
          include: {
            paymentSchedule: { select: { id: true, currency: true } },
            manualPayments: {
              where: { verificationStatus: 'VERIFIED' },
              select: { amount: true },
            },
            transactions: {
              where: { gatewayStatus: 'CAPTURED' },
              select: { amount: true },
            },
            refunds: {
              where: { status: 'PROCESSED' },
              select: { amount: true },
            },
          },
        })
      : null;

    if (!installment) {
      // Missing internal target: log reconciliation issue rather than forging or dropping silently
      const issueRef = await generateNextReconIssueRefTx(tx, workspaceId);
      const issue = await tx.paymentReconciliationIssue.create({
        data: {
          workspaceId,
          issueReference: issueRef,
          issueType: 'MISSING_INTERNAL_TX',
          severity: 'CRITICAL',
          status: 'OPEN',
          razorpayPaymentId: payEntity.id,
          razorpayPaymentLinkId: plEntity?.id ?? null,
          actualAmount:
            typeof payEntity.amount === 'number'
              ? new Prisma.Decimal(paiseToDecimalString(payEntity.amount))
              : null,
          currency: payEntity.currency || 'INR',
          description: `Razorpay payment ${payEntity.id} (${envelope.event}) could not be matched to an active workspace installment.`,
        },
      });
      return {
        workspaceId,
        auditAction: 'finance.reconciliation.issue_detected',
        auditTargetType: 'RECONCILIATION_ISSUE',
        auditTargetId: issue.id,
        auditLabel: `${issueRef} — Unmatched payment ${payEntity.id}`,
      };
    }

    const payAmountPaise = typeof payEntity.amount === 'number' ? payEntity.amount : 0;
    const payCurrency = (payEntity.currency || 'INR').toUpperCase();
    const expectedCurrency = (
      installment.paymentSchedule.currency || 'INR'
    ).toUpperCase();

    if (isCaptured && payCurrency !== expectedCurrency) {
      const issueRef = await generateNextReconIssueRefTx(tx, workspaceId);
      const issue = await tx.paymentReconciliationIssue.create({
        data: {
          workspaceId,
          issueReference: issueRef,
          issueType: 'CURRENCY_MISMATCH',
          severity: 'CRITICAL',
          status: 'OPEN',
          financePaymentLinkId: matchedLink?.id ?? null,
          razorpayPaymentId: payEntity.id,
          razorpayPaymentLinkId: plEntity?.id ?? null,
          actualAmount: new Prisma.Decimal(
            paiseToDecimalString(payAmountPaise)
          ),
          currency: payCurrency,
          description: `Currency mismatch on ${payEntity.id}: gateway captured ${payCurrency} while schedule expects ${expectedCurrency}.`,
        },
      });
      return {
        workspaceId,
        auditAction: 'finance.reconciliation.currency_mismatch',
        auditTargetType: 'RECONCILIATION_ISSUE',
        auditTargetId: issue.id,
        auditLabel: `${issueRef} — Currency mismatch ${payEntity.id}`,
      };
    }

    const profileRow = await tx.financeProfile.findUnique({
      where: { workspaceId },
      select: { timezone: true },
    });

    const internalRef = await generateNextTransactionRefTx(tx, workspaceId);
    const capturedAt = payEntity.created_at
      ? new Date(payEntity.created_at * 1000)
      : new Date();

    const createdTx = await tx.paymentTransaction.create({
      data: {
        workspaceId,
        internalReference: internalRef,
        paymentScheduleId: installment.paymentScheduleId,
        paymentInstallmentId: installment.id,
        clientId: installment.clientId,
        financePaymentLinkId: matchedLink?.id ?? null,
        paymentSource: 'RAZORPAY',
        paymentMethod: payEntity.method || 'unknown',
        amount: new Prisma.Decimal(paiseToDecimalString(payAmountPaise)),
        currency: payCurrency,
        razorpayPaymentId: payEntity.id,
        razorpayOrderId: payEntity.order_id ?? null,
        razorpayPaymentLinkId:
          plEntity?.id ?? matchedLink?.razorpayPaymentLinkId ?? null,
        gatewayStatus: isCaptured ? 'CAPTURED' : 'FAILED',
        gatewayEventRef: eventId,
        capturedAt: isCaptured ? capturedAt : null,
        failureCode: payEntity.error_code ?? '',
        failureDescription: payEntity.error_description ?? '',
      },
    });

    if (isCaptured) {
      // Check over-allocation against scheduled amount and flag reconciliation issue if exceeded
      const scheduledPaise = parseDecimalToPaise(installment.amount.toString());
      const prevPaid =
        installment.manualPayments.reduce(
          (s, p) => s + parseDecimalToPaise(p.amount.toString()),
          0
        ) +
        installment.transactions.reduce(
          (s, t) => s + parseDecimalToPaise(t.amount.toString()),
          0
        ) -
        installment.refunds.reduce(
          (s, r) => s + parseDecimalToPaise(r.amount.toString()),
          0
        );

      if (Math.max(0, prevPaid) + payAmountPaise > scheduledPaise) {
        const issueRef = await generateNextReconIssueRefTx(tx, workspaceId);
        await tx.paymentReconciliationIssue.create({
          data: {
            workspaceId,
            issueReference: issueRef,
            issueType: 'AMOUNT_MISMATCH',
            severity: 'HIGH',
            status: 'OPEN',
            paymentTransactionId: createdTx.id,
            razorpayPaymentId: payEntity.id,
            expectedAmount: new Prisma.Decimal(
              paiseToDecimalString(Math.max(0, scheduledPaise - prevPaid))
            ),
            actualAmount: new Prisma.Decimal(
              paiseToDecimalString(payAmountPaise)
            ),
            currency: payCurrency,
            description: `Captured payment ${payEntity.id} (${paiseToDecimalString(payAmountPaise)} ${payCurrency}) exceeds remaining balance of ${installment.installmentReference}.`,
          },
        });
      }

      await recalculateScheduleStatusesTx(
        tx,
        installment.paymentScheduleId,
        profileRow?.timezone || 'Asia/Kolkata'
      );
    }

    return {
      workspaceId,
      auditAction: isCaptured
        ? 'finance.gateway_payment.captured'
        : 'finance.gateway_payment.failed',
      auditTargetType: 'PAYMENT_TRANSACTION',
      auditTargetId: createdTx.id,
      auditLabel: `${createdTx.internalReference} (${payEntity.id}) — ${paiseToDecimalString(payAmountPaise)} ${payCurrency}`,
    };
  }

  // 2. Handle payment_link.cancelled and payment_link.expired
  if (
    (envelope.event === 'payment_link.cancelled' ||
      envelope.event === 'payment_link.expired') &&
    plEntity?.id
  ) {
    const matchedLink = await tx.financePaymentLink.findUnique({
      where: { razorpayPaymentLinkId: plEntity.id },
    });
    if (!matchedLink) {
      return { workspaceId: DEFAULT_FINANCE_WORKSPACE_ID };
    }
    // Safe out-of-order guard: never downgrade an already PAID link
    if (matchedLink.status === 'PAID') {
      return { workspaceId: matchedLink.workspaceId };
    }

    const nextStatus =
      envelope.event === 'payment_link.cancelled' ? 'CANCELLED' : 'EXPIRED';
    await tx.financePaymentLink.update({
      where: { id: matchedLink.id },
      data: {
        status: nextStatus,
        ...(nextStatus === 'CANCELLED' ? { cancelledAt: new Date() } : {}),
      },
    });
    return {
      workspaceId: matchedLink.workspaceId,
      auditAction: `finance.payment_link.${nextStatus.toLowerCase()}`,
      auditTargetType: 'FINANCE_PAYMENT_LINK',
      auditTargetId: matchedLink.id,
      auditLabel: `${matchedLink.internalReference} ${nextStatus.toLowerCase()}`,
    };
  }

  // 3. Handle refund.created / refund.processed / refund.failed
  if (
    (envelope.event === 'refund.created' ||
      envelope.event === 'refund.processed' ||
      envelope.event === 'refund.failed') &&
    rfndEntity?.id
  ) {
    const matchedRefund =
      (await tx.paymentRefund.findUnique({
        where: { razorpayRefundId: rfndEntity.id },
      })) ??
      (rfndEntity.notes?.refundReference
        ? await tx.paymentRefund.findUnique({
            where: { refundReference: rfndEntity.notes.refundReference },
          })
        : null);

    if (!matchedRefund) {
      // Unmatched gateway refund -> flag reconciliation discrepancy
      const parentTx = rfndEntity.payment_id
        ? await tx.paymentTransaction.findUnique({
            where: { razorpayPaymentId: rfndEntity.payment_id },
            select: { id: true, workspaceId: true },
          })
        : null;
      const workspaceId =
        parentTx?.workspaceId ?? DEFAULT_FINANCE_WORKSPACE_ID;
      const issueRef = await generateNextReconIssueRefTx(tx, workspaceId);
      const issue = await tx.paymentReconciliationIssue.create({
        data: {
          workspaceId,
          issueReference: issueRef,
          issueType: 'REFUND_DISCREPANCY',
          severity: 'HIGH',
          status: 'OPEN',
          paymentTransactionId: parentTx?.id ?? null,
          razorpayPaymentId: rfndEntity.payment_id ?? null,
          razorpayRefundId: rfndEntity.id,
          actualAmount:
            typeof rfndEntity.amount === 'number'
              ? new Prisma.Decimal(paiseToDecimalString(rfndEntity.amount))
              : null,
          currency: rfndEntity.currency || 'INR',
          description: `Razorpay refund event ${rfndEntity.id} (${envelope.event}) does not match any internal refund request.`,
        },
      });
      return {
        workspaceId,
        auditAction: 'finance.reconciliation.refund_discrepancy',
        auditTargetType: 'RECONCILIATION_ISSUE',
        auditTargetId: issue.id,
        auditLabel: `${issueRef} — Unmatched refund ${rfndEntity.id}`,
      };
    }

    const nextStatus =
      envelope.event === 'refund.processed'
        ? 'PROCESSED'
        : envelope.event === 'refund.failed'
          ? 'FAILED'
          : matchedRefund.status === 'PROCESSED'
            ? 'PROCESSED'
            : 'PROCESSING';

    await tx.paymentRefund.update({
      where: { id: matchedRefund.id },
      data: {
        razorpayRefundId: matchedRefund.razorpayRefundId || rfndEntity.id,
        status: nextStatus,
        ...(nextStatus === 'PROCESSED' && !matchedRefund.processedAt
          ? { processedAt: new Date() }
          : {}),
      },
    });

    if (nextStatus === 'PROCESSED') {
      const profileRow = await tx.financeProfile.findUnique({
        where: { workspaceId: matchedRefund.workspaceId },
        select: { timezone: true },
      });
      await recalculateScheduleStatusesTx(
        tx,
        matchedRefund.paymentScheduleId,
        profileRow?.timezone || 'Asia/Kolkata'
      );
    }

    return {
      workspaceId: matchedRefund.workspaceId,
      auditAction: `finance.refund.${nextStatus.toLowerCase()}`,
      auditTargetType: 'PAYMENT_REFUND',
      auditTargetId: matchedRefund.id,
      auditLabel: `${matchedRefund.refundReference} (${rfndEntity.id})`,
    };
  }

  return { workspaceId: DEFAULT_FINANCE_WORKSPACE_ID };
}
