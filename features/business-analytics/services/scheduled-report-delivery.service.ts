import { loadAuthUserById, type AuthUser } from '@/lib/rbac';
import { NotificationDispatcherService } from '@/features/notifications/services';
import { buildSafeCsv } from '@/lib/utils';
import { buildMinimalPdfBuffer } from '@/features/finance/services/contract-document.service';
import {
  inspectEmailConfig,
  isValidEmailAddress,
  redactEmailError,
} from '@/features/finance/services/email.service';
import { inspectWhatsAppConfig } from '@/features/finance/services/whatsapp.service';
import { resolveAnalyticsPortalAuthorizationForUser } from '../lib/authorization';
import type {
  AnalyticsPortalPermissionKey,
  ScheduledReportDeliveryChannel,
  ScheduledReportDeliveryDetailDTO,
  ScheduledReportFormat,
  ScheduledReportRecipientType,
  ScheduledReportsIntegrationStatusDTO,
} from '../types';
import { checkUserHrPortalReadAccess } from './mis-report-execution.service';
import { checkUserFinancePortalAccess } from './revenue-collections-dataset.service';

export interface RenderableReportColumn {
  key: string;
  label: string;
}

export interface RenderedReportArtifact {
  artifactName: string;
  mimeType: string;
  contentBuffer: Buffer;
  htmlBody: string;
  textSummary: string;
  sizeBytes: number;
}

export interface ScheduleRecipientTarget {
  recipientType: ScheduledReportRecipientType;
  userId: string | null;
  email: string | null;
  displayName: string;
}

export interface AuthorizedSourceRequirements {
  requiredPermission: AnalyticsPortalPermissionKey;
  requiresFinanceAccess: boolean;
  requiresHrAccess: boolean;
  targetLink: string;
}

export interface EmailDispatchTransport {
  sendEmail(params: {
    to: string;
    subject: string;
    text: string;
    html: string;
    attachmentName: string;
    attachmentMimeType: string;
    attachmentBuffer: Buffer;
  }): Promise<{ ok: boolean; error?: string }>;
}

export function redactScheduleLogError(err: unknown): string {
  return redactEmailError(err)
    .replace(
      /(token|secret|api_key|apiKey|password)=([^\s&]+)/gi,
      '$1=[REDACTED]'
    )
    .slice(0, 280);
}

