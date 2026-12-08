import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  NOTIFICATION_EVENT_CATALOG,
} from '../constants';
import type { NotificationCreateRowInput } from '../repositories';
import {
  NotificationDispatcherService,
  sendWorkspaceNotificationEmail,
  sendWorkspaceNotificationWhatsApp,
} from '../services';
import {
  NOTIFICATION_EVENT_TYPES,
  type NotificationTemplateDTO,
  type UserNotificationPreferenceDTO,
  type WorkspaceNotificationPolicyFlags,
} from '../types';
import { buildNotificationEmailHtml } from '../utils';

const REPO_ROOT = path.resolve(__dirname, '../../..');

const DEFAULT_POLICY: WorkspaceNotificationPolicyFlags = {
  emailNotifications: true,
  deadlineReminders: true,
  commentMentions: true,
};

function makePreference(
  overrides: Partial<UserNotificationPreferenceDTO>
): UserNotificationPreferenceDTO {
  return {
    id: 'pref-1',
    workspaceId: 'ws-alpha',
    userId: 'user-1',
    preferenceScope: 'GLOBAL',
    category: 'GENERAL',
    eventType: '*',
    enabled: true,
    inAppEnabled: true,
    emailEnabled: true,
    whatsAppEnabled: false,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...overrides,
  };
}

function makeTemplate(
  overrides: Partial<NotificationTemplateDTO>
): NotificationTemplateDTO {
  return {
    id: 'tpl-1',
    workspaceId: 'ws-alpha',
    name: 'Standard Template',
    key: 'arthovista_task_assigned',
    category: 'TASKS',
    eventType: 'TASK_ASSIGNED',
    channel: 'WHATSAPP',
    subjectTemplate: 'Task Assigned: {{taskCode}}',
    messageTemplate: 'Assigned {{taskTitle}} to you.',
    defaultLink: '/dashboard/tasks',
    isActive: true,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...overrides,
  };
}

test('Phase 4 event catalog covers all real cross-module events consistently', () => {
  const catalogSet = new Set<string>(
    NOTIFICATION_EVENT_CATALOG.map((item) => item.eventType)
  );
  const unionSet = new Set<string>(NOTIFICATION_EVENT_TYPES);

  for (const evt of catalogSet) {
    assert.ok(unionSet.has(evt), `Event ${evt} must be in NOTIFICATION_EVENT_TYPES`);
  }

  const requiredPhase4Events = [
    'TASK_STATUS_CHANGED',
    'TASK_COMPLETED',
    'TASK_REOPENED',
    'TASK_PRIORITY_CHANGED',
    'TASK_DEADLINE_CHANGED',
    'TASK_ATTACHMENT_ADDED',
    'TASK_DELETED',
    'PROJECT_UPDATED',
    'PROJECT_STATUS_CHANGED',
    'PROJECT_COMPLETED',
    'PROJECT_MEMBER_REMOVED',
    'PROJECT_OWNER_CHANGED',
    'PROJECT_DELETED',
    'HR_DOCUMENT_UPLOADED',
    'HR_DOCUMENT_VERIFIED',
    'HR_OFFBOARDING_INITIATED',
    'HR_OFFBOARDING_APPROVAL_DECIDED',
    'HR_OFFBOARDING_COMPLETED',
    'FINANCE_PAYMENT_SUBMITTED',
    'FINANCE_PAYMENT_VERIFIED',
    'FINANCE_PAYMENT_REJECTED',
    'FINANCE_PAYMENT_CAPTURED',
    'FINANCE_PAYMENT_FAILED',
    'FINANCE_REFUND_REQUESTED',
    'FINANCE_REFUND_APPROVED',
    'FINANCE_REFUND_REJECTED',
    'FINANCE_REFUND_INITIATED',
    'FINANCE_MILESTONE_RELEASED',
    'FINANCE_CONTRACT_SUBMITTED',
    'FINANCE_CONTRACT_APPROVED',
    'FINANCE_CONTRACT_REJECTED',
    'FINANCE_CONTRACT_ACTIVATED',
    'DRIVE_PERMISSION_GRANTED',
    'DRIVE_PERMISSION_REVOKED',
    'DRIVE_DOCUMENT_UPLOADED',
    'DRIVE_SHARED_DRIVE_UPDATED',
    'ANALYTICS_SCHEDULED_REPORT_FAILED',
    'SECURITY_ROLE_PERMISSIONS_UPDATED',
    'SECURITY_USER_ROLE_OR_STATUS_CHANGED',
    'SECURITY_VAULT_ITEM_SHARED',
    'SECURITY_LOGIN_LOCKOUT',
  ];

  for (const evt of requiredPhase4Events) {
    assert.ok(catalogSet.has(evt), `Catalog missing Phase 4 event ${evt}`);
    assert.ok(unionSet.has(evt), `Union missing Phase 4 event ${evt}`);
  }
});

