import { sanitizeSharedAuditMetadata } from '@/lib/audit-sanitize';
import { ALL_NOTIFICATION_CATEGORIES } from '../constants';
import type {
  NotificationCategory,
  NotificationChannel,
  NotificationCursorPayload,
  NotificationSeverity,
  UnreadCountSummary,
  UserNotificationPreferenceDTO,
  WorkspaceNotificationPolicyFlags,
} from '../types';

export { ALL_NOTIFICATION_CATEGORIES };

export function createEmptyCategoryUnreadMap(): Record<NotificationCategory, number> {
  return {
    GENERAL: 0,
    TASKS: 0,
    PROJECTS: 0,
    HR: 0,
    DRIVE: 0,
    ANALYTICS: 0,
    FINANCE: 0,
    SECURITY: 0,
    SYSTEM: 0,
  };
}

export function summarizeCategoryUnreadRows(
  rows: Array<{ category: string; count: number }>
): UnreadCountSummary {
  const byCategory = createEmptyCategoryUnreadMap();
  let unreadCount = 0;

  for (const row of rows) {
    const count = Math.max(0, Number(row.count) || 0);
    if (
      Object.prototype.hasOwnProperty.call(byCategory, row.category)
    ) {
      const cat = row.category as NotificationCategory;
      byCategory[cat] += count;
    }
    unreadCount += count;
  }

  return { unreadCount, byCategory };
}

export function encodeNotificationCursor(
  payload: NotificationCursorPayload
): string {
  const json = JSON.stringify({ c: payload.createdAt, i: payload.id });
  return Buffer.from(json, 'utf8').toString('base64url');
}

export function decodeNotificationCursor(
  rawCursor?: string | null
):
  | { ok: true; value: { createdAt: Date; id: string } }
  | { ok: false; error: string } {
  const trimmed = rawCursor?.trim();
  if (!trimmed) {
    return { ok: false, error: 'Empty pagination cursor.' };
  }

  try {
    const decoded = Buffer.from(trimmed, 'base64url').toString('utf8');
    const parsed = JSON.parse(decoded) as { c?: unknown; i?: unknown };
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      typeof parsed.c !== 'string' ||
      typeof parsed.i !== 'string'
    ) {
      return { ok: false, error: 'Invalid pagination cursor format.' };
    }

    const id = parsed.i.trim();
    if (!id || id.length > 80) {
      return { ok: false, error: 'Invalid pagination cursor ID.' };
    }

    const createdAt = new Date(parsed.c);
    if (Number.isNaN(createdAt.getTime())) {
      return { ok: false, error: 'Invalid pagination cursor timestamp.' };
    }

    return { ok: true, value: { createdAt, id } };
  } catch {
    return { ok: false, error: 'Malformed pagination cursor.' };
  }
}

const DEFAULT_NOTIFICATION_LINK = '/dashboard/notifications';

const COMMENT_MENTION_EVENT_TYPES = new Set([
  'TASK_COMMENT_ADDED',
  'TASK_COMMENT_REPLY',
  'WORKSPACE_NOTE_MENTION',
]);

const DEADLINE_REMINDER_EVENT_TYPES = new Set([
  'HR_DOCUMENT_EXPIRY_REMINDER',
  'HR_ONBOARDING_REMINDER',
  'HR_TRAINING_REMINDER',
  'TASK_DEADLINE_REMINDER',
]);

/**
 * Restricts notification links to internal relative paths to prevent open-redirect
 * or script/protocol URL injection.
 */
export function sanitizeNotificationLink(
  rawLink?: string | null,
  fallback = DEFAULT_NOTIFICATION_LINK
): string {
  const candidate = (rawLink ?? '').trim();
  if (
    !candidate ||
    !candidate.startsWith('/') ||
    candidate.startsWith('//') ||
    candidate.includes('\\') ||
    /[\u0000-\u001F\u007F]/.test(candidate)
  ) {
    return fallback;
  }
  return candidate.slice(0, 300);
}

/**
 * Normalizes and sanitizes template variable values for safe plain-text
 * notification rendering without recursive placeholder expansion.
 */
export function sanitizeTemplateVariableValue(
  raw: unknown,
  maxLength = 240
): string {
  if (raw === null || raw === undefined) return '';
  const str = String(raw)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/[\u202A-\u202E\u2066-\u2069]/g, '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\{\{/g, '{ {')
    .replace(/\}\}/g, '} }')
    .trim();

  if (str.length <= maxLength) return str;
  return `${str.slice(0, Math.max(0, maxLength - 3))}...`;
}

