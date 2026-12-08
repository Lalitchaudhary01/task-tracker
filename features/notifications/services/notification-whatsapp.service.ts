import {
  defaultWhatsAppTransport,
  inspectWhatsAppConfig,
  normalizePhoneToE164,
  redactWhatsAppError,
  type WhatsAppTransport,
} from '@/features/finance/services/whatsapp.service';
import type {
  NotificationDeliveryChannelResult,
  NotificationTemplateDTO,
} from '../types';

export interface NotificationWhatsAppSendInput {
  recipientId: string;
  toPhone: string;
  recipientName?: string | null;
  eventType: string;
  title: string;
  message: string;
  template: NotificationTemplateDTO | null;
  bodyParameters?: string[];
  languageCode?: string;
}

/**
 * Sends opt-in WhatsApp notifications strictly via approved templates and the
 * shared WhatsApp Cloud API transport. Never sends unapproved free-form messages.
 */
export async function sendWorkspaceNotificationWhatsApp(
  input: NotificationWhatsAppSendInput,
  options?: {
    env?: Record<string, string | undefined>;
    transport?: WhatsAppTransport;
  }
): Promise<NotificationDeliveryChannelResult> {
  const env = options?.env ?? process.env;
  const transport = options?.transport ?? defaultWhatsAppTransport;

  if (
    !input.template ||
    !input.template.isActive ||
    input.template.channel !== 'WHATSAPP'
  ) {
    return {
      recipientId: input.recipientId,
      channel: 'WHATSAPP',
      eventType: input.eventType,
      status: 'SKIPPED_TEMPLATE_REQUIRED',
      provider: 'WHATSAPP_CLOUD_API',
      providerMessageId: null,
      failureCode: 'APPROVED_WHATSAPP_TEMPLATE_REQUIRED',
      templateKey: null,
    };
  }

  const toPhoneE164 = normalizePhoneToE164(input.toPhone);
  if (!toPhoneE164) {
    return {
      recipientId: input.recipientId,
      channel: 'WHATSAPP',
      eventType: input.eventType,
      status: 'SKIPPED_INVALID_RECIPIENT',
      provider: 'WHATSAPP_CLOUD_API',
      providerMessageId: null,
      failureCode: 'INVALID_WHATSAPP_PHONE',
      templateKey: input.template.key,
    };
  }

  let phoneNumberId = env.WHATSAPP_PHONE_NUMBER_ID?.trim() || '';
  let accessToken = env.WHATSAPP_CLOUD_API_TOKEN?.trim() || '';

  if (!options?.transport) {
    const cfg = inspectWhatsAppConfig(env);
    if (!cfg.isConfigured) {
      return {
        recipientId: input.recipientId,
        channel: 'WHATSAPP',
        eventType: input.eventType,
        status: 'SKIPPED_NOT_CONFIGURED',
        provider: 'WHATSAPP_CLOUD_API',
        providerMessageId: null,
        failureCode: 'WHATSAPP_NOT_CONFIGURED',
        templateKey: input.template.key,
      };
    }
  } else {
    phoneNumberId = phoneNumberId || 'mock-phone-number-id';
    accessToken = accessToken || 'mock-wa-token';
  }

  const bodyParameters =
    input.bodyParameters && input.bodyParameters.length > 0
      ? input.bodyParameters.map((v) => v.slice(0, 240))
      : [
          (input.recipientName ?? '').trim().slice(0, 100) || 'Team Member',
          input.title.trim().slice(0, 160),
          input.message.trim().slice(0, 240),
        ];

  try {
    const res = await transport.sendTemplateMessage({
      phoneNumberId,
      accessToken,
      toPhoneE164,
      templateName: input.template.key,
      languageCode: input.languageCode || 'en',
      bodyParameters,
    });

    if (!res.ok) {
      return {
        recipientId: input.recipientId,
        channel: 'WHATSAPP',
        eventType: input.eventType,
        status: 'FAILED',
        provider: 'WHATSAPP_CLOUD_API',
        providerMessageId: null,
        failureCode: res.errorCode || 'WHATSAPP_PROVIDER_ERROR',
        templateKey: input.template.key,
      };
    }

    return {
      recipientId: input.recipientId,
      channel: 'WHATSAPP',
      eventType: input.eventType,
      status: 'SENT',
      provider: 'WHATSAPP_CLOUD_API',
      providerMessageId: res.messageId,
      failureCode: null,
      templateKey: input.template.key,
    };
  } catch (err) {
    void redactWhatsAppError(err);
    return {
      recipientId: input.recipientId,
      channel: 'WHATSAPP',
      eventType: input.eventType,
      status: 'FAILED',
      provider: 'WHATSAPP_CLOUD_API',
      providerMessageId: null,
      failureCode: 'WHATSAPP_TRANSPORT_ERROR',
      templateKey: input.template.key,
    };
  }
}