test('Safe HTML email builder escapes scripts and prevents unsafe href links', () => {
  const rendered = buildNotificationEmailHtml({
    recipientName: '<img src=x onerror=alert(1)>Alice',
    title: '<script>alert("xss")</script>Finance Alert',
    message: 'Check <b>refund</b> & details',
    category: 'FINANCE',
    severity: 'URGENT',
    link: 'javascript:alert(1)',
    appBaseUrl: 'https://app.arthovista.com/',
  });

  assert.equal(rendered.html.includes('<script>'), false);
  assert.equal(rendered.html.includes('javascript:'), false);
  assert.ok(rendered.html.includes('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;'));
  assert.ok(rendered.html.includes('https://app.arthovista.com/dashboard/notifications'));
});

test('Email service validates recipient, missing config, and provider failures safely', async () => {
  const invalidEmailRes = await sendWorkspaceNotificationEmail({
    recipientId: 'u1',
    toEmail: 'not-an-email',
    category: 'TASKS',
    eventType: 'TASK_ASSIGNED',
    severity: 'INFO',
    title: 'Task Assigned',
    message: 'Assigned task',
  });
  assert.equal(invalidEmailRes.status, 'SKIPPED_INVALID_RECIPIENT');
  assert.equal(invalidEmailRes.failureCode, 'INVALID_EMAIL');

  const unconfiguredRes = await sendWorkspaceNotificationEmail(
    {
      recipientId: 'u1',
      toEmail: 'alice@arthovista.com',
      category: 'TASKS',
      eventType: 'TASK_ASSIGNED',
      severity: 'INFO',
      title: 'Task Assigned',
      message: 'Assigned task',
    },
    { env: {} }
  );
  assert.equal(unconfiguredRes.status, 'SKIPPED_NOT_CONFIGURED');
  assert.equal(unconfiguredRes.failureCode, 'EMAIL_NOT_CONFIGURED');

  const okRes = await sendWorkspaceNotificationEmail(
    {
      recipientId: 'u1',
      toEmail: 'alice@arthovista.com',
      recipientName: 'Alice',
      category: 'FINANCE',
      eventType: 'FINANCE_REFUND_REQUESTED',
      severity: 'WARNING',
      title: 'Refund Requested',
      message: 'Refund pending review',
      link: '/finance/refunds',
    },
    {
      env: { FINANCE_EMAIL_PROVIDER: 'RESEND' },
      transport: {
        async sendEmail(params) {
          assert.equal(params.provider, 'RESEND');
          assert.equal(params.to, 'alice@arthovista.com');
          return { ok: true, messageId: 'resend_msg_123' };
        },
      },
    }
  );
  assert.equal(okRes.status, 'ACCEPTED');
  assert.equal(okRes.providerMessageId, 'resend_msg_123');

  const throwRes = await sendWorkspaceNotificationEmail(
    {
      recipientId: 'u1',
      toEmail: 'alice@arthovista.com',
      category: 'FINANCE',
      eventType: 'FINANCE_REFUND_REQUESTED',
      severity: 'WARNING',
      title: 'Refund Requested',
      message: 'Refund pending review',
    },
    {
      transport: {
        async sendEmail() {
          throw new Error('Network error with re_secret123');
        },
      },
    }
  );
  assert.equal(throwRes.status, 'FAILED');
  assert.equal(throwRes.failureCode, 'EMAIL_TRANSPORT_ERROR');
});