/**
 * Safely interpolates `{{key}}` placeholders in a single non-recursive pass.
 * Only alphanumeric/underscore variable identifiers are evaluated; unresolved
 * placeholders evaluate to an empty string.
 */
export function renderNotificationTemplateString(
  template: string,
  variables: Record<string, string | number | boolean | null | undefined> = {},
  maxLength = 1500
): string {
  const rendered = template.replace(
    /\{\{\s*([a-zA-Z0-9_]{1,64})\s*\}\}/g,
    (_full, key: string) => {
      if (!Object.prototype.hasOwnProperty.call(variables, key)) {
        return '';
      }
      return sanitizeTemplateVariableValue(variables[key]);
    }
  );
  const normalized = rendered.replace(/\s{2,}/g, ' ').trim();
  if (normalized.length <= maxLength) return normalized;
  return `${normalized.slice(0, Math.max(0, maxLength - 3))}...`;
}

/**
 * Redacts sensitive keys/tokens recursively before persisting metadata JSON.
 */
export function sanitizeNotificationMetadata(
  metadata?: Record<string, unknown>
): string {
  if (!metadata || Object.keys(metadata).length === 0) {
    return '{}';
  }
  const cleaned = sanitizeSharedAuditMetadata(metadata, { maxDepth: 4 });
  const serialized = JSON.stringify(cleaned);
  if (serialized.length <= 4000) {
    return serialized;
  }
  return JSON.stringify({
    truncated: true,
    originalLength: serialized.length,
  });
}

export function buildNotificationDedupKey(
  userId: string,
  targetId: string | null | undefined,
  targetType: string | null | undefined,
  title: string,
  idempotencyKey?: string | null
): string {
  if (idempotencyKey) {
    return `${userId}::IDEMP::${idempotencyKey}`;
  }
  return `${userId}::${targetId ?? ''}::${targetType ?? ''}::${title}`;
}

export function escapeNotificationHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildNotificationEmailHtml(params: {
  recipientName?: string | null;
  title: string;
  message: string;
  category: NotificationCategory;
  severity: NotificationSeverity;
  link?: string | null;
  appBaseUrl?: string;
}): { subject: string; html: string; text: string } {
  const safePath = sanitizeNotificationLink(params.link);
  const baseUrlRaw = (params.appBaseUrl ?? '').trim().replace(/\/+$/, '');
  const hasAbsoluteBase =
    baseUrlRaw.startsWith('https://') || baseUrlRaw.startsWith('http://');
  const actionUrl = hasAbsoluteBase ? `${baseUrlRaw}${safePath}` : '';

  const safeRecipient = escapeNotificationHtml(
    (params.recipientName ?? '').trim() || 'Team Member'
  );
  const safeTitle = escapeNotificationHtml(params.title.trim());
  const safeMessage = escapeNotificationHtml(params.message.trim());
  const safeCategory = escapeNotificationHtml(params.category);
  const safeSeverity = escapeNotificationHtml(params.severity);

  const badgeColors: Record<NotificationSeverity, string> = {
    INFO: '#1d4ed8',
    SUCCESS: '#15803d',
    WARNING: '#b45309',
    URGENT: '#b91c1c',
  };
  const badgeColor = badgeColors[params.severity] ?? '#1d4ed8';

  const html = [
    '<div style="font-family:Arial,Helvetica,sans-serif;max-width:600px;margin:0 auto;padding:24px;background:#f8fafc;color:#0f172a;">',
    '  <div style="background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;padding:24px;">',
    `    <div style="font-size:11px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:${badgeColor};margin-bottom:8px;">ArthoVista · ${safeCategory} · ${safeSeverity}</div>`,
    `    <h2 style="margin:0 0 12px 0;font-size:18px;color:#0f172a;">${safeTitle}</h2>`,
    `    <p style="margin:0 0 12px 0;font-size:14px;color:#334155;">Hi ${safeRecipient},</p>`,
    `    <p style="margin:0 0 20px 0;font-size:14px;line-height:1.55;color:#1e293b;">${safeMessage}</p>`,
    actionUrl
      ? `    <a href="${escapeNotificationHtml(actionUrl)}" style="display:inline-block;padding:10px 16px;background:#0f172a;color:#ffffff;text-decoration:none;border-radius:8px;font-size:13px;font-weight:600;">Open in ArthoVista</a>`
      : `    <div style="font-size:12px;color:#64748b;">Open workspace path: ${escapeNotificationHtml(safePath)}</div>`,
    '  </div>',
    '  <p style="margin:12px 0 0 0;font-size:11px;color:#64748b;">Sent by ArthoVista Global Notification Centre. Manage delivery preferences inside Settings → Notifications.</p>',
    '</div>',
  ].join('\n');

  const text = [
    `[ArthoVista · ${params.category} · ${params.severity}] ${params.title}`,
    '',
    `Hi ${(params.recipientName ?? '').trim() || 'Team Member'},`,
    '',
    params.message.trim(),
    '',
    actionUrl ? `Open: ${actionUrl}` : `Workspace path: ${safePath}`,
  ].join('\n');

  return {
    subject: `[ArthoVista] ${params.title.trim().slice(0, 180)}`,
    html,
    text,
  };
}