function escapeHtml(value: unknown): string {
  const str = String(value ?? '');
  return str
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function sanitizeFilenameSlug(input: string): string {
  const cleaned = input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return cleaned || 'analytics-report';
}

function formatCellValue(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  return String(value);
}

export function inspectScheduledReportIntegrations(): ScheduledReportsIntegrationStatusDTO {
  const emailCfg = inspectEmailConfig();
  const waCfg = inspectWhatsAppConfig();
  const cronSecretConfigured = Boolean(process.env.CRON_SECRET?.trim());

  return {
    inAppNotificationsReady: true,
    emailConfigured: emailCfg.isConfigured,
    emailProvider: emailCfg.provider,
    emailMessage: emailCfg.isConfigured
      ? `Email relay ready via ${emailCfg.provider} (configured from ${emailCfg.fromAddress ?? 'sender'}).`
      : emailCfg.message,
    whatsAppConfigured: waCfg.isConfigured,
    whatsAppSupportedForAnalytics: false,
    whatsAppMessage:
      'WhatsApp integration only supports pre-approved Finance installment templates; Business Analytics scheduled digests remain blocked for WhatsApp until dedicated analytics templates are approved.',
    cronEndpointPath: '/api/cron/analytics-reports',
    cronSecretConfigured,
    // PAUSED FOR VERCEL HOBBY DEPLOYMENT — original hints:
    // ? 'CRON_SECRET is configured for authenticated background dispatch at /api/cron/analytics-reports.'
    // : 'CRON_SECRET is not set in environment; external cron calls will return HTTP 503 until configured.',
    cronMessage: cronSecretConfigured
      ? 'Background cron dispatch (/api/cron/analytics-reports) is temporarily paused for Vercel Hobby deployment. Manual "Run Now" and Retry remain active.'
      : 'Background cron dispatch is temporarily paused for Vercel Hobby deployment (CRON_SECRET not set). Manual "Run Now" remains active anytime.',
  };
}

export function renderScheduledReportArtifact(params: {
  scheduleName: string;
  reportLabel: string;
  generatedAtIso: string;
  periodLabel: string;
  timezone: string;
  columns: RenderableReportColumn[];
  rows: Array<Record<string, unknown>>;
  exportFormat: ScheduledReportFormat;
  unavailableReason?: string;
}): RenderedReportArtifact {
  const {
    scheduleName,
    reportLabel,
    generatedAtIso,
    periodLabel,
    timezone,
    columns,
    rows,
    exportFormat,
    unavailableReason,
  } = params;

  const slug = sanitizeFilenameSlug(scheduleName);
  const dateStamp = generatedAtIso.slice(0, 10);
  const previewRows = rows.slice(0, 250);
  const headers = columns.map((c) => c.label);

  const htmlRows = previewRows
    .map((row) => {
      const cells = columns
        .map(
          (c) =>
            `<td style="padding:6px 10px;border-bottom:1px solid #e2e8f0;font-size:12px;color:#0f172a;">${escapeHtml(formatCellValue(row[c.key]))}</td>`
        )
        .join('');
      return `<tr>${cells}</tr>`;
    })
    .join('');

  const htmlHeader = columns
    .map(
      (c) =>
        `<th style="padding:8px 10px;text-align:left;background:#f8fafc;border-bottom:2px solid #cbd5e1;font-size:12px;color:#334155;">${escapeHtml(c.label)}</th>`
    )
    .join('');

  const htmlBody = [
    '<!DOCTYPE html>',
    '<html lang="en"><head><meta charset="utf-8" />',
    `<title>${escapeHtml(scheduleName)} — ${escapeHtml(reportLabel)}</title>`,
    '</head><body style="font-family:Inter,Arial,sans-serif;background:#ffffff;color:#0f172a;padding:24px;">',
    `<h1 style="margin:0 0 6px 0;font-size:20px;">${escapeHtml(scheduleName)}</h1>`,
    `<p style="margin:0 0 16px 0;font-size:13px;color:#475569;">Report: <strong>${escapeHtml(reportLabel)}</strong> · Period: ${escapeHtml(periodLabel)} · Timezone: ${escapeHtml(timezone)} · Rows: ${rows.length}</p>`,
    unavailableReason
      ? `<p style="padding:10px 12px;background:#fffbeb;border:1px solid #fde68a;border-radius:6px;font-size:12px;color:#92400e;">Disclosure: ${escapeHtml(unavailableReason)}</p>`
      : '',
    `<table style="width:100%;border-collapse:collapse;border:1px solid #e2e8f0;"><thead><tr>${htmlHeader}</tr></thead><tbody>${htmlRows || `<tr><td colspan="${Math.max(1, columns.length)}" style="padding:12px;font-size:12px;color:#64748b;">No rows for selected period.</td></tr>`}</tbody></table>`,
    rows.length > previewRows.length
      ? `<p style="margin-top:10px;font-size:11px;color:#64748b;">Showing first ${previewRows.length} of ${rows.length} rows in inline preview.</p>`
      : '',
    '</body></html>',
  ].join('');

  const textSummary = [
    `Scheduled Report: ${scheduleName}`,
    `Report Source: ${reportLabel}`,
    `Period: ${periodLabel} (${timezone})`,
    `Generated: ${generatedAtIso}`,
    `Total Rows: ${rows.length}`,
    ...(unavailableReason ? [`Disclosure: ${unavailableReason}`] : []),
  ].join('\n');

  if (exportFormat === 'CSV') {
    const matrix = rows.map((row) =>
      columns.map((c) => {
        const val = row[c.key];
        if (
          typeof val === 'string' ||
          typeof val === 'number' ||
          typeof val === 'boolean' ||
          val === null ||
          val === undefined
        ) {
          return val;
        }
        return String(val);
      })
    );
    const csvContent = buildSafeCsv(headers, matrix);
    const buffer = Buffer.from(csvContent, 'utf8');
    return {
      artifactName: `${slug}-${dateStamp}.csv`,
      mimeType: 'text/csv; charset=utf-8',
      contentBuffer: buffer,
      htmlBody,
      textSummary,
      sizeBytes: buffer.byteLength,
    };
  }

  if (exportFormat === 'PDF') {
    const pdfLines: string[] = [
      `Schedule: ${scheduleName}`,
      `Report: ${reportLabel}`,
      `Period: ${periodLabel} (${timezone})`,
      `Generated At: ${generatedAtIso}`,
      `Rows Included: ${rows.length}`,
      ...(unavailableReason ? [`Disclosure: ${unavailableReason}`] : []),
      '------------------------------------------------------------',
    ];

    for (const row of rows.slice(0, 120)) {
      const line = columns
        .slice(0, 6)
        .map((c) => `${c.label}: ${formatCellValue(row[c.key])}`)
        .join(' | ');
      pdfLines.push(line.slice(0, 110));
    }

    if (rows.length > 120) {
      pdfLines.push(`... (${rows.length - 120} additional rows truncated in PDF digest)`);
    }

    const pdfBuffer = buildMinimalPdfBuffer({
      title: scheduleName,
      subtitle: `${reportLabel} (${periodLabel})`,
      watermarkBanner: 'ARTHOVISTA ANALYTICS AUTOMATION',
      bodyLines: pdfLines,
    });

    return {
      artifactName: `${slug}-${dateStamp}.pdf`,
      mimeType: 'application/pdf',
      contentBuffer: pdfBuffer,
      htmlBody,
      textSummary,
      sizeBytes: pdfBuffer.byteLength,
    };
  }

  const htmlBuffer = Buffer.from(htmlBody, 'utf8');
  return {
    artifactName: `${slug}-${dateStamp}.html`,
    mimeType: 'text/html; charset=utf-8',
    contentBuffer: htmlBuffer,
    htmlBody,
    textSummary,
    sizeBytes: htmlBuffer.byteLength,
  };
}

export const defaultScheduleEmailTransport: EmailDispatchTransport = {
  async sendEmail(params) {
    const config = inspectEmailConfig();
    if (!config.isConfigured || !config.provider) {
      return {
        ok: false,
        error: config.message,
      };
    }

    try {
      if (config.provider === 'RESEND') {
        const apiKey = process.env.EMAIL_API_KEY?.trim() ?? '';
        const res = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: config.fromAddress,
            to: [params.to],
            subject: params.subject,
            text: params.text,
            html: params.html,
            attachments: [
              {
                filename: params.attachmentName,
                content: params.attachmentBuffer.toString('base64'),
              },
            ],
          }),
          signal: AbortSignal.timeout(15000),
        });
        if (!res.ok) {
          const rawErr = await res.text().catch(() => '');
          return {
            ok: false,
            error: redactScheduleLogError(
              `Resend HTTP ${res.status}: ${rawErr.slice(0, 120)}`
            ),
          };
        }
        return { ok: true };
      }

      // Generic HTTP webhook relay (FINANCE_EMAIL_PROVIDER=WEBHOOK)
      const webhookUrl = process.env.EMAIL_RELAY_WEBHOOK_URL?.trim() ?? '';
      const apiKey = process.env.EMAIL_API_KEY?.trim() ?? '';
      const res = await fetch(webhookUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
        },
        body: JSON.stringify({
          from: config.fromAddress,
          to: params.to,
          subject: params.subject,
          text: params.text,
          html: params.html,
          attachment: {
            filename: params.attachmentName,
            mimeType: params.attachmentMimeType,
            base64: params.attachmentBuffer.toString('base64'),
          },
        }),
        signal: AbortSignal.timeout(15000),
      });
      if (!res.ok) {
        const rawErr = await res.text().catch(() => '');
        return {
          ok: false,
          error: redactScheduleLogError(
            `Webhook HTTP ${res.status}: ${rawErr.slice(0, 120)}`
          ),
        };
      }
      return { ok: true };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Email dispatch failed.';
      return { ok: false, error: redactScheduleLogError(msg) };
    }
  },
};

