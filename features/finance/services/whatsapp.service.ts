import { createHmac, timingSafeEqual } from 'node:crypto';
import { prisma } from '@/lib/prisma';
import type { WhatsAppConfigStatusDTO } from '../types';
import { recordCollectionActivityTx } from './collection-activity.service';

export interface WhatsAppTemplateVariablePayload {
  clientName: string;
  companyName: string;
  projectName: string;
  installmentNumber: string;
  amountDue: string;
  dueDate: string;
  outstandingBalance: string;
  paymentLinkText: string;
  financeContactInfo: string;
}

export interface WhatsAppSendResult {
  ok: boolean;
  provider: 'WHATSAPP_CLOUD_API';
  providerMessageId: string | null;
  status: 'SENT' | 'ACCEPTED' | 'FAILED';
  failureCode: string;
  failureReason: string;
}

export interface WhatsAppTransport {
  sendTemplateMessage(params: {
    phoneNumberId: string;
    accessToken: string;
    toPhoneE164: string;
    templateName: string;
    languageCode: string;
    bodyParameters: string[];
  }): Promise<{
    ok: boolean;
    messageId: string | null;
    errorCode?: string;
    errorMessage?: string;
  }>;
}

export function inspectWhatsAppConfig(
  env: Record<string, string | undefined> = process.env
): WhatsAppConfigStatusDTO {
  const token = env.WHATSAPP_CLOUD_API_TOKEN?.trim() || '';
  const phoneNumberId = env.WHATSAPP_PHONE_NUMBER_ID?.trim() || '';
  const businessAccountId = env.WHATSAPP_BUSINESS_ACCOUNT_ID?.trim() || '';
  const webhookVerifyToken = env.WHATSAPP_WEBHOOK_VERIFY_TOKEN?.trim() || '';
  const appSecret = env.WHATSAPP_APP_SECRET?.trim() || '';

  const missingVars: string[] = [];
  if (!token) missingVars.push('WHATSAPP_CLOUD_API_TOKEN');
  if (!phoneNumberId) missingVars.push('WHATSAPP_PHONE_NUMBER_ID');
  if (!businessAccountId) missingVars.push('WHATSAPP_BUSINESS_ACCOUNT_ID');
  if (!webhookVerifyToken) missingVars.push('WHATSAPP_WEBHOOK_VERIFY_TOKEN');
  if (!appSecret) missingVars.push('WHATSAPP_APP_SECRET');

  const phoneNumberIdMasked =
    phoneNumberId.length > 6
      ? `${phoneNumberId.slice(0, 3)}••••${phoneNumberId.slice(-3)}`
      : null;

  if (!token && !phoneNumberId && !businessAccountId && !webhookVerifyToken && !appSecret) {
    return {
      status: 'NOT_CONFIGURED',
      statusLabel: 'Not Configured',
      isConfigured: false,
      hasToken: false,
      hasPhoneNumberId: false,
      hasBusinessAccountId: false,
      hasWebhookVerifyToken: false,
      hasAppSecret: false,
      phoneNumberIdMasked: null,
      missingVars,
      message:
        'WhatsApp Business Cloud API environment variables are not configured on the server. Set them in .env before dispatching WhatsApp templates.',
    };
  }

  // Token + Phone Number ID are minimum required for sending; all 5 needed for full webhook & WABA compliance.
  if (!token || !phoneNumberId || !appSecret || !webhookVerifyToken) {
    return {
      status: 'CONFIGURATION_REQUIRED',
      statusLabel: 'Configuration Required',
      isConfigured: false,
      hasToken: Boolean(token),
      hasPhoneNumberId: Boolean(phoneNumberId),
      hasBusinessAccountId: Boolean(businessAccountId),
      hasWebhookVerifyToken: Boolean(webhookVerifyToken),
      hasAppSecret: Boolean(appSecret),
      phoneNumberIdMasked,
      missingVars,
      message: `Incomplete WhatsApp Cloud API config. Missing: ${missingVars.join(', ')}.`,
    };
  }

  return {
    status: 'CONFIGURED',
    statusLabel: 'Server Configured',
    isConfigured: true,
    hasToken: true,
    hasPhoneNumberId: true,
    hasBusinessAccountId: Boolean(businessAccountId),
    hasWebhookVerifyToken: true,
    hasAppSecret: true,
    phoneNumberIdMasked,
    missingVars,
    message:
      'WhatsApp Business Cloud API credentials are present on the server. Approved Meta templates are still verified before sending.',
  };
}