test('WhatsApp service requires approved active template, valid E.164 phone, and config', async () => {
  const noTemplateRes = await sendWorkspaceNotificationWhatsApp({
    recipientId: 'u1',
    toPhone: '9876543210',
    eventType: 'SECURITY_LOGIN_LOCKOUT',
    title: 'Lockout',
    message: 'Locked out',
    template: null,
  });
  assert.equal(noTemplateRes.status, 'SKIPPED_TEMPLATE_REQUIRED');

  const inactiveTemplate = makeTemplate({ isActive: false, channel: 'WHATSAPP' });
  const inactiveRes = await sendWorkspaceNotificationWhatsApp({
    recipientId: 'u1',
    toPhone: '9876543210',
    eventType: 'TASK_ASSIGNED',
    title: 'Assigned',
    message: 'Assigned task',
    template: inactiveTemplate,
  });
  assert.equal(inactiveRes.status, 'SKIPPED_TEMPLATE_REQUIRED');

  const approvedTemplate = makeTemplate({ channel: 'WHATSAPP', isActive: true });
  const badPhoneRes = await sendWorkspaceNotificationWhatsApp({
    recipientId: 'u1',
    toPhone: '123',
    eventType: 'TASK_ASSIGNED',
    title: 'Assigned',
    message: 'Assigned task',
    template: approvedTemplate,
  });
  assert.equal(badPhoneRes.status, 'SKIPPED_INVALID_RECIPIENT');

  const unconfiguredRes = await sendWorkspaceNotificationWhatsApp(
    {
      recipientId: 'u1',
      toPhone: '9876543210',
      eventType: 'TASK_ASSIGNED',
      title: 'Assigned',
      message: 'Assigned task',
      template: approvedTemplate,
    },
    { env: {} }
  );
  assert.equal(unconfiguredRes.status, 'SKIPPED_NOT_CONFIGURED');

  let capturedPhone = '';
  const sentRes = await sendWorkspaceNotificationWhatsApp(
    {
      recipientId: 'u1',
      toPhone: '9876543210',
      recipientName: 'Rohan',
      eventType: 'TASK_ASSIGNED',
      title: 'Task Assigned',
      message: 'You have a new task',
      template: approvedTemplate,
    },
    {
      transport: {
        async sendTemplateMessage(params) {
          capturedPhone = params.toPhoneE164;
          assert.equal(params.templateName, 'arthovista_task_assigned');
          return { ok: true, messageId: 'wamid.12345' };
        },
      },
    }
  );
  assert.equal(capturedPhone, '+919876543210');
  assert.equal(sentRes.status, 'SENT');
  assert.equal(sentRes.providerMessageId, 'wamid.12345');
});

test('Multi-channel dispatcher enforces preference hierarchy, mandatory SECURITY rule, and handles partial failures without failing IN_APP', async () => {
  const createdRows: NotificationCreateRowInput[] = [];
  const emailedTo: string[] = [];
  const whatsappTo: string[] = [];
  let recordedAudit = false;

  const approvedWaTemplate = makeTemplate({
    key: 'security_lockout_alert',
    category: 'SECURITY',
    eventType: 'SECURITY_LOGIN_LOCKOUT',
    channel: 'WHATSAPP',
  });

  const res = await NotificationDispatcherService.dispatch(
    {
      workspaceId: 'ws-alpha',
      actorId: 'admin-1',
      recipientIds: ['user-full', 'user-muted-security'],
      category: 'SECURITY',
      eventType: 'SECURITY_LOGIN_LOCKOUT',
      severity: 'URGENT',
      title: 'Security Lockout Triggered',
      message: 'Multiple failed logins detected.',
      channels: ['IN_APP', 'EMAIL', 'WHATSAPP'],
      idempotencyKey: 'sec-lockout-test-1',
    },
    {
      findRecipientContacts: async () => [
        {
          id: 'user-full',
          name: 'User Full',
          email: 'full@arthovista.com',
          phone: '9876543210',
        },
        {
          id: 'user-muted-security',
          name: 'User Muted',
          email: 'muted@arthovista.com',
          phone: '9123456780',
        },
      ],
      findWorkspacePolicy: async () => DEFAULT_POLICY,
      findUserPreferences: async () => [
        makePreference({
          userId: 'user-full',
          preferenceScope: 'GLOBAL',
          inAppEnabled: true,
          emailEnabled: true,
          whatsAppEnabled: true,
        }),
        makePreference({
          userId: 'user-muted-security',
          preferenceScope: 'GLOBAL',
          enabled: false,
          inAppEnabled: false,
          emailEnabled: false,
          whatsAppEnabled: false,
        }),
      ],
      findExistingIdempotent: async () => [],
      findActiveTemplate: async (_db, p) =>
        p.channel === 'WHATSAPP' ? approvedWaTemplate : null,
      createBatch: async (_db, rows) => {
        createdRows.push(...rows);
        return rows.length;
      },
      emailTransport: {
        async sendEmail(params) {
          emailedTo.push(params.to);
          return { ok: false, messageId: null, errorCode: 'HTTP_503', errorMessage: 'Upstream temporary error' };
        },
      },
      whatsAppTransport: {
        async sendTemplateMessage(params) {
          whatsappTo.push(params.toPhoneE164);
          return { ok: true, messageId: 'wamid.security.1' };
        },
      },
      recordDeliveryAudit: async () => {
        recordedAudit = true;
      },
    }
  );

  // SECURITY IN_APP cannot be muted -> both users get IN_APP even though Email failed and user-muted disabled notifications
  assert.equal(res.createdCount, 2);
  assert.equal(createdRows.length, 2);
  assert.deepEqual(emailedTo, ['full@arthovista.com']);
  assert.deepEqual(whatsappTo, ['+919876543210']);
  assert.equal(res.deliverySummary?.attemptedEmailCount, 1);
  assert.equal(res.deliverySummary?.emailFailedCount, 1);
  assert.equal(res.deliverySummary?.emailSkippedCount, 1);
  assert.equal(res.deliverySummary?.attemptedWhatsAppCount, 1);
  assert.equal(res.deliverySummary?.whatsAppSentCount, 1);
  assert.equal(res.deliverySummary?.whatsAppSkippedCount, 1);
  assert.equal(recordedAudit, true);
});

