import {
  defaultEmailTransport,
  inspectEmailConfig,
  isValidEmailAddress,
  redactEmailError,
  type EmailTransport,
} from '@/features/finance/services/email.service';
import type {
  NotificationCategory,
  NotificationDeliveryChannelResult,
  NotificationSeverity,
} from '../types';
import { buildNotificationEmailHtml } from '../utils';

export interface NotificationEmailSendInput {
  recipientId: string;
  toEmail: string;
  recipientName?: string | null;
  category: NotificationCategory;
  eventType: string;
  severity: NotificationSeverity;
  title: string;
  message: string;
  link?: string | null;
  templateKey?: string | null;
}

export async function sendWorkspaceNotificationEmail(
  input: NotificationEmailSendInput,
  options?: {
    env?: Record<string, string | undefined>;
    transport?: EmailTransport;
  }
): Promise<NotificationDeliveryChannelResult> {
  const env = options?.env ?? process.env;
  const transport = options?.transport ?? defaultEmailTransport;

  if (!isValidEmailAddress(input.toEmail)) {
    return {
      recipientId: input.recipientId,
      channel: 'EMAIL',
      eventType: input.eventType,
      status: 'SKIPPED_INVALID_RECIPIENT',
      provider: null,
      providerMessageId: null,
      failureCode: 'INVALID_EMAIL',
      templateKey: input.templateKey ?? null,
    };
  }

  let provider: 'RESEND' | 'EMAIL_WEBHOOK_RELAY' = 'RESEND';
  let apiKey = env.EMAIL_API_KEY?.trim() || '';
  let fromAddress = env.EMAIL_FROM_ADDRESS?.trim() || '';
  const fromName = env.EMAIL_FROM_NAME?.trim() || 'ArthoVista Notifications';
  const relayUrl = env.EMAIL_RELAY_WEBHOOK_URL?.trim() || '';

  if (!options?.transport) {
    const cfg = inspectEmailConfig(env);
    if (!cfg.isConfigured) {
      return {
        recipientId: input.recipientId,
        channel: 'EMAIL',
        eventType: input.eventType,
        status: 'SKIPPED_NOT_CONFIGURED',
        provider: cfg.provider === 'WEBHOOK' ? 'EMAIL_WEBHOOK_RELAY' : 'RESEND',
        providerMessageId: null,
        failureCode: 'EMAIL_NOT_CONFIGURED',
        templateKey: input.templateKey ?? null,
      };
    }
    provider = cfg.provider === 'WEBHOOK' ? 'EMAIL_WEBHOOK_RELAY' : 'RESEND';
  } else {
    provider =
      (env.FINANCE_EMAIL_PROVIDER?.trim() || '').toUpperCase() === 'WEBHOOK'
        ? 'EMAIL_WEBHOOK_RELAY'
        : 'RESEND';
    apiKey = apiKey || 'test-email-key';
    fromAddress = fromAddress || 'notifications@arthovista.local';
  }

  const formattedFrom = fromName ? `${fromName} <${fromAddress}>` : fromAddress;
  const appBaseUrl =
    env.NEXT_PUBLIC_APP_URL?.trim() || env.APP_URL?.trim() || '';

  const rendered = buildNotificationEmailHtml({
    recipientName: input.recipientName,
    title: input.title,
    message: input.message,
    category: input.category,
    severity: input.severity,
    link: input.link,
    appBaseUrl,
  });

  try {
    const res = await transport.sendEmail({
      provider,
      apiKey,
      relayUrl: relayUrl || undefined,
      from: formattedFrom,
      to: input.toEmail.trim(),
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
    });

    if (!res.ok) {
      return {
        recipientId: input.recipientId,
        channel: 'EMAIL',
        eventType: input.eventType,
        status: 'FAILED',
        provider,
        providerMessageId: null,
        failureCode: res.errorCode || 'EMAIL_PROVIDER_ERROR',
        templateKey: input.templateKey ?? null,
      };
    }

    return {
      recipientId: input.recipientId,
      channel: 'EMAIL',
      eventType: input.eventType,
      status: 'ACCEPTED',
      provider,
      providerMessageId: res.messageId,
      failureCode: null,
      templateKey: input.templateKey ?? null,
    };
  } catch (err) {
    // Call redactEmailError solely to guarantee safe sanitization without throwing
    void redactEmailError(err);
    return {
      recipientId: input.recipientId,
      channel: 'EMAIL',
      eventType: input.eventType,
      status: 'FAILED',
      provider,
      providerMessageId: null,
      failureCode: 'EMAIL_TRANSPORT_ERROR',
      templateKey: input.templateKey ?? null,
    };
  }
}
