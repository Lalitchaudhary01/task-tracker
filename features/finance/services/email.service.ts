import type { EmailConfigStatusDTO } from '../types';

export interface EmailReminderTemplateVariables {
  clientName: string;
  companyName: string;
  projectName: string;
  installmentReference: string;
  installmentName: string;
  dueDate: string;
  amountDueDisplay: string;
  outstandingBalanceDisplay: string;
  paymentLinkUrl: string | null;
  paymentLinkNotice: string;
  financeSupportEmail: string;
  financeSupportPhone: string;
  customNote: string;
}

export interface EmailDispatchResult {
  ok: boolean;
  provider: 'RESEND' | 'EMAIL_WEBHOOK_RELAY';
  providerMessageId: string | null;
  // IMPORTANT: Provider returning 2xx means the request was ACCEPTED for delivery,
  // never falsely reported as confirmed DELIVERED without webhook/DSN confirmation.
  status: 'ACCEPTED' | 'FAILED';
  failureCode: string;
  failureReason: string;
}

export interface EmailTransport {
  sendEmail(params: {
    provider: 'RESEND' | 'EMAIL_WEBHOOK_RELAY';
    apiKey: string;
    relayUrl?: string;
    from: string;
    to: string;
    subject: string;
    html: string;
    text: string;
  }): Promise<{
    ok: boolean;
    messageId: string | null;
    errorCode?: string;
    errorMessage?: string;
  }>;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function isValidEmailAddress(email: string): boolean {
  return EMAIL_PATTERN.test(email.trim());
}

export function inspectEmailConfig(
  env: Record<string, string | undefined> = process.env
): EmailConfigStatusDTO {
  const providerRaw = (env.FINANCE_EMAIL_PROVIDER?.trim() || '').toUpperCase();
  const apiKey = env.EMAIL_API_KEY?.trim() || '';
  const fromAddress = env.EMAIL_FROM_ADDRESS?.trim() || '';
  const relayUrl = env.EMAIL_RELAY_WEBHOOK_URL?.trim() || '';

  const missingVars: string[] = [];
  if (!providerRaw) missingVars.push('FINANCE_EMAIL_PROVIDER');
  if (!apiKey) missingVars.push('EMAIL_API_KEY');
  if (!fromAddress) missingVars.push('EMAIL_FROM_ADDRESS');
  if (providerRaw === 'WEBHOOK' && !relayUrl) {
    missingVars.push('EMAIL_RELAY_WEBHOOK_URL');
  }

  if (!providerRaw && !apiKey && !fromAddress && !relayUrl) {
    return {
      status: 'NOT_CONFIGURED',
      statusLabel: 'Not Configured',
      provider: 'NONE',
      isConfigured: false,
      fromAddress: null,
      missingVars,
      message:
        'Transactional email environment variables are not configured. Set FINANCE_EMAIL_PROVIDER ("RESEND" or "WEBHOOK"), EMAIL_API_KEY, and EMAIL_FROM_ADDRESS.',
    };
  }

  const supported = providerRaw === 'RESEND' || providerRaw === 'WEBHOOK';
  if (!supported || missingVars.length > 0 || !isValidEmailAddress(fromAddress)) {
    return {
      status: 'CONFIGURATION_REQUIRED',
      statusLabel: 'Configuration Required',
      provider: providerRaw || 'UNSPECIFIED',
      isConfigured: false,
      fromAddress: isValidEmailAddress(fromAddress) ? fromAddress : null,
      missingVars,
      message: !supported
        ? 'Unsupported FINANCE_EMAIL_PROVIDER. Expected "RESEND" or "WEBHOOK".'
        : `Incomplete Email configuration. Missing or invalid: ${missingVars.join(', ')}.`,
    };
  }

  return {
    status: 'CONFIGURED',
    statusLabel: 'Server Configured',
    provider: providerRaw,
    isConfigured: true,
    fromAddress,
    missingVars: [],
    message: `Email provider ${providerRaw} is configured for transactional payment reminders (${fromAddress}).`,
  };
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderEmailSubject(
  template: string,
  vars: EmailReminderTemplateVariables
): string {
  const base =
    template.trim() ||
    'Payment Reminder: {{installmentReference}} due {{dueDate}}';
  return base
    .replace(/\{\{clientName\}\}/g, vars.clientName)
    .replace(/\{\{companyName\}\}/g, vars.companyName)
    .replace(/\{\{projectName\}\}/g, vars.projectName)
    .replace(/\{\{installmentReference\}\}/g, vars.installmentReference)
    .replace(/\{\{dueDate\}\}/g, vars.dueDate)
    .replace(/\{\{amountDue\}\}/g, vars.amountDueDisplay)
    .slice(0, 200);
}

export function buildPaymentReminderEmailContent(
  vars: EmailReminderTemplateVariables
): { html: string; text: string } {
  const safeClient = escapeHtml(vars.clientName);
  const safeCompany = escapeHtml(vars.companyName);
  const safeProject = escapeHtml(vars.projectName || 'Retainer / Project Services');
  const safeInst = escapeHtml(`${vars.installmentName} (${vars.installmentReference})`);
  const safeDue = escapeHtml(vars.dueDate);
  const safeAmt = escapeHtml(vars.amountDueDisplay);
  const safeOutstanding = escapeHtml(vars.outstandingBalanceDisplay);
  const safeSupport = escapeHtml(
    [vars.financeSupportEmail, vars.financeSupportPhone].filter(Boolean).join(' • ') ||
      'Finance Desk'
  );
  const safeNote = vars.customNote ? escapeHtml(vars.customNote) : '';
  const safeLink =
    vars.paymentLinkUrl && /^https?:\/\//i.test(vars.paymentLinkUrl)
      ? vars.paymentLinkUrl
      : null;

  const html = `<!doctype html>
<html lang="en">
<body style="margin:0;padding:24px;background:#f4f5f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#18181b;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e4e4e7;border-radius:12px;overflow:hidden;">
    <tr>
      <td style="padding:20px 24px;background:#4338ca;color:#ffffff;">
        <div style="font-size:12px;text-transform:uppercase;letter-spacing:0.08em;opacity:0.85;">${safeCompany}</div>
        <h1 style="margin:6px 0 0;font-size:18px;font-weight:700;">Payment Reminder</h1>
      </td>
    </tr>
    <tr>
      <td style="padding:24px;">
        <p style="margin:0 0 14px;font-size:14px;line-height:1.6;">Hello ${safeClient},</p>
        <p style="margin:0 0 18px;font-size:14px;line-height:1.6;">This is an automated payment reminder from <strong>${safeCompany}</strong> regarding <strong>${safeProject}</strong>.</p>
        <table role="presentation" width="100%" cellspacing="0" cellpadding="8" style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;font-size:13px;">
          <tr><td style="color:#64748b;">Installment</td><td style="font-weight:600;text-align:right;">${safeInst}</td></tr>
          <tr><td style="color:#64748b;">Due Date</td><td style="font-weight:600;text-align:right;">${safeDue}</td></tr>
          <tr><td style="color:#64748b;">Amount Due</td><td style="font-weight:700;text-align:right;">${safeAmt}</td></tr>
          <tr><td style="color:#64748b;">Current Outstanding</td><td style="font-weight:700;text-align:right;color:#b91c1c;">${safeOutstanding}</td></tr>
        </table>
        ${safeNote ? `<p style="margin:16px 0 0;padding:12px;background:#fffbeb;border:1px solid #fde68a;border-radius:8px;font-size:13px;color:#78350f;">${safeNote}</p>` : ''}
        ${
          safeLink
            ? `<div style="margin:22px 0;"><a href="${escapeHtml(safeLink)}" style="display:inline-block;padding:11px 20px;background:#635bdb;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:600;font-size:13px;">Pay Securely Online</a></div>`
            : `<p style="margin:18px 0;font-size:13px;color:#475569;">${escapeHtml(vars.paymentLinkNotice)}</p>`
        }
        <p style="margin:20px 0 0;font-size:12px;color:#64748b;line-height:1.5;">Questions or payment proof? Contact ${safeSupport}.<br/>If you have already remitted payment, please ignore this notice while verification completes.</p>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const textLines = [
    `Payment Reminder from ${vars.companyName}`,
    '',
    `Hello ${vars.clientName},`,
    `Project: ${vars.projectName || 'Services'}`,
    `Installment: ${vars.installmentName} (${vars.installmentReference})`,
    `Due Date: ${vars.dueDate}`,
    `Amount Due: ${vars.amountDueDisplay}`,
    `Current Outstanding: ${vars.outstandingBalanceDisplay}`,
    vars.customNote ? `Note: ${vars.customNote}` : '',
    safeLink ? `Pay online: ${safeLink}` : vars.paymentLinkNotice,
    '',
    `Finance Contact: ${vars.financeSupportEmail || vars.financeSupportPhone || 'Finance Desk'}`,
  ].filter((line) => line !== '');

  return { html, text: textLines.join('\n') };
}

export function redactEmailError(err: unknown): string {
  const raw =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
        ? err
        : 'Email provider request failed.';

  return raw
    .replace(/re_[A-Za-z0-9_]+/g, '[REDACTED_EMAIL_KEY]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[REDACTED_EMAIL]')
    .slice(0, 280);
}

export const defaultEmailTransport: EmailTransport = {
  async sendEmail(params) {
    const endpoint =
      params.provider === 'RESEND'
        ? 'https://api.resend.com/emails'
        : params.relayUrl || '';

    if (!endpoint) {
      return {
        ok: false,
        messageId: null,
        errorCode: 'MISSING_ENDPOINT',
        errorMessage: 'Email endpoint URL is not configured.',
      };
    }

    const body =
      params.provider === 'RESEND'
        ? {
            from: params.from,
            to: [params.to],
            subject: params.subject,
            html: params.html,
            text: params.text,
          }
        : {
            from: params.from,
            to: params.to,
            subject: params.subject,
            html: params.html,
            text: params.text,
          };

    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${params.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(12000),
    });

    const json = (await response.json().catch(() => null)) as {
      id?: string;
      messageId?: string;
      message?: string;
      error?: { message?: string };
    } | null;

    if (!response.ok) {
      return {
        ok: false,
        messageId: null,
        errorCode: `HTTP_${response.status}`,
        errorMessage:
          json?.error?.message ||
          json?.message ||
          `Email provider HTTP ${response.status}`,
      };
    }

    return {
      ok: true,
      messageId: json?.id || json?.messageId || `email-${Date.now()}`,
    };
  },
};

export async function sendTransactionalPaymentEmail(
  input: {
    toEmail: string;
    subjectTemplate: string;
    variables: EmailReminderTemplateVariables;
  },
  options?: {
    env?: Record<string, string | undefined>;
    transport?: EmailTransport;
  }
): Promise<EmailDispatchResult> {
  const env = options?.env ?? process.env;
  const transport = options?.transport ?? defaultEmailTransport;

  if (!isValidEmailAddress(input.toEmail)) {
    return {
      ok: false,
      provider: 'RESEND',
      providerMessageId: null,
      status: 'FAILED',
      failureCode: 'INVALID_EMAIL',
      failureReason: 'Client email address is missing or invalid.',
    };
  }

  let provider: 'RESEND' | 'EMAIL_WEBHOOK_RELAY' = 'RESEND';
  let apiKey = env.EMAIL_API_KEY?.trim() || 'mock-key';
  let from = env.EMAIL_FROM_ADDRESS?.trim() || 'finance@example.com';
  const relayUrl = env.EMAIL_RELAY_WEBHOOK_URL?.trim() || '';

  if (!options?.transport) {
    const cfg = inspectEmailConfig(env);
    if (!cfg.isConfigured) {
      return {
        ok: false,
        provider: cfg.provider === 'WEBHOOK' ? 'EMAIL_WEBHOOK_RELAY' : 'RESEND',
        providerMessageId: null,
        status: 'FAILED',
        failureCode: 'EMAIL_NOT_CONFIGURED',
        failureReason: cfg.message,
      };
    }
    provider = cfg.provider === 'WEBHOOK' ? 'EMAIL_WEBHOOK_RELAY' : 'RESEND';
    apiKey = env.EMAIL_API_KEY?.trim() || '';
    const fromName = env.EMAIL_FROM_NAME?.trim();
    from = fromName ? `${fromName} <${cfg.fromAddress}>` : cfg.fromAddress!;
  } else {
    provider =
      (env.FINANCE_EMAIL_PROVIDER?.trim() || '').toUpperCase() === 'WEBHOOK'
        ? 'EMAIL_WEBHOOK_RELAY'
        : 'RESEND';
  }

  const subject = renderEmailSubject(input.subjectTemplate, input.variables);
  const { html, text } = buildPaymentReminderEmailContent(input.variables);

  try {
    const resp = await transport.sendEmail({
      provider,
      apiKey,
      relayUrl,
      from,
      to: input.toEmail.trim(),
      subject,
      html,
      text,
    });

    if (!resp.ok || !resp.messageId) {
      return {
        ok: false,
        provider,
        providerMessageId: null,
        status: 'FAILED',
        failureCode: resp.errorCode || 'EMAIL_PROVIDER_ERROR',
        failureReason: redactEmailError(
          resp.errorMessage || 'Email provider did not accept the request.'
        ),
      };
    }

    return {
      ok: true,
      provider,
      providerMessageId: resp.messageId,
      status: 'ACCEPTED',
      failureCode: '',
      failureReason: '',
    };
  } catch (err) {
    return {
      ok: false,
      provider,
      providerMessageId: null,
      status: 'FAILED',
      failureCode: 'EMAIL_NETWORK_ERROR',
      failureReason: redactEmailError(err),
    };
  }
}
