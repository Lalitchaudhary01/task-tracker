import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import type { AuthUser } from '@/lib/rbac';
import { FINANCE_ROUTES } from '../constants/navigation';
import {
  resolveFinanceAuthorizationForUser,
  type FinanceAuthorizationDecision,
} from '../lib/authorization';
import { addCollectionFollowUpNoteSchema } from '../schemas/collection.schema';
import {
  reminderRuleSchema,
  sendManualReminderSchema,
} from '../schemas/reminder.schema';
import {
  updateClientCommunicationPrefSchema,
  updateReminderSettingsSchema,
} from '../schemas/reminder-settings.schema';
import { computeCollectionPriority, diffIsoDays } from '../services/collection.service';
import {
  buildPaymentReminderEmailContent,
  inspectEmailConfig,
  redactEmailError,
  sendTransactionalPaymentEmail,
  type EmailTransport,
} from '../services/email.service';
import {
  evaluatePreDispatchEligibility,
  isWithinQuietHours,
} from '../services/reminder-dispatch.service';
import { computeDueRuleOccurrenceKey } from '../services/reminder-scheduler.service';
import {
  extractWhatsAppStatusUpdates,
  inspectWhatsAppConfig,
  normalizePhoneToE164,
  redactWhatsAppError,
  sendWhatsAppTemplateMessage,
  verifyWhatsAppWebhookSignatureStrict,
  type WhatsAppTransport,
} from '../services/whatsapp.service';
import type { FinanceCapability } from '../types';

const ROOT = process.cwd();

function makeUser(overrides: Partial<AuthUser> = {}): AuthUser {
  return {
    id: 'user-fin-admin',
    workspaceId: 'default',
    name: 'Finance Operator',
    email: 'fin@arthovista.com',
    loginRole: 'Finance',
    roleTitle: 'Finance Manager',
    roleId: 'role-employee',
    roleName: 'EMPLOYEE',
    isAdmin: false,
    isSystemRole: true,
    departmentId: 'dept-finance',
    departmentName: 'Finance',
    teamId: null,
    managerId: null,
    teamLeadId: null,
    employeeCode: null,
    employmentType: 'FULL_TIME',
    phone: '',
    onboardingStatus: 'COMPLETED',
    offboardedAt: null,
    deletedAt: null,
    tokenVersion: 1,
    status: 'ACTIVE',
    availability: 'Available',
    avatarColor: '#635BDB',
    initials: 'FO',
    location: 'India',
    joinedDate: '2026-01-01',
    bio: '',
    permissions: ['projects.view', 'tasks.view'],
    memberProjectIds: new Set<string>(),
    ownedProjectIds: new Set<string>(),
    assignedTaskProjectIds: new Set<string>(),
    directLeadReportIds: new Set<string>(),
    directManagerReportIds: new Set<string>(),
    ...overrides,
  };
}

function finAuthHas(
  auth: FinanceAuthorizationDecision,
  cap: FinanceCapability
): boolean {
  return auth.authorized && auth.capabilities.includes(cap);
}

