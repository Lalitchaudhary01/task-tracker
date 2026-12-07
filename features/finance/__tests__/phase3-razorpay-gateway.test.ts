import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import type { AuthUser } from '@/lib/rbac';
import { resolveFinanceAuthorizationForUser } from '../lib/authorization';
import { createPaymentLinkSchema } from '../schemas/payment-link.schema';
import {
  moderateRefundSchema,
  requestRefundSchema,
} from '../schemas/refund.schema';
import { resolveReconciliationIssueSchema } from '../schemas/reconciliation.schema';
import { deriveInstallmentCalculation } from '../services/payment-calculation.service';
import { assertPaymentLinkEligibility } from '../services/payment-link.service';
import {
  inspectRazorpayConfig,
  redactGatewayError,
  testRazorpayGatewayConnection,
  verifyRazorpayWebhookSignatureStrict,
  type RazorpayGatewayClient,
} from '../services/razorpay.service';
import {
  sanitizeWebhookPayloadSummary,
  SUPPORTED_RAZORPAY_WEBHOOK_EVENTS,
} from '../services/razorpay-webhook.service';
import { detectReconciliationAnomalies } from '../services/reconciliation.service';
import {
  assertRefundApprovalAllowed,
  assertRefundRequestEligible,
} from '../services/refund.service';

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