export type EffectiveChannelDecision =
  | { allowed: true }
  | { allowed: false; reason: string };

/**
 * Evaluates whether a notification event/channel should be delivered to a recipient
 * by enforcing:
 *   1. Workspace-level notification policy toggles (`WorkspaceSettings`).
 *   2. Most-specific `UserNotificationPreference` rule: EVENT > CATEGORY > GLOBAL.
 */
export function resolveEffectiveChannelPreference(params: {
  channel: NotificationChannel;
  category: NotificationCategory;
  eventType: string;
  severity?: NotificationSeverity;
  workspacePolicy: WorkspaceNotificationPolicyFlags;
  userPreferences: Array<
    Pick<
      UserNotificationPreferenceDTO,
      | 'preferenceScope'
      | 'category'
      | 'eventType'
      | 'enabled'
      | 'inAppEnabled'
      | 'emailEnabled'
      | 'whatsAppEnabled'
    >
  >;
}): EffectiveChannelDecision {
  const { channel, category, eventType, severity, workspacePolicy, userPreferences } = params;

  // Mandatory critical security and urgent system in-app notifications cannot be silenced
  if (
    channel === 'IN_APP' &&
    (category === 'SECURITY' ||
      (category === 'SYSTEM' && severity === 'URGENT'))
  ) {
    return { allowed: true };
  }

  if (channel === 'EMAIL' && !workspacePolicy.emailNotifications) {
    return { allowed: false, reason: 'WORKSPACE_EMAIL_DISABLED' };
  }
  if (
    COMMENT_MENTION_EVENT_TYPES.has(eventType) &&
    !workspacePolicy.commentMentions
  ) {
    return { allowed: false, reason: 'WORKSPACE_COMMENT_MENTIONS_DISABLED' };
  }
  if (
    DEADLINE_REMINDER_EVENT_TYPES.has(eventType) &&
    !workspacePolicy.deadlineReminders
  ) {
    return { allowed: false, reason: 'WORKSPACE_DEADLINE_REMINDERS_DISABLED' };
  }

  const eventRule = userPreferences.find(
    (p) =>
      p.preferenceScope === 'EVENT' &&
      p.category === category &&
      p.eventType === eventType
  );
  const categoryRule = userPreferences.find(
    (p) => p.preferenceScope === 'CATEGORY' && p.category === category
  );
  const globalRule = userPreferences.find(
    (p) => p.preferenceScope === 'GLOBAL'
  );

  const matchedRule = eventRule ?? categoryRule ?? globalRule;
  if (matchedRule) {
    if (!matchedRule.enabled) {
      return { allowed: false, reason: 'USER_PREFERENCE_DISABLED' };
    }
    if (channel === 'IN_APP' && !matchedRule.inAppEnabled) {
      return { allowed: false, reason: 'USER_IN_APP_DISABLED' };
    }
    if (channel === 'EMAIL' && !matchedRule.emailEnabled) {
      return { allowed: false, reason: 'USER_EMAIL_DISABLED' };
    }
    if (channel === 'WHATSAPP' && !matchedRule.whatsAppEnabled) {
      return { allowed: false, reason: 'USER_WHATSAPP_DISABLED' };
    }
    return { allowed: true };
  }

  // Defaults when no explicit UserNotificationPreference record exists:
  // IN_APP and EMAIL are opt-out (enabled by default unless workspace disabled),
  // WHATSAPP is opt-in (disabled unless explicitly enabled by user preference).
  if (channel === 'WHATSAPP') {
    return { allowed: false, reason: 'USER_WHATSAPP_OPT_IN_REQUIRED' };
  }
  return { allowed: true };
}