export function normalizePhoneToE164(
  rawPhone: string,
  defaultCountryDialCode = '+91'
): string | null {
  const trimmed = rawPhone.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith('+')) {
    const cleaned = `+${trimmed.slice(1).replace(/\D/g, '')}`;
    return /^\+[1-9]\d{7,14}$/.test(cleaned) ? cleaned : null;
  }

  const digits = trimmed.replace(/\D/g, '');
  if (digits.length === 10) {
    const normalized = `${defaultCountryDialCode}${digits}`;
    return /^\+[1-9]\d{7,14}$/.test(normalized) ? normalized : null;
  }
  if (digits.length >= 11 && digits.length <= 15) {
    const normalized = `+${digits}`;
    return /^\+[1-9]\d{7,14}$/.test(normalized) ? normalized : null;
  }

  return null;
}

export function redactWhatsAppError(err: unknown): string {
  const raw =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
        ? err
        : 'WhatsApp Cloud API request failed.';

  return raw
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
    .replace(/EAA[A-Za-z0-9]+/g, '[REDACTED_META_TOKEN]')
    .replace(/\+?[1-9]\d{7,14}/g, '[REDACTED_PHONE]')
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[REDACTED_EMAIL]')
    .slice(0, 280);
}

export function buildWhatsAppTemplateParameters(
  vars: WhatsAppTemplateVariablePayload
): string[] {
  return [
    vars.clientName.slice(0, 120),
    vars.companyName.slice(0, 120),
    vars.projectName.slice(0, 120),
    vars.installmentNumber.slice(0, 60),
    vars.amountDue.slice(0, 40),
    vars.dueDate.slice(0, 40),
    vars.outstandingBalance.slice(0, 40),
    vars.paymentLinkText.slice(0, 240),
    vars.financeContactInfo.slice(0, 140),
  ];
}

export const defaultWhatsAppTransport: WhatsAppTransport = {
  async sendTemplateMessage(params) {
    const endpoint = `https://graph.facebook.com/v21.0/${encodeURIComponent(
      params.phoneNumberId
    )}/messages`;

    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${params.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: params.toPhoneE164.replace(/^\+/, ''),
        type: 'template',
        template: {
          name: params.templateName,
          language: { code: params.languageCode },
          components: [
            {
              type: 'body',
              parameters: params.bodyParameters.map((text) => ({
                type: 'text',
                text,
              })),
            },
          ],
        },
      }),
      signal: AbortSignal.timeout(12000),
    });

    const json = (await response.json().catch(() => null)) as {
      messages?: Array<{ id?: string }>;
      error?: { code?: number; message?: string };
    } | null;

    if (!response.ok || !json?.messages?.[0]?.id) {
      return {
        ok: false,
        messageId: null,
        errorCode: String(json?.error?.code ?? response.status),
        errorMessage:
          json?.error?.message ?? `WhatsApp API HTTP ${response.status}`,
      };
    }

    return {
      ok: true,
      messageId: json.messages[0].id,
    };
  },
};