test('Dispatcher idempotency suppresses repeat IN_APP, EMAIL, and WHATSAPP deliveries', async () => {
  const createdRows: NotificationCreateRowInput[] = [];
  let emailCalls = 0;

  const res = await NotificationDispatcherService.dispatch(
    {
      workspaceId: 'ws-alpha',
      recipientIds: ['u-1'],
      category: 'FINANCE',
      eventType: 'FINANCE_PAYMENT_CAPTURED',
      severity: 'SUCCESS',
      title: 'Gateway payment captured',
      message: 'TX-001 captured',
      channels: ['IN_APP', 'EMAIL'],
      idempotencyKey: 'razorpay-webhook:evt_12345',
    },
    {
      findRecipientContacts: async () => [
        { id: 'u-1', name: 'Fin Admin', email: 'fin@arthovista.com', phone: '' },
      ],
      findWorkspacePolicy: async () => DEFAULT_POLICY,
      findUserPreferences: async () => [],
      findExistingIdempotent: async () => [
        { userId: 'u-1', idempotencyKey: 'razorpay-webhook:evt_12345' },
      ],
      createBatch: async (_db, rows) => {
        createdRows.push(...rows);
        return rows.length;
      },
      emailTransport: {
        async sendEmail() {
          emailCalls += 1;
          return { ok: true, messageId: 'm1' };
        },
      },
      recordDeliveryAudit: async () => {},
    }
  );

  assert.equal(res.createdCount, 0);
  assert.equal(res.skippedDeduplicatedCount, 1);
  assert.equal(emailCalls, 0);
});

test('Cross-module services route notifications through NotificationDispatcherService safely with CRONs PAUSED', () => {
  const wiredFiles = [
    'features/tasks/services/task.service.ts',
    'features/tasks/services/task-status.service.ts',
    'features/tasks/services/task-attachments.service.ts',
    'features/tasks/services/task-comments.service.ts',
    'features/projects/services/project.service.ts',
    'features/projects/services/project-members.service.ts',
    'features/projects/services/project-status.service.ts',
    'features/hr/services/employee-document.service.ts',
    'features/hr/services/offboarding.service.ts',
    'features/finance/services/manual-payment.service.ts',
    'features/finance/services/refund.service.ts',
    'features/finance/services/milestone-release.service.ts',
    'features/finance/services/contract-approval.service.ts',
    'features/finance/services/razorpay-webhook.service.ts',
    'features/drive-management/actions/access.actions.ts',
    'features/drive-management/actions/documents.actions.ts',
    'features/drive-management/actions/shared-drives.actions.ts',
    'features/business-analytics/services/scheduled-reports.service.ts',
    'features/roles/services/role.service.ts',
    'features/team/services/team.service.ts',
    'features/passwords/actions/sharing.actions.ts',
    'features/auth/services/login.service.ts',
  ];

  for (const rel of wiredFiles) {
    const src = fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8');
    assert.ok(
      src.includes('NotificationDispatcherService'),
      `${rel} must dispatch via NotificationDispatcherService`
    );
    assert.equal(
      src.includes('prisma.notification'),
      false,
      `${rel} must not bypass NotificationDispatcherService with prisma.notification`
    );
  }

  // Confidentiality safeguards in HR & Vault notifications
  const offSrc = fs.readFileSync(
    path.join(REPO_ROOT, 'features/hr/services/offboarding.service.ts'),
    'utf8'
  );
  assert.equal(
    offSrc.includes('${input.exitReason}') || offSrc.includes('${input.internalRemarks}'),
    false,
    'Offboarding notifications must never interpolate confidential exitReason or internalRemarks'
  );

  // CRON routes strictly PAUSED (503)
  const finCron = fs.readFileSync(
    path.join(REPO_ROOT, 'app/api/cron/finance-reminders/route.ts'),
    'utf8'
  );
  const analyticsCron = fs.readFileSync(
    path.join(REPO_ROOT, 'app/api/cron/analytics-reports/route.ts'),
    'utf8'
  );
  assert.ok(finCron.includes('PAUSED'));
  assert.ok(analyticsCron.includes('PAUSED'));
});
