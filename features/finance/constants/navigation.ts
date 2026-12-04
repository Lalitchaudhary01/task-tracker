import type {
  FinancePaymentMethod,
  FinanceRole,
  FinanceRouteItem,
} from '../types';

export const DEFAULT_FINANCE_WORKSPACE_ID = 'default';

export const STARTER_CONTRACT_TEMPLATE_TEXT = `[DRAFT COMMERCIAL TEMPLATE — REQUIRES LEGAL / ADMIN REVIEW]

1. PARTIES
This Agreement is prepared between {{companyName}} ("Service Provider") and {{clientName}} ("Client") for engagement "{{projectName}}".

2. REFERENCE & COMMERCIAL TERMS
- Contract Reference: {{contractReference}}
- Linked Payment Schedule: {{scheduleReference}}
- Contract Value: {{contractValue}}
- Payment Terms: {{paymentTerms}}
- Effective Date: {{effectiveDate}}
- Expiry Date: {{expiryDate}}

3. SCOPE & DELIVERABLES
Deliverables, milestones, and acceptance criteria are governed by the project plan and linked payment schedule milestones recorded in ArthoVista.

4. BILLING & WORK RELEASE
Scheduled installment settlements are tracked per invoice/installment terms. Unauthorized modifications or unverified payment claims remain non-binding until verified by Finance Administration.`;

export const FINANCE_ROLES_META: Record<
  FinanceRole,
  {
    label: string;
    shortLabel: string;
    description: string;
    badgeTone: 'indigo' | 'emerald' | 'slate';
  }
> = {
  FINANCE_ADMIN: {
    label: 'Finance Admin',
    shortLabel: 'Finance Admin',
    description:
      'Full access to Finance Overview and Finance Settings inside the Finance workspace.',
    badgeTone: 'indigo',
  },
  FINANCE_EXECUTIVE: {
    label: 'Finance Executive',
    shortLabel: 'Executive',
    description:
      'Operational access to Finance Overview and read-only view of Finance Settings.',
    badgeTone: 'emerald',
  },
  FINANCE_VIEWER: {
    label: 'Finance Viewer',
    shortLabel: 'Viewer',
    description:
      'Read-only access to Finance Overview and Finance Settings configuration status.',
    badgeTone: 'slate',
  },
};

export const MANUAL_PAYMENT_METHODS_META: Record<
  'BANK_TRANSFER' | 'UPI' | 'CASH' | 'CHEQUE' | 'OTHER',
  {
    label: string;
    requiresReference: boolean;
    referenceHint: string;
  }
> = {
  BANK_TRANSFER: {
    label: 'Bank Transfer (NEFT / RTGS / IMPS)',
    requiresReference: true,
    referenceHint: 'UTR / Bank reference number required',
  },
  UPI: {
    label: 'UPI',
    requiresReference: true,
    referenceHint: '12-digit UPI transaction / RRN ID required',
  },
  CHEQUE: {
    label: 'Cheque / DD',
    requiresReference: true,
    referenceHint: 'Cheque number & issuing bank required',
  },
  CASH: {
    label: 'Cash',
    requiresReference: false,
    referenceHint: 'Receipt / voucher note recommended',
  },
  OTHER: {
    label: 'Other Approved Method',
    requiresReference: true,
    referenceHint: 'Reference number or settlement explanation required',
  },
};

export const PAYMENT_SCHEDULE_TEMPLATES_META: Array<{
  key: 'FULL_PAYMENT' | 'TWO_INSTALLMENTS' | 'THREE_INSTALLMENTS' | 'CUSTOM';
  label: string;
  description: string;
  defaultSplits: Array<{ name: string; percentage: string }>;
}> = [
  {
    key: 'FULL_PAYMENT',
    label: 'Template A: Full Payment',
    description: '100% collected up front in a single installment before work begins.',
    defaultSplits: [{ name: 'Full Upfront Payment', percentage: '100.00' }],
  },
  {
    key: 'TWO_INSTALLMENTS',
    label: 'Template B: Two Installments',
    description: 'Two milestone payments (example default: 50% / 50%).',
    defaultSplits: [
      { name: 'Installment 1 — Commencement', percentage: '50.00' },
      { name: 'Installment 2 — Completion', percentage: '50.00' },
    ],
  },
  {
    key: 'THREE_INSTALLMENTS',
    label: 'Template C: Three Installments',
    description: 'Phased delivery schedule (example default: 40% / 30% / 30%).',
    defaultSplits: [
      { name: 'Installment 1 — Kickoff Deposit', percentage: '40.00' },
      { name: 'Installment 2 — Midpoint Review', percentage: '30.00' },
      { name: 'Installment 3 — Final Handover', percentage: '30.00' },
    ],
  },
  {
    key: 'CUSTOM',
    label: 'Custom Schedule',
    description: 'Define any number of installments with custom amounts or percentages.',
    defaultSplits: [
      { name: 'Installment 1', percentage: '50.00' },
      { name: 'Installment 2', percentage: '50.00' },
    ],
  },
];