export async function sendWhatsAppTemplateMessage(
  input: {
    toPhoneRaw: string;
    templateName: string;
    languageCode: string;
    templateApproved: boolean;
    variables: WhatsAppTemplateVariablePayload;
  },
  options?: {
    env?: Record<string, string | undefined>;
    transport?: WhatsAppTransport;
  }
): Promise<WhatsAppSendResult> {
  const env = options?.env ?? process.env;
  const transport = options?.transport ?? defaultWhatsAppTransport;

  if (!options?.transport) {
    const cfg = inspectWhatsAppConfig(env);
    if (!cfg.isConfigured) {
      return {
        ok: false,
        provider: 'WHATSAPP_CLOUD_API',
        providerMessageId: null,
        status: 'FAILED',
        failureCode: 'WHATSAPP_NOT_CONFIGURED',
        failureReason: cfg.message,
      };
    }
  }

  if (!input.templateName.trim() || !input.templateApproved) {
    return {
      ok: false,
      provider: 'WHATSAPP_CLOUD_API',
      providerMessageId: null,
      status: 'FAILED',
      failureCode: 'TEMPLATE_NOT_APPROVED',
      failureReason:
        'WhatsApp dispatch blocked: selected Meta template is not marked as APPROVED.',
    };
  }

  const toPhoneE164 = normalizePhoneToE164(input.toPhoneRaw);
  if (!toPhoneE164) {
    return {
      ok: false,
      provider: 'WHATSAPP_CLOUD_API',
      providerMessageId: null,
      status: 'FAILED',
      failureCode: 'INVALID_PHONE',
      failureReason:
        'Client WhatsApp phone number is missing or invalid (requires valid mobile / E.164 format).',
    };
  }

  const token = env.WHATSAPP_CLOUD_API_TOKEN?.trim() || 'mock-token';
  const phoneNumberId = env.WHATSAPP_PHONE_NUMBER_ID?.trim() || 'mock-phone-id';
  const bodyParameters = buildWhatsAppTemplateParameters(input.variables);

  try {
    const resp = await transport.sendTemplateMessage({
      phoneNumberId,
      accessToken: token,
      toPhoneE164,
      templateName: input.templateName.trim(),
      languageCode: input.languageCode.trim() || 'en',
      bodyParameters,
    });

    if (!resp.ok || !resp.messageId) {
      return {
        ok: false,
        provider: 'WHATSAPP_CLOUD_API',
        providerMessageId: null,
        status: 'FAILED',
        failureCode: resp.errorCode || 'WHATSAPP_API_ERROR',
        failureReason: redactWhatsAppError(
          resp.errorMessage || 'WhatsApp Cloud API rejected message dispatch.'
        ),
      };
    }

    return {
      ok: true,
      provider: 'WHATSAPP_CLOUD_API',
      providerMessageId: resp.messageId,
      status: 'ACCEPTED',
      failureCode: '',
      failureReason: '',
    };
  } catch (err) {
    return {
      ok: false,
      provider: 'WHATSAPP_CLOUD_API',
      providerMessageId: null,
      status: 'FAILED',
      failureCode: 'WHATSAPP_NETWORK_ERROR',
      failureReason: redactWhatsAppError(err),
    };
  }
}

export function verifyWhatsAppWebhookSignatureStrict(
  rawBody: string,
  signatureHeader: string | null,
  appSecret: string
): boolean {
  if (!rawBody || !signatureHeader || !appSecret.trim()) {
    return false;
  }
  const normalized = signatureHeader.trim();
  if (!normalized.startsWith('sha256=')) {
    return false;
  }
  const providedHex = normalized.slice('sha256='.length);
  const expectedHex = createHmac('sha256', appSecret.trim())
    .update(rawBody, 'utf8')
    .digest('hex');

  const a = Buffer.from(providedHex, 'hex');
  const b = Buffer.from(expectedHex, 'hex');
  if (a.length === 0 || a.length !== b.length) {
    return false;
  }
  return timingSafeEqual(a, b);
}

const WHATSAPP_STATUS_RANK: Record<string, number> = {
  SENDING: 1,
  ACCEPTED: 2,
  SENT: 3,
  DELIVERED: 4,
  READ: 5,
  FAILED: 6,
};

export interface WhatsAppWebhookStatusEvent {
  id: string;
  status: string;
  timestamp?: string;
  errors?: Array<{ code?: number; title?: string; message?: string }>;
}

export function extractWhatsAppStatusUpdates(
  payload: unknown
): WhatsAppWebhookStatusEvent[] {
  if (!payload || typeof payload !== 'object') return [];
  const root = payload as {
    entry?: Array<{
      changes?: Array<{
        value?: {
          statuses?: WhatsAppWebhookStatusEvent[];
        };
      }>;
    }>;
  };
  const updates: WhatsAppWebhookStatusEvent[] = [];
  for (const entry of root.entry ?? []) {
    for (const change of entry.changes ?? []) {
      for (const st of change.value?.statuses ?? []) {
        if (st && typeof st.id === 'string' && typeof st.status === 'string') {
          updates.push(st);
        }
      }
    }
  }
  return updates;
}