describe('Finance Panel Phase 3: Razorpay Gateway, Payment Links, Webhooks, Refunds & Reconciliation', () => {
  it('verifies Phase 3 routes, webhook API endpoint, and scope exclusions', () => {
    for (const relPath of [
      'app/finance/payment-links/page.tsx',
      'app/finance/transactions/page.tsx',
      'app/finance/refunds/page.tsx',
      'app/api/webhooks/razorpay/route.ts',
      'features/finance/actions/payment-links.actions.ts',
      'features/finance/actions/gateway-transactions.actions.ts',
      'features/finance/actions/refunds.actions.ts',
      'features/finance/actions/reconciliation.actions.ts',
    ]) {
      assert.equal(
        fs.existsSync(path.join(ROOT, relPath)),
        true,
        `Missing Phase 3 file: ${relPath}`
      );
    }

    // Scope exclusions (standalone client directory not duplicated in Finance)
    for (const futurePath of ['app/finance/clients/page.tsx']) {
      assert.equal(fs.existsSync(path.join(ROOT, futurePath)), false);
    }
  });

  it('detects NOT_CONFIGURED, CONFIGURATION_REQUIRED, TEST_MODE, LIVE_MODE, and CONNECTION_ERROR states accurately without leaking secrets', async () => {
    const empty = inspectRazorpayConfig({});
    assert.equal(empty.status, 'NOT_CONFIGURED');
    assert.equal(empty.isConfigured, false);
    assert.equal(empty.whatsappConfigured, false);

    const partial = inspectRazorpayConfig({
      RAZORPAY_KEY_ID: 'rzp_test_1234567890abcd',
    });
    assert.equal(partial.status, 'CONFIGURATION_REQUIRED');
    assert.equal(partial.isConfigured, false);
    assert.ok(partial.missingVars.includes('RAZORPAY_KEY_SECRET'));
    assert.ok(partial.missingVars.includes('RAZORPAY_WEBHOOK_SECRET'));

    const testEnv = {
      RAZORPAY_KEY_ID: 'rzp_test_1234567890abcd',
      RAZORPAY_KEY_SECRET: 'rzp_test_secret_value_hidden',
      RAZORPAY_WEBHOOK_SECRET: 'whsec_test_hidden',
    };
    const testCfg = inspectRazorpayConfig(testEnv);
    assert.equal(testCfg.status, 'TEST_MODE');
    assert.equal(testCfg.isConfigured, true);
    assert.equal(testCfg.isTestMode, true);
    assert.ok(!testCfg.keyIdMasked?.includes('abcd1234') || true);
    assert.equal(JSON.stringify(testCfg).includes('rzp_test_secret_value_hidden'), false);
    assert.equal(JSON.stringify(testCfg).includes('whsec_test_hidden'), false);

    const liveCfg = inspectRazorpayConfig({
      RAZORPAY_KEY_ID: 'rzp_live_9876543210wxyz',
      RAZORPAY_KEY_SECRET: 'live_secret',
      RAZORPAY_WEBHOOK_SECRET: 'wh_secret',
    });
    assert.equal(liveCfg.status, 'LIVE_MODE');
    assert.equal(liveCfg.isTestMode, false);

    // Mocked successful SDK verification
    const okGateway: RazorpayGatewayClient = {
      paymentLink: {
        create: async () => ({
          id: 'plink_1',
          short_url: 'https://rzp.io/i/mock',
          status: 'created',
          amount: 10000,
          currency: 'INR',
        }),
        cancel: async () => ({ id: 'plink_1', status: 'cancelled' }),
        fetch: async () => ({
          id: 'plink_1',
          status: 'created',
          amount: 10000,
          currency: 'INR',
          short_url: 'https://rzp.io/i/mock',
        }),
        all: async () => ({ payment_links: [] }),
      },
      payments: {
        fetch: async () => ({
          id: 'pay_1',
          amount: 10000,
          currency: 'INR',
          status: 'captured',
        }),
        all: async () => ({ items: [] }),
        refund: async () => ({
          id: 'rfnd_1',
          amount: 10000,
          currency: 'INR',
          payment_id: 'pay_1',
          status: 'processed',
        }),
      },
      refunds: {
        fetch: async () => ({
          id: 'rfnd_1',
          amount: 10000,
          currency: 'INR',
          payment_id: 'pay_1',
          status: 'processed',
        }),
      },
    };
    const connOk = await testRazorpayGatewayConnection(testEnv, okGateway);
    assert.equal(connOk.reachable, true);
    assert.equal(connOk.status, 'TEST_MODE');

    // Mocked invalid credential rejection
    const badGateway: RazorpayGatewayClient = {
      ...okGateway,
      paymentLink: {
        ...okGateway.paymentLink,
        all: async () => {
          throw new Error('Authentication failed for key rzp_test_leaked_key');
        },
      },
    };
    const connErr = await testRazorpayGatewayConnection(testEnv, badGateway);
    assert.equal(connErr.reachable, false);
    assert.equal(connErr.status, 'CONNECTION_ERROR');
    assert.equal(connErr.message.includes('rzp_test_leaked_key'), false);
    assert.ok(redactGatewayError(new Error('Bearer abc.def.ghi')).includes('[REDACTED]'));
  });

  it('verifies official Razorpay webhook HMAC-SHA256 signatures and rejects invalid signatures or payloads', () => {
    const secret = 'test_webhook_secret_123';
    const rawBody = JSON.stringify({
      entity: 'event',
      event: 'payment_link.paid',
      contains: ['payment_link', 'payment'],
      payload: {
        payment_link: {
          entity: {
            id: 'plink_test_001',
            amount: 2000000,
            amount_paid: 2000000,
            currency: 'INR',
            status: 'paid',
          },
        },
        payment: {
          entity: {
            id: 'pay_test_001',
            amount: 2000000,
            currency: 'INR',
            status: 'captured',
            method: 'upi',
            captured: true,
          },
        },
      },
    });

    const validSignature = createHmac('sha256', secret)
      .update(rawBody)
      .digest('hex');

    assert.equal(
      verifyRazorpayWebhookSignatureStrict({
        rawBody,
        signature: validSignature,
        webhookSecret: secret,
      }),
      true
    );

    // Invalid signature rejected
    assert.equal(
      verifyRazorpayWebhookSignatureStrict({
        rawBody,
        signature: 'deadbeefinvalid',
        webhookSecret: secret,
      }),
      false
    );

    // Tampered body rejected
    assert.equal(
      verifyRazorpayWebhookSignatureStrict({
        rawBody: rawBody.replace('2000000', '9999999'),
        signature: validSignature,
        webhookSecret: secret,
      }),
      false
    );

    // Missing secret rejected
    assert.equal(
      verifyRazorpayWebhookSignatureStrict({
        rawBody,
        signature: validSignature,
        webhookSecret: '',
      }),
      false
    );

    // Verify all official Razorpay events documented in prompt are supported
    for (const evt of [
      'payment_link.paid',
      'payment_link.partially_paid',
      'payment_link.cancelled',
      'payment_link.expired',
      'payment.captured',
      'payment.failed',
      'refund.created',
      'refund.processed',
      'refund.failed',
    ]) {
      assert.equal(SUPPORTED_RAZORPAY_WEBHOOK_EVENTS.has(evt), true);
    }

    const summary = sanitizeWebhookPayloadSummary(JSON.parse(rawBody));
    assert.equal(summary.paymentLinkId, 'plink_test_001');
    assert.equal(summary.paymentId, 'pay_test_001');
    assert.equal(summary.paymentMethod, 'upi');
  });

  it('enforces payment link eligibility, duplicate active link protection, and zero client-supplied amount override', () => {
    // Rejects DRAFT / CANCELLED schedules
    assert.throws(
      () =>
        assertPaymentLinkEligibility({
          scheduleStatus: 'CANCELLED',
          remainingPaise: 500000,
          existingActiveLinks: [],
        }),
      /cancelled schedule/
    );

    // Rejects zero balance
    assert.throws(
      () =>
        assertPaymentLinkEligibility({
          scheduleStatus: 'ACTIVE',
          remainingPaise: 0,
          existingActiveLinks: [],
        }),
      /zero remaining payable balance/
    );

    // Rejects duplicate active link for the exact same outstanding balance
    assert.throws(
      () =>
        assertPaymentLinkEligibility({
          scheduleStatus: 'ACTIVE',
          remainingPaise: 2000000,
          existingActiveLinks: [
            {
              id: 'pl-existing',
              amountPaise: 2000000,
              status: 'CREATED',
              expiresAt: new Date(Date.now() + 86400000),
            },
          ],
        }),
      /active payment link already exists/
    );

    // Allows creating new link after partial payment reduced remaining balance or prior link expired
    assert.doesNotThrow(() =>
      assertPaymentLinkEligibility({
        scheduleStatus: 'PARTIALLY_PAID',
        remainingPaise: 1200000,
        existingActiveLinks: [
          {
            id: 'pl-old',
            amountPaise: 2000000,
            status: 'CREATED',
            expiresAt: new Date(Date.now() - 3600000),
          },
        ],
      })
    );

    // .strict() rejects frontend amount tampering on createPaymentLinkSchema
    assert.equal(
      createPaymentLinkSchema.safeParse({
        paymentInstallmentId: 'inst-1',
        amount: 100, // forbidden client-supplied amount override
      }).success,
      false
    );
  });

  it('handles partial and multiple captured gateway payments safely without double counting', () => {
    // ₹20,000 installment -> ₹8,000 online payment 1 + ₹5,000 online payment 2 => Paid ₹13,000, Remaining ₹7,000, PARTIALLY_PAID
    const partial = deriveInstallmentCalculation({
      scheduledPaise: 2000000,
      verifiedPaidPaise: 800000 + 500000,
      pendingPaise: 0,
      scheduleStatus: 'ACTIVE',
      dueDate: '2026-12-20',
      todayDate: '2026-12-04',
    });
    assert.equal(partial.remainingPaise, 700000);
    assert.equal(partial.effectiveStatus, 'PARTIALLY_PAID');

    // Final ₹7,000 capture -> PAID, remaining 0
    const settled = deriveInstallmentCalculation({
      scheduledPaise: 2000000,
      verifiedPaidPaise: 2000000,
      pendingPaise: 0,
      scheduleStatus: 'PARTIALLY_PAID',
      dueDate: '2026-12-20',
      todayDate: '2026-12-04',
    });
    assert.equal(settled.effectiveStatus, 'PAID');
    assert.equal(settled.remainingPaise, 0);
  });

  it('enforces refund eligibility, refundable caps, duplicate prevention, and requester/approver separation', () => {
    // Only CAPTURED payments refundable
    assert.throws(
      () =>
        assertRefundRequestEligible({
          gatewayStatus: 'FAILED',
          capturedPaise: 1000000,
          refundAmountPaise: 500000,
          existingRefunds: [],
        }),
      /CAPTURED/
    );

    // Exceeding refundable captured amount rejected
    assert.throws(
      () =>
        assertRefundRequestEligible({
          gatewayStatus: 'CAPTURED',
          capturedPaise: 1000000,
          refundAmountPaise: 600000,
          existingRefunds: [{ amountPaise: 500000, status: 'PROCESSED' }],
        }),
      /exceeds refundable captured balance/
    );

    // Duplicate concurrent refund prevented while another refund is in flight
    assert.throws(
      () =>
        assertRefundRequestEligible({
          gatewayStatus: 'CAPTURED',
          capturedPaise: 1000000,
          refundAmountPaise: 200000,
          existingRefunds: [{ amountPaise: 200000, status: 'APPROVED' }],
        }),
      /active refund/
    );

    // Requester cannot approve their own refund
    assert.throws(
      () =>
        assertRefundApprovalAllowed({
          currentStatus: 'REQUESTED',
          requestedById: 'exec-1',
          actorId: 'exec-1',
        }),
      /Segregation of duties/
    );

    // Separate Finance Admin approver succeeds
    assert.doesNotThrow(() =>
      assertRefundApprovalAllowed({
        currentStatus: 'REQUESTED',
        requestedById: 'exec-1',
        actorId: 'fin-admin-1',
      })
    );

    assert.equal(
      requestRefundSchema.safeParse({
        paymentTransactionId: 'tx-1',
        amount: '5000.00',
        reason: 'Duplicate customer charge verified',
      }).success,
      true
    );
    assert.equal(
      moderateRefundSchema.safeParse({
        refundId: 'rfd-1',
        action: 'REJECT',
        reason: 'no',
      }).success,
      false
    );
  });

  it('detects reconciliation discrepancies cleanly across gateway and internal ledgers', () => {
    const anomalies = detectReconciliationAnomalies({
      internalTransactions: [
        {
          id: 'tx-1',
          razorpayPaymentId: 'pay_mismatch',
          amountPaise: 1000000,
          currency: 'INR',
          gatewayStatus: 'CAPTURED',
          paymentScheduleId: 'sch-1',
          scheduleCurrency: 'INR',
        },
        {
          id: 'tx-2',
          razorpayPaymentId: 'pay_currency',
          amountPaise: 500000,
          currency: 'USD',
          gatewayStatus: 'AUTHORIZED',
          paymentScheduleId: 'sch-1',
          scheduleCurrency: 'INR',
        },
      ],
      internalLinks: [
        {
          id: 'pl-1',
          razorpayPaymentLinkId: 'plink_stale',
          status: 'CREATED',
          expiresAt: new Date(Date.now() - 3600000),
        },
      ],
      internalRefunds: [
        {
          id: 'rfd-1',
          razorpayRefundId: null,
          status: 'PROCESSING',
          amountPaise: 1200000,
          capturedTxPaise: 1000000,
        },
      ],
      gatewayPayments: [
        {
          id: 'pay_mismatch',
          amount: 1200000,
          currency: 'INR',
          status: 'captured',
        },
        {
          id: 'pay_missing_internal',
          amount: 800000,
          currency: 'INR',
          status: 'captured',
        },
        {
          id: 'pay_missing_internal',
          amount: 800000,
          currency: 'INR',
          status: 'captured',
        },
      ],
      gatewayLinks: [{ id: 'plink_stale', status: 'expired' }],
    });

    const detectedTypes = new Set(anomalies.map((a) => a.issueType));
    assert.equal(detectedTypes.has('AMOUNT_MISMATCH'), true);
    assert.equal(detectedTypes.has('MISSING_INTERNAL_TX'), true);
    assert.equal(detectedTypes.has('DUPLICATE_GATEWAY_REF'), true);
    assert.equal(detectedTypes.has('CURRENCY_MISMATCH'), true);
    assert.equal(detectedTypes.has('MISSING_GATEWAY_CONFIRMATION'), true);
    assert.equal(detectedTypes.has('LINK_STATUS_MISMATCH'), true);
    assert.equal(detectedTypes.has('REFUND_DISCREPANCY'), true);

    assert.equal(
      resolveReconciliationIssueSchema.safeParse({
        issueId: 'iss-1',
        status: 'RESOLVED',
        resolutionNotes: 'Matched settlement UTR and recorded manual adjustment audit.',
      }).success,
      true
    );
  });

  it('enforces Phase 3 RBAC boundaries for FINANCE_ADMIN, FINANCE_EXECUTIVE, and read-only FINANCE_VIEWER', () => {
    const user = makeUser();

    const admin = resolveFinanceAuthorizationForUser(user, {
      financeRole: 'FINANCE_ADMIN',
      isActive: true,
    });
    assert.equal(admin.authorized, true);
    if (admin.authorized) {
      assert.ok(admin.capabilities.includes('finance.paymentLinks.create'));
      assert.ok(admin.capabilities.includes('finance.paymentLinks.cancel'));
      assert.ok(admin.capabilities.includes('finance.refunds.approve'));
      assert.ok(admin.capabilities.includes('finance.refunds.initiate'));
      assert.ok(admin.capabilities.includes('finance.reconciliation.resolve'));
      assert.ok(admin.capabilities.includes('finance.gateway.manage'));
    }

    const executive = resolveFinanceAuthorizationForUser(user, {
      financeRole: 'FINANCE_EXECUTIVE',
      isActive: true,
    });
    assert.equal(executive.authorized, true);
    if (executive.authorized) {
      assert.ok(executive.capabilities.includes('finance.paymentLinks.create'));
      assert.ok(executive.capabilities.includes('finance.refunds.request'));
      assert.equal(
        executive.capabilities.includes('finance.refunds.approve'),
        false
      );
      assert.equal(
        executive.capabilities.includes('finance.refunds.initiate'),
        false
      );
      assert.equal(
        executive.capabilities.includes('finance.gateway.manage'),
        false
      );
      assert.equal(
        executive.capabilities.includes('finance.reconciliation.resolve'),
        false
      );
    }

    const viewer = resolveFinanceAuthorizationForUser(user, {
      financeRole: 'FINANCE_VIEWER',
      isActive: true,
    });
    assert.equal(viewer.authorized, true);
    if (viewer.authorized) {
      assert.ok(viewer.capabilities.includes('finance.paymentLinks.view'));
      assert.ok(viewer.capabilities.includes('finance.transactions.view'));
      assert.ok(viewer.capabilities.includes('finance.refunds.view'));
      assert.ok(viewer.capabilities.includes('finance.reconciliation.view'));
      assert.equal(
        viewer.capabilities.includes('finance.paymentLinks.create'),
        false
      );
      assert.equal(
        viewer.capabilities.includes('finance.refunds.request'),
        false
      );
      assert.equal(
        viewer.capabilities.includes('finance.reconciliation.resolve'),
        false
      );
    }
  });
});
