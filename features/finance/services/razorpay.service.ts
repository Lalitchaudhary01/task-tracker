import Razorpay from 'razorpay';
import { validateWebhookSignature } from 'razorpay/dist/utils/razorpay-utils';
import type {
  RazorpayConfigStatusDTO,
  RazorpayIntegrationStatus,
} from '../types';
import { formatRazorpayStatusLabel } from '../utils/format';

export interface RazorpayGatewayClient {
  paymentLink: {
    create(params: Record<string, unknown>): Promise<{
      id: string;
      short_url: string;
      status: string;
      amount: number;
      currency: string;
      expire_by?: number;
      reference_id?: string;
    }>;
    cancel(paymentLinkId: string): Promise<{
      id: string;
      status: string;
    }>;
    fetch(paymentLinkId: string): Promise<{
      id: string;
      status: string;
      amount: number;
      amount_paid?: number;
      currency: string;
      short_url: string;
      reference_id?: string;
    }>;
    all(params?: { count?: number }): Promise<{
      payment_links?: Array<{
        id: string;
        status: string;
        amount: number;
        amount_paid?: number;
        currency: string;
        reference_id?: string;
      }>;
    }>;
  };
  payments: {
    fetch(paymentId: string): Promise<{
      id: string;
      amount: number;
      currency: string;
      status: string;
      order_id?: string | null;
      method?: string;
      captured?: boolean;
      amount_refunded?: number;
      created_at?: number;
      notes?: Record<string, string>;
    }>;
    all(params?: { count?: number; skip?: number }): Promise<{
      items?: Array<{
        id: string;
        amount: number;
        currency: string;
        status: string;
        order_id?: string | null;
        method?: string;
        captured?: boolean;
        amount_refunded?: number;
        created_at?: number;
        notes?: Record<string, string>;
      }>;
    }>;
    refund(
      paymentId: string,
      params: Record<string, unknown>
    ): Promise<{
      id: string;
      amount: number;
      currency: string;
      payment_id: string;
      status: string;
      created_at?: number;
    }>;
  };
  refunds: {
    fetch(refundId: string): Promise<{
      id: string;
      amount: number;
      currency: string;
      payment_id: string;
      status: string;
      created_at?: number;
    }>;
  };
}