export async function processWhatsAppWebhookRequest(params: {
  rawBody: string;
  signatureHeader: string | null;
  env?: Record<string, string | undefined>;
}): Promise<{
  ok: boolean;
  httpStatus: number;
  updatedCount: number;
  duplicateCount: number;
  message: string;
}> {
  const env = params.env ?? process.env;
  const appSecret = env.WHATSAPP_APP_SECRET?.trim() || '';

  if (!appSecret) {
    return {
      ok: false,
      httpStatus: 503,
      updatedCount: 0,
      duplicateCount: 0,
      message: 'WHATSAPP_APP_SECRET is not configured on the server.',
    };
  }

  if (
    !verifyWhatsAppWebhookSignatureStrict(
      params.rawBody,
      params.signatureHeader,
      appSecret
    )
  ) {
    return {
      ok: false,
      httpStatus: 401,
      updatedCount: 0,
      duplicateCount: 0,
      message: 'Invalid WhatsApp webhook signature.',
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(params.rawBody);
  } catch {
    return {
      ok: false,
      httpStatus: 400,
      updatedCount: 0,
      duplicateCount: 0,
      message: 'Malformed JSON webhook payload.',
    };
  }

  const statuses = extractWhatsAppStatusUpdates(parsed);
  let updatedCount = 0;
  let duplicateCount = 0;

  const statusIds = Array.from(
    new Set(statuses.map((s) => s.id).filter(Boolean))
  );
  const deliveries =
    statusIds.length > 0
      ? await prisma.financeReminderDelivery.findMany({
          where: { providerMessageId: { in: statusIds } },
          include: {
            reminderJob: {
              select: {
                id: true,
                workspaceId: true,
                clientId: true,
                paymentScheduleId: true,
                paymentInstallmentId: true,
                status: true,
              },
            },
          },
        })
      : [];
  const deliveryByProviderId = new Map(
    deliveries
      .filter((d) => d.providerMessageId)
      .map((d) => [d.providerMessageId as string, d])
  );

  for (const st of statuses) {
    const mapped =
      st.status === 'read'
        ? 'READ'
        : st.status === 'delivered'
          ? 'DELIVERED'
          : st.status === 'sent'
            ? 'SENT'
            : st.status === 'failed'
              ? 'FAILED'
              : null;
    if (!mapped) continue;

    const delivery = deliveryByProviderId.get(st.id);
    if (!delivery) continue;

    const currentRank = WHATSAPP_STATUS_RANK[delivery.status] ?? 0;
    const nextRank = WHATSAPP_STATUS_RANK[mapped] ?? 0;
    if (nextRank <= currentRank) {
      duplicateCount += 1;
      continue;
    }

    const now = new Date();
    const errorMsg =
      mapped === 'FAILED'
        ? redactWhatsAppError(
            st.errors?.[0]?.title ||
              st.errors?.[0]?.message ||
              `WhatsApp status failed (${st.errors?.[0]?.code ?? 'unknown'})`
          )
        : '';

    await prisma.$transaction(async (tx) => {
      await tx.financeReminderDelivery.update({
        where: { id: delivery.id },
        data: {
          status: mapped,
          ...(mapped === 'DELIVERED' ? { deliveredAt: now } : {}),
          ...(mapped === 'READ' ? { readAt: now } : {}),
          ...(mapped === 'FAILED'
            ? {
                failedAt: now,
                failureCode: String(st.errors?.[0]?.code ?? 'WEBHOOK_FAILED'),
                failureReason: errorMsg,
              }
            : {}),
        },
      });

      const jobCurrentRank = WHATSAPP_STATUS_RANK[delivery.reminderJob.status] ?? 0;
      if (nextRank > jobCurrentRank || mapped === 'FAILED') {
        await tx.financeReminderJob.update({
          where: { id: delivery.reminderJob.id },
          data: {
            status: mapped,
            ...(mapped === 'DELIVERED' ? { deliveredAt: now } : {}),
            ...(mapped === 'READ' ? { readAt: now } : {}),
            ...(mapped === 'FAILED' ? { lastError: errorMsg } : {}),
          },
        });
      }

      const activityType =
        mapped === 'READ'
          ? 'READ'
          : mapped === 'DELIVERED'
            ? 'DELIVERED'
            : mapped === 'FAILED'
              ? 'FAILED'
              : 'REMINDER_SENT';

      await recordCollectionActivityTx(tx, {
        workspaceId: delivery.workspaceId,
        clientId: delivery.reminderJob.clientId,
        paymentScheduleId: delivery.reminderJob.paymentScheduleId,
        paymentInstallmentId: delivery.reminderJob.paymentInstallmentId,
        reminderJobId: delivery.reminderJob.id,
        activityType,
        channel: 'WHATSAPP',
        summary: `WhatsApp webhook status update: ${mapped}`,
        notes: errorMsg,
        actorName: 'WhatsApp Cloud Webhook',
      });
    });

    updatedCount += 1;
  }

  return {
    ok: true,
    httpStatus: 200,
    updatedCount,
    duplicateCount,
    message: `Processed ${statuses.length} WhatsApp status event(s).`,
  };
}