export const FINANCE_SUPPORTED_PAYMENT_METHODS: Array<{
  key: FinancePaymentMethod;
  label: string;
  description: string;
}> = [
  {
    key: 'UPI',
    label: 'UPI',
    description: 'Domestic UPI collect & QR rails (configured in Phase 3).',
  },
  {
    key: 'BANK_TRANSFER',
    label: 'Bank Transfer (NEFT / RTGS / IMPS)',
    description: 'Direct company bank transfer tracking (configured in Phase 2).',
  },
  {
    key: 'CARD',
    label: 'Credit / Debit Card',
    description: 'Card checkout support via payment gateway (configured in Phase 3).',
  },
  {
    key: 'RAZORPAY_LINK',
    label: 'Razorpay Payment Links',
    description: 'Hosted invoice and installment links (configured in Phase 3).',
  },
  {
    key: 'CHEQUE',
    label: 'Cheque / Offline Instrument',
    description: 'Manual instrument settlement tracking (configured in Phase 2).',
  },
];

export const FINANCE_ROUTES: FinanceRouteItem[] = [
  {
    key: 'overview',
    label: 'Overview',
    href: '/finance/overview',
    phase: 1,
    status: 'ACTIVE',
    requiredCapability: 'finance.overview.view',
    summary: 'Financial readiness status, workspace health, and recent Finance governance events.',
  },
  {
    key: 'schedules',
    label: 'Payment Schedules',
    href: '/finance/schedules',
    phase: 2,
    status: 'ACTIVE',
    requiredCapability: 'finance.schedules.view',
    summary: 'Structured billing timelines, installment templates, and schedule governance.',
  },
  {
    key: 'installments',
    label: 'Installments',
    href: '/finance/installments',
    phase: 2,
    status: 'ACTIVE',
    requiredCapability: 'finance.installments.view',
    summary: 'Due dates, manual payment recording, partial settlements, and verification queue.',
  },
  {
    key: 'payment-links',
    label: 'Payment Links',
    href: '/finance/payment-links',
    phase: 3,
    status: 'ACTIVE',
    requiredCapability: 'finance.paymentLinks.view',
    summary: 'Razorpay payment link generation, delivery status, and expiry lifecycle.',
  },
  {
    key: 'transactions',
    label: 'Transactions',
    href: '/finance/transactions',
    phase: 3,
    status: 'ACTIVE',
    requiredCapability: 'finance.transactions.view',
    summary: 'Unified manual + Razorpay payment ledger and transaction settlement details.',
  },
  {
    key: 'refunds',
    label: 'Refunds',
    href: '/finance/refunds',
    phase: 3,
    status: 'ACTIVE',
    requiredCapability: 'finance.refunds.view',
    summary: 'Refund approvals, server-side Razorpay initiation, and webhook tracking.',
  },
  {
    key: 'reconciliation',
    label: 'Reconciliation',
    href: '/finance/reconciliation',
    phase: 3,
    status: 'ACTIVE',
    requiredCapability: 'finance.reconciliation.view',
    summary: 'Gateway webhook verification, discrepancy detection, and resolution audit.',
  },
  {
    key: 'milestones',
    label: 'Milestones',
    href: '/finance/milestones',
    phase: 4,
    status: 'ACTIVE',
    requiredCapability: 'finance.milestones.view',
    summary: 'Project milestone payment clearance, release gates, overrides, and audit trail.',
  },
  {
    key: 'collections',
    label: 'Collections',
    href: '/finance/collections',
    phase: 5,
    status: 'ACTIVE',
    requiredCapability: 'finance.collections.view',
    summary: 'Overdue follow-ups, automated payment reminders, WhatsApp & email dispatch, and activity timeline.',
  },
  {
    key: 'contracts',
    label: 'Contracts',
    href: '/finance/contracts',
    phase: 6,
    status: 'ACTIVE',
    requiredCapability: 'finance.contracts.view',
    summary: 'Client contract lifecycle, private Drive storage, approval gates, and schedule consistency.',
  },
  {
    key: 'reports',
    label: 'Reports',
    href: '/finance/reports',
    phase: 6,
    status: 'ACTIVE',
    requiredCapability: 'finance.reports.view',
    summary: 'Authoritative revenue analytics, client/project statements, and formula-safe exports.',
  },
  {
    key: 'settings',
    label: 'Settings',
    href: '/finance/settings',
    phase: 1,
    status: 'ACTIVE',
    requiredCapability: 'finance.settings.view',
    summary: 'Legal business details, currency defaults, gateway readiness status, and access directory.',
  },
  {
    key: 'clients',
    label: 'Clients',
    href: '/finance/clients',
    phase: 2,
    status: 'PLANNED',
    summary: 'Managed directly under Drive Management -> Clients (no duplicate entity directory).',
  },
];