export function redactGatewayError(err: unknown): string {
  const raw =
    err instanceof Error
      ? err.message
      : typeof err === 'object' && err !== null && 'error' in err
        ? String(
            (err as { error?: { description?: string } }).error?.description ??
              'Razorpay gateway request failed.'
          )
        : 'Razorpay gateway request failed.';

  return raw
    .replace(/rzp_(?:test|live)_[A-Za-z0-9]+/g, '[REDACTED_KEY]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
    .slice(0, 300);
}

export function inspectRazorpayConfig(
  env: Record<string, string | undefined> = process.env
): RazorpayConfigStatusDTO {
  const keyId = env.RAZORPAY_KEY_ID?.trim() || '';
  const keySecret = env.RAZORPAY_KEY_SECRET?.trim() || '';
  const webhookSecret = env.RAZORPAY_WEBHOOK_SECRET?.trim() || '';
  const whatsappConfigured = Boolean(
    env.WHATSAPP_CLOUD_API_TOKEN?.trim() &&
      env.WHATSAPP_PHONE_NUMBER_ID?.trim()
  );

  const missingVars: string[] = [];
  if (!keyId) missingVars.push('RAZORPAY_KEY_ID');
  if (!keySecret) missingVars.push('RAZORPAY_KEY_SECRET');
  if (!webhookSecret) missingVars.push('RAZORPAY_WEBHOOK_SECRET');

  const keyIdMasked =
    keyId.length > 10 ? `${keyId.slice(0, 9)}••••${keyId.slice(-4)}` : null;

  if (!keyId && !keySecret && !webhookSecret) {
    return {
      status: 'NOT_CONFIGURED',
      statusLabel: formatRazorpayStatusLabel('NOT_CONFIGURED'),
      isConfigured: false,
      isTestMode: false,
      keyIdMasked: null,
      hasKeyId: false,
      hasKeySecret: false,
      hasWebhookSecret: false,
      missingVars,
      whatsappConfigured,
      message:
        'Razorpay environment variables are not set. Set RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, and RAZORPAY_WEBHOOK_SECRET on the server.',
    };
  }

  if (missingVars.length > 0) {
    return {
      status: 'CONFIGURATION_REQUIRED',
      statusLabel: formatRazorpayStatusLabel('CONFIGURATION_REQUIRED'),
      isConfigured: false,
      isTestMode: keyId.startsWith('rzp_test_'),
      keyIdMasked,
      hasKeyId: Boolean(keyId),
      hasKeySecret: Boolean(keySecret),
      hasWebhookSecret: Boolean(webhookSecret),
      missingVars,
      whatsappConfigured,
      message: `Incomplete Razorpay configuration. Missing server variable(s): ${missingVars.join(', ')}.`,
    };
  }

  if (keyId.startsWith('rzp_test_')) {
    return {
      status: 'TEST_MODE',
      statusLabel: formatRazorpayStatusLabel('TEST_MODE'),
      isConfigured: true,
      isTestMode: true,
      keyIdMasked,
      hasKeyId: true,
      hasKeySecret: true,
      hasWebhookSecret: true,
      missingVars: [],
      whatsappConfigured,
      message:
        'Razorpay Test Mode credentials detected on server. Use Test Connection to verify API authentication.',
    };
  }

  if (keyId.startsWith('rzp_live_')) {
    return {
      status: 'LIVE_MODE',
      statusLabel: formatRazorpayStatusLabel('LIVE_MODE'),
      isConfigured: true,
      isTestMode: false,
      keyIdMasked,
      hasKeyId: true,
      hasKeySecret: true,
      hasWebhookSecret: true,
      missingVars: [],
      whatsappConfigured,
      message:
        'Razorpay Live Mode credentials detected on server. Use Test Connection to verify API authentication.',
    };
  }

  return {
    status: 'CONFIGURATION_REQUIRED',
    statusLabel: formatRazorpayStatusLabel('CONFIGURATION_REQUIRED'),
    isConfigured: false,
    isTestMode: false,
    keyIdMasked,
    hasKeyId: true,
    hasKeySecret: true,
    hasWebhookSecret: true,
    missingVars: ['RAZORPAY_KEY_ID (must start with rzp_test_ or rzp_live_)'],
    whatsappConfigured,
    message:
      'RAZORPAY_KEY_ID must start with rzp_test_ (Test Mode) or rzp_live_ (Live Mode).',
  };
}

export function createOfficialRazorpayClient(
  env: Record<string, string | undefined> = process.env
): RazorpayGatewayClient {
  const status = inspectRazorpayConfig(env);
  if (!status.isConfigured) {
    throw new Error(status.message);
  }

  const instance = new Razorpay({
    key_id: env.RAZORPAY_KEY_ID!.trim(),
    key_secret: env.RAZORPAY_KEY_SECRET!.trim(),
  });

  return instance as unknown as RazorpayGatewayClient;
}

export async function testRazorpayGatewayConnection(
  env: Record<string, string | undefined> = process.env,
  gatewayOverride?: RazorpayGatewayClient
): Promise<{
  status: RazorpayIntegrationStatus;
  config: RazorpayConfigStatusDTO;
  reachable: boolean;
  message: string;
}> {
  const config = inspectRazorpayConfig(env);
  if (!config.isConfigured) {
    return {
      status: config.status,
      config,
      reachable: false,
      message: config.message,
    };
  }

  try {
    const client = gatewayOverride ?? createOfficialRazorpayClient(env);
    await client.paymentLink.all({ count: 1 });
    return {
      status: config.status,
      config,
      reachable: true,
      message: config.isTestMode
        ? 'Verified connection with Razorpay API in Test Mode.'
        : 'Verified connection with Razorpay API in Live Mode.',
    };
  } catch (err) {
    const safeErr = redactGatewayError(err);
    return {
      status: 'CONNECTION_ERROR',
      config: {
        ...config,
        status: 'CONNECTION_ERROR',
        statusLabel: formatRazorpayStatusLabel('CONNECTION_ERROR'),
        message: `Gateway verification failed: ${safeErr}`,
      },
      reachable: false,
      message: `Gateway verification failed: ${safeErr}`,
    };
  }
}

export function verifyRazorpayWebhookSignatureStrict(params: {
  rawBody: string;
  signature: string | null | undefined;
  webhookSecret?: string | null;
}): boolean {
  const sig = params.signature?.trim() || '';
  const secret =
    (params.webhookSecret ?? process.env.RAZORPAY_WEBHOOK_SECRET)?.trim() || '';

  if (!params.rawBody || !sig || !secret) {
    return false;
  }

  try {
    return validateWebhookSignature(params.rawBody, sig, secret);
  } catch {
    return false;
  }
}