export async function revalidateWorkspaceRecipientAccess(params: {
  recipientUserId: string;
  workspaceId: string;
  requirements: AuthorizedSourceRequirements;
  loadUserFn?: (userId: string) => Promise<AuthUser | null>;
  checkFinanceFn?: (user: AuthUser) => Promise<boolean>;
}): Promise<{ authorized: boolean; user?: AuthUser; reason?: string }> {
  const loadUser = params.loadUserFn ?? loadAuthUserById;
  const checkFinance = params.checkFinanceFn ?? checkUserFinancePortalAccess;

  const recipientUser = await loadUser(params.recipientUserId);
  if (
    !recipientUser ||
    recipientUser.status !== 'ACTIVE' ||
    recipientUser.deletedAt !== null
  ) {
    return {
      authorized: false,
      reason: 'Recipient account is inactive or deleted.',
    };
  }
  if (recipientUser.workspaceId !== params.workspaceId) {
    return {
      authorized: false,
      reason: 'Recipient belongs to another workspace.',
    };
  }

  const decision = resolveAnalyticsPortalAuthorizationForUser(
    recipientUser,
    params.workspaceId
  );
  if (!decision.authorized) {
    return {
      authorized: false,
      reason: 'Recipient lacks analytics.portal.view access.',
    };
  }

  const perms = new Set(decision.grantedPermissions);
  const isMainAdmin = Boolean(
    recipientUser.isAdmin || recipientUser.roleName === 'ADMIN'
  );
  if (!isMainAdmin && !perms.has(params.requirements.requiredPermission)) {
    return {
      authorized: false,
      reason: `Recipient lacks required ${params.requirements.requiredPermission} permission.`,
    };
  }

  if (params.requirements.requiresFinanceAccess) {
    const hasFinance = await checkFinance(recipientUser);
    if (!hasFinance) {
      return {
        authorized: false,
        reason: 'Recipient lacks Finance module authorization.',
      };
    }
  }

  if (
    params.requirements.requiresHrAccess &&
    !checkUserHrPortalReadAccess(recipientUser)
  ) {
    return {
      authorized: false,
      reason: 'Recipient lacks HR access (hr.view).',
    };
  }

  return { authorized: true, user: recipientUser };
}