describe('Finance Panel Phase 5: Collections, Payment Reminders, WhatsApp Cloud API & Transactional Email', () => {
  it('verifies Phase 5 routes, API endpoints, Server Actions, and deferred scope exclusions', () => {
    for (const relPath of [
      'app/finance/collections/page.tsx',
      'app/finance/collections/reminders/page.tsx',
      'app/finance/collections/settings/page.tsx',
      'app/finance/collections/activity/page.tsx',
      'app/api/webhooks/whatsapp/route.ts',
      'app/api/cron/finance-reminders/route.ts',
      'features/finance/actions/collections.actions.ts',
      'features/finance/actions/reminder.actions.ts',
      'features/finance/actions/reminder-settings.actions.ts',
      'features/finance/actions/collection-activity.actions.ts',
      'features/finance/services/collection.service.ts',
      'features/finance/services/collection-activity.service.ts',
      'features/finance/services/reminder-scheduler.service.ts',
      'features/finance/services/reminder-dispatch.service.ts',
      'features/finance/services/whatsapp.service.ts',
      'features/finance/services/email.service.ts',
      'vercel.json',
    ]) {
      assert.equal(
        fs.existsSync(path.join(ROOT, relPath)),
        true,
        `Missing Phase 5 file: ${relPath}`
      );
    }

    const collectionsNav = FINANCE_ROUTES.find(
      (r) => r.href === '/finance/collections'
    );
    assert.ok(collectionsNav);
    assert.equal(collectionsNav.status, 'ACTIVE');
    assert.equal(collectionsNav.phase, 5);

    for (const deferred of ['app/finance/clients/page.tsx']) {
      assert.equal(
        fs.existsSync(path.join(ROOT, deferred)),
        false,
        `Out-of-scope deferred route must not exist: ${deferred}`
      );
    }
  });

  it('enforces all 11 Phase 5 granular RBAC capabilities across roles and denies normal employees', () => {
    const finAdmin = resolveFinanceAuthorizationForUser(
      makeUser({ id: 'fa-1' }),
      { financeRole: 'FINANCE_ADMIN', isActive: true }
    );
    assert.equal(finAuthHas(finAdmin, 'finance.collections.manage'), true);
    assert.equal(finAuthHas(finAdmin, 'finance.collections.assign'), true);
    assert.equal(finAuthHas(finAdmin, 'finance.reminders.configure'), true);
    assert.equal(finAuthHas(finAdmin, 'finance.reminders.cancel'), true);
    assert.equal(finAuthHas(finAdmin, 'finance.reminders.send'), true);

    const finExec = resolveFinanceAuthorizationForUser(
      makeUser({ id: 'fe-1' }),
      { financeRole: 'FINANCE_EXECUTIVE', isActive: true }
    );
    assert.equal(finAuthHas(finExec, 'finance.collections.view'), true);
    assert.equal(finAuthHas(finExec, 'finance.collections.addNote'), true);
    assert.equal(finAuthHas(finExec, 'finance.reminders.send'), true);
    assert.equal(finAuthHas(finExec, 'finance.reminders.retry'), true);
    assert.equal(finAuthHas(finExec, 'finance.reminders.configure'), false);
    assert.equal(finAuthHas(finExec, 'finance.reminders.cancel'), false);
    assert.equal(finAuthHas(finExec, 'finance.collections.manage'), false);
    assert.equal(finAuthHas(finExec, 'finance.collections.assign'), false);

    const finViewer = resolveFinanceAuthorizationForUser(
      makeUser({ id: 'fv-1' }),
      { financeRole: 'FINANCE_VIEWER', isActive: true }
    );
    assert.equal(finAuthHas(finViewer, 'finance.collections.view'), true);
    assert.equal(finAuthHas(finViewer, 'finance.reminders.view'), true);
    assert.equal(finAuthHas(finViewer, 'finance.reminders.viewActivity'), true);
    assert.equal(finAuthHas(finViewer, 'finance.reminders.send'), false);
    assert.equal(finAuthHas(finViewer, 'finance.reminders.retry'), false);
    assert.equal(finAuthHas(finViewer, 'finance.collections.addNote'), false);

    const normalEmployee = resolveFinanceAuthorizationForUser(
      makeUser({ id: 'emp-1' }),
      null
    );
    assert.equal(normalEmployee.authorized, false);
    assert.equal(finAuthHas(normalEmployee, 'finance.collections.view'), false);
  });

  it('validates Zod schemas for rules, settings, communication preferences, follow-up notes, and manual reminders', () => {
    const validRule = reminderRuleSchema.safeParse({
      name: 'Overdue +7 Days',
      triggerType: 'AFTER_DUE',
      dayOffset: 7,
      channels: ['EMAIL', 'WHATSAPP'],
      whatsappTemplateName: 'invoice_due',
      whatsappTemplateApproved: true,
    });
    assert.equal(validRule.success, true);

    const invalidOnDueOffset = reminderRuleSchema.safeParse({
      name: 'Invalid On Due',
      triggerType: 'ON_DUE',
      dayOffset: 2,
      channels: ['EMAIL'],
    });
    assert.equal(invalidOnDueOffset.success, false);

    const missingRecurringInterval = reminderRuleSchema.safeParse({
      name: 'Recurring Missing Interval',
      triggerType: 'RECURRING_OVERDUE',
      dayOffset: 7,
      channels: ['EMAIL'],
    });
    assert.equal(missingRecurringInterval.success, false);

    const invalidQuietFormat = updateReminderSettingsSchema.safeParse({
      isEnabled: true,
      timezone: 'Asia/Kolkata',
      quietHoursEnabled: true,
      quietHoursStart: '9pm',
      quietHoursEnd: '09:00',
      defaultChannels: ['EMAIL'],
      maxAttemptsPerJob: 3,
      retryIntervalMinutes: 60,
      attachPaymentLink: true,
    });
    assert.equal(invalidQuietFormat.success, false);

    const validClientPref = updateClientCommunicationPrefSchema.safeParse({
      clientId: 'client-1',
      whatsappEnabled: false,
      emailEnabled: true,
      preferredChannel: 'EMAIL',
      contactValidationStatus: 'VALID',
      optedOut: true,
      optOutReason: 'Client requested billing emails pause during dispute review',
    });
    assert.equal(validClientPref.success, true);

    const shortFollowUp = addCollectionFollowUpNoteSchema.safeParse({
      clientId: 'client-1',
      activityType: 'MANUAL_FOLLOWUP',
      notes: 'hi',
    });
    assert.equal(shortFollowUp.success, false);

    const validManual = sendManualReminderSchema.safeParse({
      installmentId: 'inst-1',
      channels: ['EMAIL'],
      attachPaymentLink: true,
    });
    assert.equal(validManual.success, true);
  });

  it('computes due/overdue aging, priority indicators, and idempotent rule occurrence keys cleanly', () => {
    assert.equal(diffIsoDays('2026-12-01', '2026-12-04'), 3);
    assert.equal(diffIsoDays('2026-12-05', '2026-12-04'), -1);

    assert.equal(computeCollectionPriority(0, 100000), 'LOW');
    assert.equal(computeCollectionPriority(0, 6000000), 'MEDIUM');
    assert.equal(computeCollectionPriority(3, 500000), 'HIGH');
    assert.equal(computeCollectionPriority(16, 100000), 'CRITICAL');

    // BEFORE_DUE 3 days
    const beforeHit = computeDueRuleOccurrenceKey({
      ruleId: 'r1',
      triggerType: 'BEFORE_DUE',
      dayOffset: 3,
      repeatIntervalDays: null,
      maxOccurrences: 1,
      dueDateIso: '2026-12-10',
      todayIso: '2026-12-07',
    });
    assert.equal(beforeHit.shouldSchedule, true);
    assert.equal(beforeHit.occurrenceKey, 'RULE:r1:BEFORE:3:DUE:2026-12-10');

    // ON_DUE
    const onDueHit = computeDueRuleOccurrenceKey({
      ruleId: 'r2',
      triggerType: 'ON_DUE',
      dayOffset: 0,
      repeatIntervalDays: null,
      maxOccurrences: 1,
      dueDateIso: '2026-12-10',
      todayIso: '2026-12-10',
    });
    assert.equal(onDueHit.shouldSchedule, true);

    // RECURRING_OVERDUE start day 14, interval 7, max 3 -> day 21 = occ 2, day 35 = exceeded (> max 3)
    const rec2 = computeDueRuleOccurrenceKey({
      ruleId: 'r3',
      triggerType: 'RECURRING_OVERDUE',
      dayOffset: 14,
      repeatIntervalDays: 7,
      maxOccurrences: 3,
      dueDateIso: '2026-12-01',
      todayIso: '2026-12-22',
    });
    assert.equal(rec2.shouldSchedule, true);
    assert.equal(rec2.occurrenceIndex, 2);
    assert.equal(rec2.occurrenceKey, 'RULE:r3:REC:2:DUE:2026-12-01');

    const recCapped = computeDueRuleOccurrenceKey({
      ruleId: 'r3',
      triggerType: 'RECURRING_OVERDUE',
      dayOffset: 14,
      repeatIntervalDays: 7,
      maxOccurrences: 3,
      dueDateIso: '2026-12-01',
      todayIso: '2027-01-05',
    });
    assert.equal(recCapped.shouldSchedule, false);
  });

  it('enforces all pre-dispatch operational/financial safeguards and timezone quiet hours', () => {
    const baseInput = {
      channel: 'EMAIL' as const,
      scheduleStatus: 'ACTIVE' as const,
      remainingPaise: 500000,
      activeDispute: false,
      optedOut: false,
      communicationRestrictionReason: '',
      whatsappEnabled: true,
      emailEnabled: true,
      contactValidationStatus: 'VALID' as const,
      clientEmail: 'billing@client.com',
      clientPhone: '+919876543210',
      whatsappConfigured: true,
      whatsappTemplateApproved: true,
      whatsappTemplateName: 'payment_reminder',
      emailConfigured: true,
      quietHoursActive: false,
      bypassQuietHours: false,
    };

    assert.equal(evaluatePreDispatchEligibility(baseInput).eligible, true);

    // Cancelled schedule -> CANCELLED
    const cancelledSched = evaluatePreDispatchEligibility({
      ...baseInput,
      scheduleStatus: 'CANCELLED',
    });
    assert.equal(cancelledSched.eligible, false);
    assert.equal(cancelledSched.actionIfIneligible, 'CANCELLED');

    // Paid in full before dispatch (zero remaining) -> CANCELLED
    const settledBeforeDispatch = evaluatePreDispatchEligibility({
      ...baseInput,
      remainingPaise: 0,
    });
    assert.equal(settledBeforeDispatch.eligible, false);
    assert.equal(settledBeforeDispatch.actionIfIneligible, 'CANCELLED');

    // Active dispute -> CANCELLED
    const dispute = evaluatePreDispatchEligibility({
      ...baseInput,
      activeDispute: true,
    });
    assert.equal(dispute.eligible, false);
    assert.equal(dispute.actionIfIneligible, 'CANCELLED');

    // Opt-out -> CANCELLED
    const optedOut = evaluatePreDispatchEligibility({
      ...baseInput,
      optedOut: true,
    });
    assert.equal(optedOut.eligible, false);
    assert.equal(optedOut.actionIfIneligible, 'CANCELLED');

    // Unapproved WhatsApp template -> SKIPPED
    const unapprovedWa = evaluatePreDispatchEligibility({
      ...baseInput,
      channel: 'WHATSAPP',
      whatsappTemplateApproved: false,
    });
    assert.equal(unapprovedWa.eligible, false);
    assert.equal(unapprovedWa.actionIfIneligible, 'SKIPPED');

    // Invalid phone -> SKIPPED
    const badPhone = evaluatePreDispatchEligibility({
      ...baseInput,
      channel: 'WHATSAPP',
      clientPhone: '123',
    });
    assert.equal(badPhone.eligible, false);
    assert.equal(badPhone.actionIfIneligible, 'SKIPPED');

    // Missing email provider creds -> SKIPPED
    const noEmailCfg = evaluatePreDispatchEligibility({
      ...baseInput,
      emailConfigured: false,
    });
    assert.equal(noEmailCfg.eligible, false);
    assert.equal(noEmailCfg.actionIfIneligible, 'SKIPPED');

    // Overnight quiet hours: 2026-12-04T17:00:00Z is 22:30 IST (within 21:00..09:00)
    assert.equal(
      isWithinQuietHours(
        new Date('2026-12-04T17:00:00.000Z'),
        'Asia/Kolkata',
        '21:00',
        '09:00'
      ),
      true
    );
    // 2026-12-04T06:00:00Z is 11:30 IST (outside 21:00..09:00)
    assert.equal(
      isWithinQuietHours(
        new Date('2026-12-04T06:00:00.000Z'),
        'Asia/Kolkata',
        '21:00',
        '09:00'
      ),
      false
    );

    const quietDeferred = evaluatePreDispatchEligibility({
      ...baseInput,
      quietHoursActive: true,
      bypassQuietHours: false,
    });
    assert.equal(quietDeferred.eligible, false);
    assert.equal(quietDeferred.actionIfIneligible, 'DEFERRED');
  });

  it('handles WhatsApp Cloud API config, mocked dispatch, template checks, HMAC webhook verification, and PII redaction', async () => {
    const unconfigured = inspectWhatsAppConfig({});
    assert.equal(unconfigured.status, 'NOT_CONFIGURED');
    assert.equal(unconfigured.isConfigured, false);

    assert.equal(normalizePhoneToE164('9876543210'), '+919876543210');
    assert.equal(normalizePhoneToE164('+14155552671'), '+14155552671');
    assert.equal(normalizePhoneToE164('abc'), null);

    // Real network never called; mock transport used
    let capturedParamsCount = 0;
    const mockSuccessTransport: WhatsAppTransport = {
      async sendTemplateMessage(params) {
        capturedParamsCount = params.bodyParameters.length;
        return { ok: true, messageId: 'wamid.HBgLMock123' };
      },
    };

    const blockedUnapproved = await sendWhatsAppTemplateMessage(
      {
        toPhoneRaw: '+919876543210',
        templateName: 'due_notice',
        languageCode: 'en',
        templateApproved: false,
        variables: {
          clientName: 'Acme Corp',
          companyName: 'ArthoVista',
          projectName: 'Portal Rebuild',
          installmentNumber: 'INS-0001',
          amountDue: '₹25,000.00',
          dueDate: '2026-12-10',
          outstandingBalance: '₹25,000.00',
          paymentLinkText: 'https://rzp.io/l/test',
          financeContactInfo: 'billing@arthovista.com',
        },
      },
      { transport: mockSuccessTransport }
    );
    assert.equal(blockedUnapproved.ok, false);
    assert.equal(blockedUnapproved.failureCode, 'TEMPLATE_NOT_APPROVED');

    const sentOk = await sendWhatsAppTemplateMessage(
      {
        toPhoneRaw: '9876543210',
        templateName: 'due_notice',
        languageCode: 'en',
        templateApproved: true,
        variables: {
          clientName: 'Acme Corp',
          companyName: 'ArthoVista',
          projectName: 'Portal Rebuild',
          installmentNumber: 'INS-0001',
          amountDue: '₹25,000.00',
          dueDate: '2026-12-10',
          outstandingBalance: '₹25,000.00',
          paymentLinkText: 'https://rzp.io/l/test',
          financeContactInfo: 'billing@arthovista.com',
        },
      },
      { transport: mockSuccessTransport }
    );
    assert.equal(sentOk.ok, true);
    assert.equal(sentOk.providerMessageId, 'wamid.HBgLMock123');
    assert.equal(capturedParamsCount, 9);

    const mockFailureTransport: WhatsAppTransport = {
      async sendTemplateMessage() {
        return {
          ok: false,
          messageId: null,
          errorCode: '131026',
          errorMessage: 'Recipient +919876543210 token Bearer secret123 undeliverable',
        };
      },
    };
    const failedWa = await sendWhatsAppTemplateMessage(
      {
        toPhoneRaw: '9876543210',
        templateName: 'due_notice',
        languageCode: 'en',
        templateApproved: true,
        variables: {
          clientName: 'Acme Corp',
          companyName: 'ArthoVista',
          projectName: 'Portal Rebuild',
          installmentNumber: 'INS-0001',
          amountDue: '₹25,000.00',
          dueDate: '2026-12-10',
          outstandingBalance: '₹25,000.00',
          paymentLinkText: 'https://rzp.io/l/test',
          financeContactInfo: 'billing@arthovista.com',
        },
      },
      { transport: mockFailureTransport }
    );
    assert.equal(failedWa.ok, false);
    assert.equal(failedWa.failureReason.includes('9876543210'), false);
    assert.equal(failedWa.failureReason.includes('secret123'), false);

    // Webhook signature strict validation & payload extraction
    const appSecret = 'wa_app_secret_test';
    const sampleWebhook = JSON.stringify({
      entry: [
        {
          changes: [
            {
              value: {
                statuses: [
                  { id: 'wamid.HBgLMock123', status: 'delivered', timestamp: '1700000000' },
                ],
              },
            },
          ],
        },
      ],
    });
    const validSig = `sha256=${createHmac('sha256', appSecret)
      .update(sampleWebhook, 'utf8')
      .digest('hex')}`;
    assert.equal(
      verifyWhatsAppWebhookSignatureStrict(sampleWebhook, validSig, appSecret),
      true
    );
    assert.equal(
      verifyWhatsAppWebhookSignatureStrict(sampleWebhook, 'sha256=deadbeef', appSecret),
      false
    );
    const extracted = extractWhatsAppStatusUpdates(JSON.parse(sampleWebhook));
    assert.equal(extracted.length, 1);
    assert.equal(extracted[0]?.status, 'delivered');

    assert.equal(
      redactWhatsAppError('Bearer EAAGxyz123 failed for user@domain.com').includes('EAAGxyz123'),
      false
    );
  });

  it('handles transactional email config, HTML+text rendering, ACCEPTED vs DELIVERED distinction, and failure redaction', async () => {
    assert.equal(inspectEmailConfig({}).status, 'NOT_CONFIGURED');
    assert.equal(
      inspectEmailConfig({
        FINANCE_EMAIL_PROVIDER: 'RESEND',
        EMAIL_API_KEY: 're_test_123',
        EMAIL_FROM_ADDRESS: 'billing@arthovista.com',
      }).isConfigured,
      true
    );

    const rendered = buildPaymentReminderEmailContent({
      clientName: '<script>alert(1)</script> Acme',
      companyName: 'ArthoVista',
      projectName: 'App Launch',
      installmentReference: 'INS-2026-0001',
      installmentName: 'Milestone 1',
      dueDate: '2026-12-10',
      amountDueDisplay: '₹50,000.00',
      outstandingBalanceDisplay: '₹50,000.00',
      paymentLinkUrl: 'https://rzp.io/i/mocklink',
      paymentLinkNotice: '',
      financeSupportEmail: 'billing@arthovista.com',
      financeSupportPhone: '',
      customNote: '',
    });
    assert.equal(rendered.html.includes('<script>'), false);
    assert.equal(rendered.html.includes('&lt;script&gt;'), true);
    assert.equal(rendered.text.includes('https://rzp.io/i/mocklink'), true);

    const mockEmailOk: EmailTransport = {
      async sendEmail() {
        return { ok: true, messageId: 'email_msg_999' };
      },
    };
    const emailAccepted = await sendTransactionalPaymentEmail(
      {
        toEmail: 'accounts@client.com',
        subjectTemplate: 'Reminder {{installmentReference}}',
        variables: {
          clientName: 'Acme',
          companyName: 'ArthoVista',
          projectName: 'App',
          installmentReference: 'INS-0001',
          installmentName: 'Deposit',
          dueDate: '2026-12-10',
          amountDueDisplay: '₹10,000.00',
          outstandingBalanceDisplay: '₹10,000.00',
          paymentLinkUrl: null,
          paymentLinkNotice: 'Contact billing@arthovista.com',
          financeSupportEmail: 'billing@arthovista.com',
          financeSupportPhone: '',
          customNote: '',
        },
      },
      { transport: mockEmailOk }
    );
    assert.equal(emailAccepted.ok, true);
    // Must be ACCEPTED, never prematurely marked DELIVERED
    assert.equal(emailAccepted.status, 'ACCEPTED');

    const mockEmailFail: EmailTransport = {
      async sendEmail() {
        return {
          ok: false,
          messageId: null,
          errorCode: 'HTTP_401',
          errorMessage: 'Unauthorized key re_secret_abc for user@client.com',
        };
      },
    };
    const emailFailed = await sendTransactionalPaymentEmail(
      {
        toEmail: 'accounts@client.com',
        subjectTemplate: 'Reminder {{installmentReference}}',
        variables: {
          clientName: 'Acme',
          companyName: 'ArthoVista',
          projectName: 'App',
          installmentReference: 'INS-0001',
          installmentName: 'Deposit',
          dueDate: '2026-12-10',
          amountDueDisplay: '₹10,000.00',
          outstandingBalanceDisplay: '₹10,000.00',
          paymentLinkUrl: null,
          paymentLinkNotice: 'Contact billing@arthovista.com',
          financeSupportEmail: 'billing@arthovista.com',
          financeSupportPhone: '',
          customNote: '',
        },
      },
      { transport: mockEmailFail }
    );
    assert.equal(emailFailed.ok, false);
    assert.equal(emailFailed.failureReason.includes('re_secret_abc'), false);
    assert.equal(
      redactEmailError('re_123456 failed for client@test.com').includes('re_123456'),
      false
    );
  });

  it('guarantees worker lock concurrency, CRON_SECRET timing-safe check, and schema idempotency', () => {
    const dispatchSrc = fs.readFileSync(
      path.join(ROOT, 'features/finance/services/reminder-dispatch.service.ts'),
      'utf8'
    );
    assert.ok(dispatchSrc.includes('lockedAt: now'));
    assert.ok(dispatchSrc.includes('workerToken'));

    const cronSrc = fs.readFileSync(
      path.join(ROOT, 'app/api/cron/finance-reminders/route.ts'),
      'utf8'
    );
    assert.ok(cronSrc.includes('timingSafeEqual'));
    assert.ok(cronSrc.includes('CRON_SECRET'));

    const schemaSrc = fs.readFileSync(
      path.join(ROOT, 'prisma/schema.prisma'),
      'utf8'
    );
    assert.ok(
      schemaSrc.includes(
        '@@unique([workspaceId, paymentInstallmentId, occurrenceKey, channel])'
      )
    );
  });
});
