import { randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { recordAuditLog } from '@/lib/audit';
import { AuthError, type AuthUser } from '@/lib/rbac';
import type {
  CancelPaymentLinkInput,
  CreatePaymentLinkInput,
  ListPaymentLinksQueryInput,
  SharePaymentLinkInput,
} from '../schemas/payment-link.schema';
import type {
  FinanceAccessContextDTO,
  FinanceCurrencyFormat,
  FinancePaymentLinkDTO,
  FinanceProfileDTO,
  PaymentLinkDeliveryStatus,
  PaymentLinksListResponseDTO,
  PaymentLinkStatus,
} from '../types';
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
import type { PrismaTxClient } from './installment.service';

async function generateNextPaymentLinkRefTx(
  tx: PrismaTxClient,
  workspaceId: string
): Promise<string> {
  const year = new Date().getUTCFullYear();
  const prefix = `PL-${year}-`;
  const latest = await tx.financePaymentLink.findFirst({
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

export function assertPaymentLinkEligibility(params: {
  scheduleStatus: string;
  remainingPaise: number;
  existingActiveLinks: Array<{
    id: string;
    amountPaise: number;
    status: string;
    expiresAt: Date | null;
  }>;
  now?: Date;
}): void {
  const now = params.now ?? new Date();
  if (
    params.scheduleStatus !== 'ACTIVE' &&
    params.scheduleStatus !== 'PARTIALLY_PAID'
  ) {
    throw new AuthError(
      `Cannot generate a payment link for a ${params.scheduleStatus.toLowerCase()} schedule.`,
      400
    );
  }
  if (params.remainingPaise <= 0) {
    throw new AuthError(
      'This installment has zero remaining payable balance.',
      400
    );
  }

  const duplicate = params.existingActiveLinks.find(
    (link) =>
      (link.status === 'CREATING' ||
        link.status === 'CREATED' ||
        link.status === 'PARTIALLY_PAID') &&
      (!link.expiresAt || link.expiresAt > now) &&
      link.amountPaise === params.remainingPaise
  );

  if (duplicate) {
    throw new AuthError(
      'An active payment link already exists for this installment and outstanding amount. Cancel or wait for expiry before creating another.',
      409
    );
  }
}

export function serializePaymentLink(
  row: {
    id: string;
    workspaceId: string;
    internalReference: string;
    paymentScheduleId: string;
    paymentInstallmentId: string;
    clientId: string;
    razorpayPaymentLinkId: string | null;
    shortUrl: string;
    amount: Prisma.Decimal;
    amountPaid: Prisma.Decimal;
    currency: string;
    status: string;
    deliveryChannel: string;
    deliveryStatus: string;
    deliveryAttemptsJson: string;
    expiresAt: Date | null;
    cancelledAt: Date | null;
    lastError: string;
    createdById: string;
    createdAt: Date;
    updatedAt: Date;
    paymentSchedule: { scheduleReference: string };
    paymentInstallment: { installmentReference: string; name: string };
    client: { name: string };
    createdBy: { name: string };
  },
  locale: FinanceCurrencyFormat
): FinancePaymentLinkDTO {
  const amountPaise = parseDecimalToPaise(row.amount.toString());
  const amountPaidPaise = parseDecimalToPaise(row.amountPaid.toString());

  let deliveryAttempts: FinancePaymentLinkDTO['deliveryAttempts'] = [];
  try {
    const parsed = JSON.parse(row.deliveryAttemptsJson);
    if (Array.isArray(parsed)) {
      deliveryAttempts = parsed;
    }
  } catch {
    deliveryAttempts = [];
  }

  return {
    id: row.id,
    workspaceId: row.workspaceId,
    internalReference: row.internalReference,
    paymentScheduleId: row.paymentScheduleId,
    scheduleReference: row.paymentSchedule.scheduleReference,
    paymentInstallmentId: row.paymentInstallmentId,
    installmentReference: row.paymentInstallment.installmentReference,
    installmentName: row.paymentInstallment.name,
    clientId: row.clientId,
    clientName: row.client.name,
    razorpayPaymentLinkId: row.razorpayPaymentLinkId,
    shortUrl: row.shortUrl,
    amount: paiseToDecimalString(amountPaise),
    amountPaise,
    amountDisplay: formatCurrencyPaise(amountPaise, row.currency, locale),
    amountPaidPaise,
    amountPaidDisplay: formatCurrencyPaise(
      amountPaidPaise,
      row.currency,
      locale
    ),
    currency: row.currency,
    status: row.status as PaymentLinkStatus,
    deliveryChannel: row.deliveryChannel,
    deliveryStatus: row.deliveryStatus as PaymentLinkDeliveryStatus,
    deliveryAttempts,
    expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
    cancelledAt: row.cancelledAt ? row.cancelledAt.toISOString() : null,
    lastError: row.lastError,
    createdById: row.createdById,
    createdByName: row.createdBy.name,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listPaymentLinksForWorkspace(
  context: FinanceAccessContextDTO,
  profile: FinanceProfileDTO,
  query: ListPaymentLinksQueryInput
): Promise<PaymentLinksListResponseDTO> {
  const razorpayStatus = inspectRazorpayConfig();
  const [linkRows, instRows] = await Promise.all([
    prisma.financePaymentLink.findMany({
      where: {
        workspaceId: context.workspaceId,
        ...(query.status !== 'ALL' ? { status: query.status } : {}),
      },
      include: {
        paymentSchedule: { select: { scheduleReference: true } },
        paymentInstallment: {
          select: { installmentReference: true, name: true },
        },
        client: { select: { name: true } },
        createdBy: { select: { name: true } },
      },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.paymentInstallment.findMany({
      where: {
        workspaceId: context.workspaceId,
        paymentSchedule: {
          status: { in: ['ACTIVE', 'PARTIALLY_PAID'] },
        },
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
          select: {
            id: true,
            name: true,
            contactEmail: true,
            phone: true,
          },
        },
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
        paymentLinks: {
          where: { status: { in: ['CREATED', 'PARTIALLY_PAID'] } },
          select: { id: true, expiresAt: true },
        },
      },
      orderBy: [{ dueDate: 'asc' }, { sequenceNumber: 'asc' }],
    }),
  ]);

  let items = linkRows.map((r) =>
    serializePaymentLink(r, profile.currencyFormat)
  );

  const q = query.search.trim().toLowerCase();
  if (q) {
    items = items.filter(
      (i) =>
        i.internalReference.toLowerCase().includes(q) ||
        (i.razorpayPaymentLinkId ?? '').toLowerCase().includes(q) ||
        i.clientName.toLowerCase().includes(q) ||
        i.scheduleReference.toLowerCase().includes(q) ||
        i.installmentReference.toLowerCase().includes(q)
    );
  }

  const now = new Date();
  const eligibleInstallments = instRows
    .map((inst) => {
      const scheduledPaise = parseDecimalToPaise(inst.amount.toString());
      const manualPaise = inst.manualPayments.reduce(
        (s, p) => s + parseDecimalToPaise(p.amount.toString()),
        0
      );
      const gatewayPaise = inst.transactions.reduce(
        (s, t) => s + parseDecimalToPaise(t.amount.toString()),
        0
      );
      const refundPaise = inst.refunds.reduce(
        (s, r) => s + parseDecimalToPaise(r.amount.toString()),
        0
      );
      const verifiedPaid = Math.max(0, manualPaise + gatewayPaise - refundPaise);
      const remainingPaise = Math.max(0, scheduledPaise - verifiedPaid);
      const currency = inst.paymentSchedule.currency || 'INR';

      return {
        id: inst.id,
        installmentReference: inst.installmentReference,
        name: inst.name,
        scheduleId: inst.paymentSchedule.id,
        scheduleReference: inst.paymentSchedule.scheduleReference,
        clientId: inst.client.id,
        clientName: inst.client.name,
        clientEmail: inst.client.contactEmail,
        clientPhone: inst.client.phone,
        remainingPaise,
        remainingDisplay: formatCurrencyPaise(
          remainingPaise,
          currency,
          profile.currencyFormat
        ),
        currency,
        dueDate: inst.dueDate,
        hasActiveLink: inst.paymentLinks.some(
          (l) => !l.expiresAt || l.expiresAt > now
        ),
      };
    })
    .filter((i) => i.remainingPaise > 0);

  const allLinks = linkRows;
  const totalCount = items.length;
  const start = (query.page - 1) * query.pageSize;

  return {
    context,
    profile,
    razorpayStatus,
    items: items.slice(start, start + query.pageSize),
    eligibleInstallments,
    totalCount,
    page: query.page,
    pageSize: query.pageSize,
    summary: {
      activeCount: allLinks.filter(
        (l) => l.status === 'CREATED' || l.status === 'PARTIALLY_PAID'
      ).length,
      paidCount: allLinks.filter((l) => l.status === 'PAID').length,
      expiredCount: allLinks.filter((l) => l.status === 'EXPIRED').length,
      cancelledCount: allLinks.filter((l) => l.status === 'CANCELLED').length,
    },
  };
}

export async function createPaymentLinkForInstallment(
  actor: AuthUser,
  context: FinanceAccessContextDTO,
  profile: FinanceProfileDTO,
  input: CreatePaymentLinkInput,
  gatewayOverride?: RazorpayGatewayClient
): Promise<FinancePaymentLinkDTO> {
  if (!context.capabilities.includes('finance.paymentLinks.create')) {
    throw new AuthError(
      'Forbidden: You do not have permission to generate payment links.',
      403
    );
  }

  const config = inspectRazorpayConfig();
  if (!gatewayOverride && !config.isConfigured) {
    throw new AuthError(config.message, 400);
  }

  const idempotencyKey =
    input.idempotencyKey?.trim() || `pl-${context.workspaceId}-${randomUUID()}`;

  // Return existing record idempotently if identical retry arrives
  const existingByKey = await prisma.financePaymentLink.findUnique({
    where: { idempotencyKey },
    include: {
      paymentSchedule: { select: { scheduleReference: true } },
      paymentInstallment: { select: { installmentReference: true, name: true } },
      client: { select: { name: true } },
      createdBy: { select: { name: true } },
    },
  });
  if (existingByKey && existingByKey.workspaceId === context.workspaceId) {
    return serializePaymentLink(existingByKey, profile.currencyFormat);
  }

  const expiresAt = new Date(
    Date.now() + input.expiresInDays * 24 * 60 * 60 * 1000
  );
  const expireByEpoch = Math.floor(expiresAt.getTime() / 1000);

  // Reserve record & compute authoritative server-side remaining balance atomically
  const reserved = await prisma.$transaction(async (tx) => {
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
            serviceName: true,
          },
        },
        client: {
          select: {
            id: true,
            name: true,
            contactEmail: true,
            phone: true,
          },
        },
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
        paymentLinks: {
          where: {
            status: { in: ['CREATING', 'CREATED', 'PARTIALLY_PAID'] },
          },
          select: {
            id: true,
            amount: true,
            status: true,
            expiresAt: true,
          },
        },
      },
    });

    if (!installment) {
      throw new AuthError(
        'Target installment was not found in this workspace.',
        404
      );
    }

    const scheduledPaise = parseDecimalToPaise(installment.amount.toString());
    const manualPaid = installment.manualPayments.reduce(
      (s, p) => s + parseDecimalToPaise(p.amount.toString()),
      0
    );
    const gatewayPaid = installment.transactions.reduce(
      (s, t) => s + parseDecimalToPaise(t.amount.toString()),
      0
    );
    const refunded = installment.refunds.reduce(
      (s, r) => s + parseDecimalToPaise(r.amount.toString()),
      0
    );
    const remainingPaise = Math.max(
      0,
      scheduledPaise - Math.max(0, manualPaid + gatewayPaid - refunded)
    );

    assertPaymentLinkEligibility({
      scheduleStatus: installment.paymentSchedule.status,
      remainingPaise,
      existingActiveLinks: installment.paymentLinks.map((l) => ({
        id: l.id,
        amountPaise: parseDecimalToPaise(l.amount.toString()),
        status: l.status,
        expiresAt: l.expiresAt,
      })),
    });

    let firstMinPartialPaise: number | undefined;
    if (input.acceptPartial && input.firstMinPartialAmount) {
      firstMinPartialPaise = parseDecimalToPaise(input.firstMinPartialAmount);
      if (firstMinPartialPaise <= 0 || firstMinPartialPaise >= remainingPaise) {
        throw new AuthError(
          'First minimum partial amount must be greater than 0 and less than the remaining balance.',
          400
        );
      }
    }

    const internalReference = await generateNextPaymentLinkRefTx(
      tx,
      context.workspaceId
    );
    const currency = installment.paymentSchedule.currency || 'INR';

    const linkRow = await tx.financePaymentLink.create({
      data: {
        workspaceId: context.workspaceId,
        internalReference,
        idempotencyKey,
        paymentScheduleId: installment.paymentScheduleId,
        paymentInstallmentId: installment.id,
        clientId: installment.clientId,
        amount: new Prisma.Decimal(paiseToDecimalString(remainingPaise)),
        amountPaid: new Prisma.Decimal('0.00'),
        currency,
        status: 'CREATING',
        deliveryChannel: input.sendEmail
          ? 'EMAIL'
          : input.sendSms
            ? 'SMS'
            : 'COPY_LINK',
        deliveryStatus: 'GENERATED_NOT_SENT',
        deliveryAttemptsJson: '[]',
        expiresAt,
        createdById: actor.id,
      },
    });

    return {
      linkRow,
      installment,
      remainingPaise,
      firstMinPartialPaise,
      currency,
    };
  });

  const customerName =
    input.customerName?.trim() || reserved.installment.client.name;
  const customerEmail =
    input.customerEmail?.trim() || reserved.installment.client.contactEmail;
  const customerContact =
    input.customerContact?.trim() || reserved.installment.client.phone;

  const gateway = gatewayOverride ?? createOfficialRazorpayClient();

  try {
    const createdGatewayLink = await gateway.paymentLink.create({
      amount: reserved.remainingPaise,
      currency: reserved.currency,
      accept_partial: input.acceptPartial,
      ...(reserved.firstMinPartialPaise
        ? { first_min_partial_amount: reserved.firstMinPartialPaise }
        : {}),
      expire_by: expireByEpoch,
      reference_id: reserved.linkRow.internalReference,
      description:
        input.description?.trim() ||
        `${reserved.installment.paymentSchedule.serviceName} — ${reserved.installment.name} (${reserved.installment.installmentReference})`,
      customer: {
        name: customerName,
        ...(customerEmail ? { email: customerEmail } : {}),
        ...(customerContact ? { contact: customerContact } : {}),
      },
      notify: {
        email: Boolean(input.sendEmail && customerEmail),
        sms: Boolean(input.sendSms && customerContact),
        whatsapp: false,
      },
      notes: {
        workspaceId: context.workspaceId,
        paymentScheduleId: reserved.installment.paymentScheduleId,
        paymentInstallmentId: reserved.installment.id,
        internalReference: reserved.linkRow.internalReference,
      },
    });

    const sentViaGateway = Boolean(
      (input.sendEmail && customerEmail) || (input.sendSms && customerContact)
    );
    const attempts = [
      {
        channel: sentViaGateway
          ? input.sendEmail
            ? 'EMAIL'
            : 'SMS'
          : 'COPY_LINK',
        status: sentViaGateway ? 'SENT_GATEWAY' : 'GENERATED_NOT_SENT',
        timestamp: new Date().toISOString(),
        actorName: actor.name,
        note: sentViaGateway
          ? 'Notification requested via Razorpay API'
          : 'URL generated (not yet delivered to client)',
      },
    ];

    const finalized = await prisma.financePaymentLink.update({
      where: { id: reserved.linkRow.id },
      data: {
        razorpayPaymentLinkId: createdGatewayLink.id,
        shortUrl: createdGatewayLink.short_url,
        status: 'CREATED',
        deliveryStatus: sentViaGateway ? 'SENT_GATEWAY' : 'GENERATED_NOT_SENT',
        deliveryAttemptsJson: JSON.stringify(attempts),
      },
      include: {
        paymentSchedule: { select: { scheduleReference: true } },
        paymentInstallment: {
          select: { installmentReference: true, name: true },
        },
        client: { select: { name: true } },
        createdBy: { select: { name: true } },
      },
    });

    await recordAuditLog({
      actor,
      action: 'finance.payment_link.created',
      targetType: 'FINANCE_PAYMENT_LINK',
      targetId: finalized.id,
      targetLabel: `${finalized.internalReference} (${createdGatewayLink.id}) — ${paiseToDecimalString(reserved.remainingPaise)} ${reserved.currency}`,
      metadata: {
        workspaceId: context.workspaceId,
        installmentId: reserved.installment.id,
        razorpayPaymentLinkId: createdGatewayLink.id,
        amount: paiseToDecimalString(reserved.remainingPaise),
        currency: reserved.currency,
      },
    });

    return serializePaymentLink(finalized, profile.currencyFormat);
  } catch (err) {
    const safeError = redactGatewayError(err);
    await prisma.financePaymentLink.update({
      where: { id: reserved.linkRow.id },
      data: {
        status: 'FAILED',
        lastError: safeError,
      },
    });
    throw new AuthError(`Razorpay link creation failed: ${safeError}`, 502);
  }
}

export async function cancelPaymentLink(
  actor: AuthUser,
  context: FinanceAccessContextDTO,
  profile: FinanceProfileDTO,
  input: CancelPaymentLinkInput,
  gatewayOverride?: RazorpayGatewayClient
): Promise<FinancePaymentLinkDTO> {
  if (!context.capabilities.includes('finance.paymentLinks.cancel')) {
    throw new AuthError(
      'Forbidden: Only Finance Admins or Main Admins can cancel payment links.',
      403
    );
  }

  const existing = await prisma.financePaymentLink.findFirst({
    where: { id: input.paymentLinkId, workspaceId: context.workspaceId },
    include: {
      paymentSchedule: { select: { scheduleReference: true } },
      paymentInstallment: { select: { installmentReference: true, name: true } },
      client: { select: { name: true } },
      createdBy: { select: { name: true } },
    },
  });

  if (!existing) {
    throw new AuthError('Payment link not found in this workspace.', 404);
  }
  if (
    existing.status === 'PAID' ||
    existing.status === 'CANCELLED' ||
    existing.status === 'EXPIRED'
  ) {
    throw new AuthError(
      `Cannot cancel a payment link with status ${existing.status}.`,
      400
    );
  }

  if (existing.razorpayPaymentLinkId) {
    const config = inspectRazorpayConfig();
    if (!gatewayOverride && !config.isConfigured) {
      throw new AuthError(
        'Cannot cancel an active Razorpay link on the gateway without configured server credentials.',
        400
      );
    }
    const client = gatewayOverride ?? createOfficialRazorpayClient();
    await client.paymentLink.cancel(existing.razorpayPaymentLinkId);
  }

  const updated = await prisma.financePaymentLink.update({
    where: { id: existing.id },
    data: {
      status: 'CANCELLED',
      cancelledAt: new Date(),
      lastError: input.reason || '',
    },
    include: {
      paymentSchedule: { select: { scheduleReference: true } },
      paymentInstallment: { select: { installmentReference: true, name: true } },
      client: { select: { name: true } },
      createdBy: { select: { name: true } },
    },
  });

  await recordAuditLog({
    actor,
    action: 'finance.payment_link.cancelled',
    targetType: 'FINANCE_PAYMENT_LINK',
    targetId: updated.id,
    targetLabel: `${updated.internalReference} cancelled`,
    metadata: {
      workspaceId: context.workspaceId,
      razorpayPaymentLinkId: updated.razorpayPaymentLinkId,
      reason: input.reason || '',
    },
  });

  return serializePaymentLink(updated, profile.currencyFormat);
}

export async function recordPaymentLinkShare(
  actor: AuthUser,
  context: FinanceAccessContextDTO,
  profile: FinanceProfileDTO,
  input: SharePaymentLinkInput
): Promise<{
  link: FinancePaymentLinkDTO;
  deliveryMessage: string;
}> {
  if (!context.capabilities.includes('finance.paymentLinks.view')) {
    throw new AuthError('Forbidden: Finance payment-link access required.', 403);
  }

  const existing = await prisma.financePaymentLink.findFirst({
    where: { id: input.paymentLinkId, workspaceId: context.workspaceId },
    include: {
      paymentSchedule: { select: { scheduleReference: true } },
      paymentInstallment: { select: { installmentReference: true, name: true } },
      client: { select: { name: true } },
      createdBy: { select: { name: true } },
    },
  });

  if (!existing) {
    throw new AuthError('Payment link not found in this workspace.', 404);
  }

  const config = inspectRazorpayConfig();
  if (input.channel === 'WHATSAPP' && !config.whatsappConfigured) {
    throw new AuthError(
      'Configuration required: WhatsApp integration is not configured on this workspace. Link delivery was NOT marked as sent.',
      400
    );
  }

  let attempts: Array<{
    channel: string;
    status: string;
    timestamp: string;
    actorName: string;
    note?: string;
  }> = [];
  try {
    const parsed = JSON.parse(existing.deliveryAttemptsJson);
    if (Array.isArray(parsed)) attempts = parsed;
  } catch {
    attempts = [];
  }

  const nextStatus: PaymentLinkDeliveryStatus =
    input.channel === 'COPY_LINK' ? 'COPIED_BY_USER' : 'SENT_GATEWAY';

  attempts.unshift({
    channel: input.channel,
    status: nextStatus,
    timestamp: new Date().toISOString(),
    actorName: actor.name,
    note:
      input.note ||
      (input.channel === 'COPY_LINK'
        ? 'URL copied by Finance team member (manual share required)'
        : `Recorded share via ${input.channel}`),
  });

  const updated = await prisma.financePaymentLink.update({
    where: { id: existing.id },
    data: {
      deliveryChannel: input.channel,
      deliveryStatus: nextStatus,
      deliveryAttemptsJson: JSON.stringify(attempts.slice(0, 20)),
    },
    include: {
      paymentSchedule: { select: { scheduleReference: true } },
      paymentInstallment: { select: { installmentReference: true, name: true } },
      client: { select: { name: true } },
      createdBy: { select: { name: true } },
    },
  });

  await recordAuditLog({
    actor,
    action: 'finance.payment_link.shared',
    targetType: 'FINANCE_PAYMENT_LINK',
    targetId: updated.id,
    targetLabel: `${updated.internalReference} (${input.channel})`,
    metadata: {
      workspaceId: context.workspaceId,
      channel: input.channel,
      deliveryStatus: nextStatus,
    },
  });

  return {
    link: serializePaymentLink(updated, profile.currencyFormat),
    deliveryMessage:
      input.channel === 'COPY_LINK'
        ? 'Payment URL copied and share attempt logged.'
        : 'Delivery attempt recorded.',
  };
}

export async function ensureActivePaymentLinkForReminder(params: {
  workspaceId: string;
  paymentInstallmentId: string;
  remainingPaise: number;
  actor: AuthUser;
  context: FinanceAccessContextDTO;
  profile: FinanceProfileDTO;
  createIfMissing?: boolean;
  gatewayOverride?: RazorpayGatewayClient;
}): Promise<{
  linkId: string | null;
  shortUrl: string | null;
  reusedExisting: boolean;
  unavailableReason: string | null;
}> {
  if (params.remainingPaise <= 0) {
    return {
      linkId: null,
      shortUrl: null,
      reusedExisting: false,
      unavailableReason: 'Installment has zero remaining payable balance.',
    };
  }

  const now = new Date();
  const activeExisting = await prisma.financePaymentLink.findFirst({
    where: {
      workspaceId: params.workspaceId,
      paymentInstallmentId: params.paymentInstallmentId,
      status: { in: ['CREATED', 'PARTIALLY_PAID'] },
      OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
    },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      shortUrl: true,
      amount: true,
    },
  });

  if (
    activeExisting &&
    activeExisting.shortUrl &&
    parseDecimalToPaise(activeExisting.amount.toString()) === params.remainingPaise
  ) {
    return {
      linkId: activeExisting.id,
      shortUrl: activeExisting.shortUrl,
      reusedExisting: true,
      unavailableReason: null,
    };
  }

  if (!params.createIfMissing) {
    return {
      linkId: activeExisting?.id ?? null,
      shortUrl: activeExisting?.shortUrl || null,
      reusedExisting: Boolean(activeExisting?.shortUrl),
      unavailableReason: activeExisting?.shortUrl
        ? null
        : 'No matching active payment link found for current remaining balance.',
    };
  }

  const cfg = inspectRazorpayConfig();
  if (!params.gatewayOverride && !cfg.isConfigured) {
    return {
      linkId: null,
      shortUrl: null,
      reusedExisting: false,
      unavailableReason:
        'Online payment links require server Razorpay configuration (RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET).',
    };
  }

  try {
    const instWithClient = await prisma.paymentInstallment.findFirst({
      where: {
        id: params.paymentInstallmentId,
        workspaceId: params.workspaceId,
      },
      include: {
        client: { select: { name: true, contactEmail: true, phone: true } },
      },
    });

    const created = await createPaymentLinkForInstallment(
      params.actor,
      params.context,
      params.profile,
      {
        workspaceId: params.workspaceId,
        paymentInstallmentId: params.paymentInstallmentId,
        acceptPartial: true,
        expiresInDays: 14,
        sendEmail: false,
        sendSms: false,
        customerName: instWithClient?.client.name ?? '',
        customerEmail: instWithClient?.client.contactEmail ?? '',
        customerContact: instWithClient?.client.phone ?? '',
        description: `Collection reminder link`,
      },
      params.gatewayOverride
    );

    return {
      linkId: created.id,
      shortUrl: created.shortUrl || null,
      reusedExisting: false,
      unavailableReason: created.shortUrl
        ? null
        : created.lastError || 'Gateway did not return a hosted payment URL.',
    };
  } catch (err) {
    return {
      linkId: null,
      shortUrl: null,
      reusedExisting: false,
      unavailableReason:
        err instanceof Error ? err.message : 'Unable to generate payment link.',
    };
  }
}