export async function dispatchScheduledReport(params: {
  scheduleId: string;
  scheduleName: string;
  reportLabel: string;
  workspaceId: string;
  periodLabel: string;
  deliveryChannel: ScheduledReportDeliveryChannel;
  recipients: ScheduleRecipientTarget[];
  artifact: RenderedReportArtifact;
  requirements: AuthorizedSourceRequirements;
  emailTransport?: EmailDispatchTransport;
  loadUserFn?: (userId: string) => Promise<AuthUser | null>;
  checkFinanceFn?: (user: AuthUser) => Promise<boolean>;
}): Promise<{
  deliveredCount: number;
  failedCount: number;
  skippedCount: number;
  deliveryDetails: ScheduledReportDeliveryDetailDTO[];
  errorSummary: string;
}> {
  const {
    scheduleId,
    scheduleName,
    reportLabel,
    workspaceId,
    periodLabel,
    deliveryChannel,
    recipients,
    artifact,
    requirements,
    emailTransport = defaultScheduleEmailTransport,
    loadUserFn,
    checkFinanceFn,
  } = params;

  const details: ScheduledReportDeliveryDetailDTO[] = [];

  if (deliveryChannel === 'WHATSAPP') {
    for (const r of recipients) {
      details.push({
        recipientType: r.recipientType,
        recipientLabel: r.displayName || r.email || r.userId || 'Recipient',
        status: 'FAILED',
        reason:
          'WhatsApp analytics digest templates are not configured.',
      });
    }
    return {
      deliveredCount: 0,
      failedCount: recipients.length,
      skippedCount: 0,
      deliveryDetails: details,
      errorSummary:
        'WhatsApp analytics delivery is unavailable without approved analytics message templates.',
    };
  }

  if (deliveryChannel === 'IN_APP') {
    const validationResults = await Promise.all(
      recipients.map(async (r) => {
        if (r.recipientType !== 'WORKSPACE_USER' || !r.userId) {
          return {
            ok: false as const,
            detail: {
              recipientType: r.recipientType,
              recipientLabel: r.displayName || r.email || 'External recipient',
              status: 'SKIPPED' as const,
              reason: 'In-app notifications target authorized workspace users only.',
            },
          };
        }

        const authCheck = await revalidateWorkspaceRecipientAccess({
          recipientUserId: r.userId,
          workspaceId,
          requirements,
          loadUserFn,
          checkFinanceFn,
        });
        if (!authCheck.authorized || !authCheck.user) {
          return {
            ok: false as const,
            detail: {
              recipientType: 'WORKSPACE_USER' as const,
              recipientLabel: r.displayName || r.userId,
              status: 'SKIPPED' as const,
              reason: authCheck.reason ?? 'Recipient unauthorized at execution time.',
            },
          };
        }

        return {
          ok: true as const,
          userId: authCheck.user.id,
          label: authCheck.user.name,
        };
      })
    );

    const authorizedRecipients: Array<{ userId: string; label: string }> = [];
    for (const res of validationResults) {
      if (res.ok) {
        authorizedRecipients.push({ userId: res.userId, label: res.label });
      } else {
        details.push(res.detail);
      }
    }

    if (authorizedRecipients.length > 0) {
      const now = new Date();
      const timestampLabel = now.toISOString();
      await NotificationDispatcherService.dispatch({
        workspaceId,
        recipientIds: authorizedRecipients.map((recipient) => recipient.userId),
        category: 'ANALYTICS',
        eventType: 'ANALYTICS_SCHEDULED_REPORT_READY',
        severity: 'INFO',
        title: `Scheduled Report Ready: ${scheduleName}`,
        message: `${reportLabel} (${periodLabel}) — ${artifact.artifactName} (${artifact.sizeBytes} bytes) generated successfully.`,
        timestamp: timestampLabel,
        link: requirements.targetLink,
        targetId: scheduleId,
        targetType: 'BUSINESS_ANALYTICS',
        skipRecipientUserValidation: true,
        excludeActor: false,
      });

      for (const recipient of authorizedRecipients) {
        details.push({
          recipientType: 'WORKSPACE_USER',
          recipientLabel: recipient.label,
          status: 'DELIVERED',
          reason: 'Delivered via workspace notification center.',
        });
      }
    }

    const deliveredCount = details.filter((d) => d.status === 'DELIVERED').length;
    const skippedCount = details.filter((d) => d.status === 'SKIPPED').length;
    return {
      deliveredCount,
      failedCount: 0,
      skippedCount,
      deliveryDetails: details,
      errorSummary:
        deliveredCount === 0 && skippedCount > 0
          ? 'All workspace recipients were skipped because permissions or account status failed validation.'
          : '',
    };
  }

  // EMAIL channel
  const emailCfg = inspectEmailConfig();
  if (!emailCfg.isConfigured) {
    for (const r of recipients) {
      details.push({
        recipientType: r.recipientType,
        recipientLabel: r.displayName || r.email || r.userId || 'Recipient',
        status: 'FAILED',
        reason: emailCfg.message,
      });
    }
    return {
      deliveredCount: 0,
      failedCount: recipients.length,
      skippedCount: 0,
      deliveryDetails: details,
      errorSummary: emailCfg.message,
    };
  }

  const emailDispatchResults = await Promise.all(
    recipients.map(async (r): Promise<ScheduledReportDeliveryDetailDTO> => {
      let targetEmail = r.email?.trim() ?? '';
      let label = r.displayName || targetEmail || r.userId || 'Recipient';

      if (r.recipientType === 'WORKSPACE_USER') {
        if (!r.userId) {
          return {
            recipientType: 'WORKSPACE_USER',
            recipientLabel: label,
            status: 'SKIPPED',
            reason: 'Missing workspace userId.',
          };
        }

        const authCheck = await revalidateWorkspaceRecipientAccess({
          recipientUserId: r.userId,
          workspaceId,
          requirements,
          loadUserFn,
          checkFinanceFn,
        });
        if (!authCheck.authorized || !authCheck.user) {
          return {
            recipientType: 'WORKSPACE_USER',
            recipientLabel: label,
            status: 'SKIPPED',
            reason: authCheck.reason ?? 'Recipient unauthorized at execution time.',
          };
        }
        targetEmail = authCheck.user.email;
        label = authCheck.user.name;
      }

      if (!isValidEmailAddress(targetEmail)) {
        return {
          recipientType: r.recipientType,
          recipientLabel: label,
          status: 'FAILED',
          reason: 'Invalid recipient email address.',
        };
      }

      const sendRes = await emailTransport.sendEmail({
        to: targetEmail,
        subject: `[ArthoVista MIS] ${scheduleName} (${periodLabel})`,
        text: artifact.textSummary,
        html: artifact.htmlBody,
        attachmentName: artifact.artifactName,
        attachmentMimeType: artifact.mimeType,
        attachmentBuffer: artifact.contentBuffer,
      });

      if (sendRes.ok) {
        return {
          recipientType: r.recipientType,
          recipientLabel: label,
          status: 'DELIVERED',
          reason: `Sent via ${emailCfg.provider ?? 'EMAIL'}.`,
        };
      }

      return {
        recipientType: r.recipientType,
        recipientLabel: label,
        status: 'FAILED',
        reason: redactScheduleLogError(sendRes.error ?? 'Email send failed.'),
      };
    })
  );
  details.push(...emailDispatchResults);

  const deliveredCount = details.filter((d) => d.status === 'DELIVERED').length;
  const failedCount = details.filter((d) => d.status === 'FAILED').length;
  const skippedCount = details.filter((d) => d.status === 'SKIPPED').length;
  const firstFailure = details.find((d) => d.status === 'FAILED')?.reason ?? '';

  return {
    deliveredCount,
    failedCount,
    skippedCount,
    deliveryDetails: details,
    errorSummary: failedCount > 0 ? redactScheduleLogError(firstFailure) : '',
  };
}
