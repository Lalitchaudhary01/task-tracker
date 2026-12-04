export type FinanceRole =
  | 'FINANCE_ADMIN'
  | 'FINANCE_EXECUTIVE'
  | 'FINANCE_VIEWER';

export type FinanceEffectiveRole = FinanceRole | 'ADMIN_OVERSIGHT';

export type FinanceCapability =
  | 'finance.overview.view'
  | 'finance.settings.view'
  | 'finance.settings.manage'
  | 'finance.users.view'
  | 'finance.schedules.view'
  | 'finance.schedules.create'
  | 'finance.schedules.update'
  | 'finance.schedules.cancel'
  | 'finance.installments.view'
  | 'finance.installments.manage'
  | 'finance.payments.record'
  | 'finance.payments.verify'
  | 'finance.paymentLinks.view'
  | 'finance.paymentLinks.create'
  | 'finance.paymentLinks.cancel'
  | 'finance.transactions.view'
  | 'finance.refunds.view'
  | 'finance.refunds.request'
  | 'finance.refunds.approve'
  | 'finance.refunds.initiate'
  | 'finance.reconciliation.view'
  | 'finance.reconciliation.resolve'
  | 'finance.gateway.manage'
  | 'finance.milestones.view'
  | 'finance.milestones.create'
  | 'finance.milestones.update'
  | 'finance.milestones.cancel'
  | 'finance.milestones.mapPayments'
  | 'finance.milestones.release'
  | 'finance.milestones.override'
  | 'finance.milestones.viewHistory'
  | 'finance.collections.view'
  | 'finance.collections.manage'
  | 'finance.collections.assign'
  | 'finance.collections.addNote'
  | 'finance.reminders.view'
  | 'finance.reminders.create'
  | 'finance.reminders.send'
  | 'finance.reminders.cancel'
  | 'finance.reminders.retry'
  | 'finance.reminders.configure'
  | 'finance.reminders.viewActivity'
  | 'finance.contracts.view'
  | 'finance.contracts.create'
  | 'finance.contracts.update'
  | 'finance.contracts.submit'
  | 'finance.contracts.approve'
  | 'finance.contracts.reject'
  | 'finance.contracts.activate'
  | 'finance.contracts.terminate'
  | 'finance.contracts.archive'
  | 'finance.contracts.download'
  | 'finance.reports.view'
  | 'finance.reports.export'
  | 'finance.reports.viewSensitive';

export type FinanceCurrencyFormat = 'en-IN' | 'en-US';

export type FinanceDateFormat =
  | 'DD MMM YYYY'
  | 'DD/MM/YYYY'
  | 'YYYY-MM-DD'
  | 'MMM D, YYYY';

export type FinancePaymentMethod =
  | 'UPI'
  | 'BANK_TRANSFER'
  | 'CARD'
  | 'RAZORPAY_LINK'
  | 'CHEQUE';

export type RazorpayIntegrationStatus =
  | 'NOT_CONFIGURED'
  | 'CONFIGURATION_REQUIRED'
  | 'TEST_MODE'
  | 'LIVE_MODE'
  | 'CONNECTION_ERROR';

export type PaymentTemplateType =
  | 'FULL_PAYMENT'
  | 'TWO_INSTALLMENTS'
  | 'THREE_INSTALLMENTS'
  | 'CUSTOM';

export type PaymentScheduleStatus =
  | 'DRAFT'
  | 'ACTIVE'
  | 'PARTIALLY_PAID'
  | 'COMPLETED'
  | 'CANCELLED';

export type PaymentInstallmentStatus =
  | 'UPCOMING'
  | 'DUE'
  | 'PARTIALLY_PAID'
  | 'PAID'
  | 'OVERDUE'
  | 'CANCELLED';

export type ManualPaymentMethodType =
  | 'BANK_TRANSFER'
  | 'UPI'
  | 'CASH'
  | 'CHEQUE'
  | 'OTHER';

export type ManualPaymentVerificationStatus =
  | 'PENDING_VERIFICATION'
  | 'VERIFIED'
  | 'REJECTED';

export type PaymentLinkStatus =
  | 'CREATING'
  | 'CREATED'
  | 'PARTIALLY_PAID'
  | 'PAID'
  | 'EXPIRED'
  | 'CANCELLED'
  | 'FAILED';

export type PaymentLinkDeliveryStatus =
  | 'GENERATED_NOT_SENT'
  | 'SENT_GATEWAY'
  | 'DELIVERY_UNAVAILABLE'
  | 'COPIED_BY_USER';

export type GatewayTransactionStatus = 'CAPTURED' | 'FAILED' | 'AUTHORIZED';

export type PaymentRefundStatus =
  | 'REQUESTED'
  | 'APPROVED'
  | 'REJECTED'
  | 'PROCESSING'
  | 'PROCESSED'
  | 'FAILED'
  | 'CANCELLED';

export type ReconciliationIssueType =
  | 'MISSING_INTERNAL_TX'
  | 'MISSING_GATEWAY_CONFIRMATION'
  | 'DUPLICATE_GATEWAY_REF'
  | 'AMOUNT_MISMATCH'
  | 'CURRENCY_MISMATCH'
  | 'REFUND_DISCREPANCY'
  | 'LINK_STATUS_MISMATCH';

export type ReconciliationIssueStatus =
  | 'OPEN'
  | 'INVESTIGATING'
  | 'RESOLVED'
  | 'DISMISSED';

export type MilestoneStatus =
  | 'NOT_STARTED'
  | 'IN_PROGRESS'
  | 'PAYMENT_PENDING'
  | 'PAYMENT_CLEARED'
  | 'READY_FOR_RELEASE'
  | 'COMPLETED'
  | 'ON_HOLD'
  | 'CANCELLED';

export type MilestoneReleaseState =
  | 'BLOCKED'
  | 'READY'
  | 'RELEASED'
  | 'OVERRIDDEN';

export type MilestoneClearanceRule =
  | 'FULL_MAPPED_INSTALLMENTS'
  | 'MIN_PERCENTAGE'
  | 'MIN_AMOUNT'
  | 'NO_PAYMENT_REQUIRED';

export type MilestoneHistoryActionType =
  | 'CREATED'
  | 'STATUS_CHANGED'
  | 'PAYMENT_SYNC'
  | 'READY'
  | 'BLOCK'
  | 'RELEASE'
  | 'OVERRIDE'
  | 'REVOKE'
  | 'HOLD'
  | 'COMPLETE'
  | 'CANCEL'
  | 'REFUND_REVERSAL_HOLD';

export type CollectionChannelType = 'EMAIL' | 'WHATSAPP';
export type ReminderChannelPreference = 'EMAIL' | 'WHATSAPP' | 'BOTH';
export type ReminderRuleTriggerType =
  | 'BEFORE_DUE'
  | 'ON_DUE'
  | 'AFTER_DUE'
  | 'RECURRING_OVERDUE';
export type ReminderJobStatus =
  | 'SCHEDULED'
  | 'PROCESSING'
  | 'SENT'
  | 'ACCEPTED'
  | 'DELIVERED'
  | 'READ'
  | 'FAILED'
  | 'CANCELLED'
  | 'SKIPPED';
export type WhatsAppApprovalStatus =
  | 'APPROVED'
  | 'PENDING'
  | 'REJECTED'
  | 'UNVERIFIED';
export type ContactValidationStatus =
  | 'UNVERIFIED'
  | 'VALID'
  | 'INVALID_PHONE'
  | 'INVALID_EMAIL'
  | 'INVALID_BOTH';
export type CollectionPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
export type CollectionActivityType =
  | 'REMINDER_SCHEDULED'
  | 'REMINDER_SENT'
  | 'PROVIDER_ACCEPTED'
  | 'DELIVERED'
  | 'READ'
  | 'FAILED'
  | 'RETRY_ATTEMPTED'
  | 'MANUAL_FOLLOWUP'
  | 'CLIENT_RESPONSE'
  | 'PAYMENT_RECEIVED'
  | 'REMINDER_CANCELLED'
  | 'COLLECTION_ASSIGNED'
  | 'PREFERENCE_UPDATED';

export type ContractStatus =
  | 'DRAFT'
  | 'PENDING_REVIEW'
  | 'APPROVED'
  | 'ACTIVE'
  | 'EXPIRED'
  | 'TERMINATED'
  | 'ARCHIVED';

export type ContractType =
  | 'SERVICE_AGREEMENT'
  | 'RETAINER'
  | 'FIXED_MILESTONE'
  | 'MSA'
  | 'SOW'
  | 'NDA'
  | 'CUSTOM';

export type ContractHistoryActionType =
  | 'CREATED'
  | 'UPDATED'
  | 'PDF_GENERATED'
  | 'SUBMITTED_FOR_REVIEW'
  | 'APPROVED'
  | 'REJECTED'
  | 'ACTIVATED'
  | 'TERMINATED'
  | 'ARCHIVED'
  | 'SCHEDULE_LINKED'
  | 'MISMATCH_RESOLVED';

export type ReportDatePreset =
  | 'TODAY'
  | 'LAST_7_DAYS'
  | 'LAST_30_DAYS'
  | 'THIS_MONTH'
  | 'PREVIOUS_MONTH'
  | 'THIS_QUARTER'
  | 'THIS_YEAR'
  | 'CUSTOM';

export type ReportPeriodGranularity =
  | 'DAILY'
  | 'WEEKLY'
  | 'MONTHLY'
  | 'QUARTERLY'
  | 'YEARLY';

export type ReportCategory =
  | 'OVERVIEW'
  | 'PERIODIC'
  | 'CLIENTS'
  | 'PROJECTS'
  | 'OPERATIONS'
  | 'OUTSTANDING';

export type ReportExportFormat = 'CSV' | 'EXCEL_XLS' | 'PDF';

export interface FinanceRouteItem {
  key: string;
  label: string;
  href: string;
  phase: number;
  status: 'ACTIVE' | 'PLANNED';
  requiredCapability?: FinanceCapability;
  summary: string;
}

export interface FinanceAccessContextDTO {
  userId: string;
  userName: string;
  userEmail: string;
  userInitials: string;
  avatarColor: string;
  systemRole: string;
  isMainAdmin: boolean;
  workspaceId: string;
  workspaceName: string;
  effectiveRole: FinanceEffectiveRole;
  explicitFinanceRole: FinanceRole | null;
  accessSource: 'EXPLICIT_FINANCE_ACCESS' | 'ADMIN_OVERSIGHT';
  capabilities: FinanceCapability[];
  canEditSettings: boolean;
  canManageFinanceAccessInAdmin: boolean;
  canCreateSchedules: boolean;
  canUpdateSchedules: boolean;
  canCancelSchedules: boolean;
  canManageInstallments: boolean;
  canRecordManualPayments: boolean;
  canVerifyManualPayments: boolean;
  canCreatePaymentLinks: boolean;
  canCancelPaymentLinks: boolean;
  canRequestRefunds: boolean;
  canApproveRefunds: boolean;
  canInitiateRefunds: boolean;
  canResolveReconciliation: boolean;
  canManageGateway: boolean;
  canCreateMilestones: boolean;
  canUpdateMilestones: boolean;
  canCancelMilestones: boolean;
  canMapMilestonePayments: boolean;
  canReleaseMilestones: boolean;
  canOverrideMilestones: boolean;
  canViewMilestoneHistory: boolean;
  canViewCollections: boolean;
  canManageCollections: boolean;
  canAssignCollections: boolean;
  canAddCollectionNotes: boolean;
  canViewReminders: boolean;
  canCreateReminders: boolean;
  canSendReminders: boolean;
  canCancelReminders: boolean;
  canRetryReminders: boolean;
  canConfigureReminders: boolean;
  canViewReminderActivity: boolean;
  canViewContracts: boolean;
  canCreateContracts: boolean;
  canUpdateContracts: boolean;
  canSubmitContracts: boolean;
  canApproveContracts: boolean;
  canRejectContracts: boolean;
  canActivateContracts: boolean;
  canTerminateContracts: boolean;
  canArchiveContracts: boolean;
  canDownloadContracts: boolean;
  canViewReports: boolean;
  canExportReports: boolean;
  canViewSensitiveReports: boolean;
}

export interface RazorpayConfigStatusDTO {
  status: RazorpayIntegrationStatus;
  statusLabel: string;
  isConfigured: boolean;
  isTestMode: boolean;
  keyIdMasked: string | null;
  hasKeyId: boolean;
  hasKeySecret: boolean;
  hasWebhookSecret: boolean;
  missingVars: string[];
  whatsappConfigured: boolean;
  message: string;
}

export interface FinanceProfileDTO {
  id: string;
  workspaceId: string;
  legalBusinessName: string;
  defaultCurrency: string;
  currencyFormat: FinanceCurrencyFormat;
  timezone: string;
  dateFormat: FinanceDateFormat;
  fiscalYearStartMonth: number;
  supportedMethods: FinancePaymentMethod[];
  razorpayStatus: RazorpayIntegrationStatus;
  razorpayStatusLabel: string;
  remindersEnabled: boolean;
  defaultPaymentTerms: string;
  updatedAt: string;
}

export interface FinanceSummaryCardDTO {
  key:
    | 'total_deal_value'
    | 'amount_received'
    | 'online_received'
    | 'manual_received'
    | 'outstanding_amount'
    | 'overdue_amount'
    | 'upcoming_installments'
    | 'partially_paid_installments'
    | 'pending_payment_links'
    | 'refunds_summary'
    | 'reconciliation_exceptions'
    | 'milestones_status';
  label: string;
  valueDisplay: string;
  statusLabel: string;
  helperText: string;
  configured: boolean;
  targetPhase: number;
}

export interface FinanceActivityEventDTO {
  id: string;
  action: string;
  targetType: string;
  targetId?: string;
  targetLabel: string;
  actorName: string;
  actorEmail: string;
  actorRole: string;
  createdAt: string;
}

export interface FinanceClientOptionDTO {
  id: string;
  name: string;
  code: string;
  contactPerson: string;
  industry: string;
  status: string;
}

export interface FinanceProjectOptionDTO {
  id: string;
  code: string;
  name: string;
  status: string;
}

export interface FinanceEmployeeOptionDTO {
  id: string;
  name: string;
  email: string;
  departmentName: string;
}

export interface FinanceProofDocOptionDTO {
  id: string;
  name: string;
  clientId: string;
  folderPath: string;
  sizeBytes: number;
  storageProvider: string;
}

export interface ManualPaymentRecordDTO {
  id: string;
  workspaceId: string;
  paymentReference: string;
  paymentScheduleId: string;
  scheduleReference: string;
  paymentInstallmentId: string;
  installmentReference: string;
  installmentName: string;
  clientId: string;
  clientName: string;
  amount: string;
  amountPaise: number;
  amountDisplay: string;
  currency: string;
  paymentMethod: ManualPaymentMethodType;
  paymentSource: string;
  referenceNumber: string;
  paymentDate: string;
  proofDocumentId: string | null;
  proofDocumentName: string | null;
  proofLabel: string;
  verificationStatus: ManualPaymentVerificationStatus;
  notes: string;
  rejectionReason: string;
  recordedById: string;
  recordedByName: string;
  verifiedById: string | null;
  verifiedByName: string | null;
  canCurrentUserVerify: boolean;
  createdAt: string;
  verifiedAt: string | null;
}

export interface PaymentInstallmentDTO {
  id: string;
  workspaceId: string;
  installmentReference: string;
  paymentScheduleId: string;
  scheduleReference: string;
  scheduleStatus: PaymentScheduleStatus;
  clientId: string;
  clientName: string;
  serviceName: string;
  sequenceNumber: number;
  name: string;
  description: string;
  percentage: string;
  percentageBps: number;
  amount: string;
  amountPaise: number;
  amountDisplay: string;
  verifiedPaidAmount: string;
  verifiedPaidPaise: number;
  verifiedPaidDisplay: string;
  manualVerifiedPaise: number;
  gatewayCapturedPaise: number;
  refundedPaise: number;
  pendingVerificationPaise: number;
  pendingVerificationDisplay: string;
  remainingAmount: string;
  remainingPaise: number;
  remainingDisplay: string;
  overduePaise: number;
  overdueDisplay: string;
  completionPercent: number;
  currency: string;
  dueDate: string;
  status: PaymentInstallmentStatus;
  milestoneReference: string | null;
  manualPaymentsCount: number;
  manualPayments?: ManualPaymentRecordDTO[];
  createdAt: string;
  updatedAt: string;
}

export interface PaymentScheduleSummaryDTO {
  id: string;
  workspaceId: string;
  scheduleReference: string;
  clientId: string;
  clientName: string;
  clientCode: string;
  companyName: string;
  projectId: string | null;
  projectName: string | null;
  dealReference: string | null;
  serviceName: string;
  totalAmount: string;
  totalAmountPaise: number;
  totalAmountDisplay: string;
  verifiedPaidPaise: number;
  verifiedPaidDisplay: string;
  remainingPaise: number;
  remainingDisplay: string;
  completionPercent: number;
  currency: string;
  templateType: PaymentTemplateType;
  installmentsCount: number;
  nextDueDate: string | null;
  status: PaymentScheduleStatus;
  assignedEmployeeId: string | null;
  assignedEmployeeName: string | null;
  createdById: string;
  createdByName: string;
  notes: string;
  cancellationReason: string;
  activatedAt: string | null;
  cancelledAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PaymentScheduleDetailDTO extends PaymentScheduleSummaryDTO {
  installments: PaymentInstallmentDTO[];
  manualPayments: ManualPaymentRecordDTO[];
  auditHistory: FinanceActivityEventDTO[];
  availableProofDocs: FinanceProofDocOptionDTO[];
}

export interface PaymentSchedulesListResponseDTO {
  context: FinanceAccessContextDTO;
  profile: FinanceProfileDTO;
  items: PaymentScheduleSummaryDTO[];
  totalCount: number;
  page: number;
  pageSize: number;
  clients: FinanceClientOptionDTO[];
  projects: FinanceProjectOptionDTO[];
  employees: FinanceEmployeeOptionDTO[];
  services: string[];
}

export interface InstallmentsListResponseDTO {
  context: FinanceAccessContextDTO;
  profile: FinanceProfileDTO;
  items: PaymentInstallmentDTO[];
  pendingPayments: ManualPaymentRecordDTO[];
  totalCount: number;
  page: number;
  pageSize: number;
  clients: FinanceClientOptionDTO[];
  proofDocs: FinanceProofDocOptionDTO[];
}

export interface FinancePaymentLinkDTO {
  id: string;
  workspaceId: string;
  internalReference: string;
  paymentScheduleId: string;
  scheduleReference: string;
  paymentInstallmentId: string;
  installmentReference: string;
  installmentName: string;
  clientId: string;
  clientName: string;
  razorpayPaymentLinkId: string | null;
  shortUrl: string;
  amount: string;
  amountPaise: number;
  amountDisplay: string;
  amountPaidPaise: number;
  amountPaidDisplay: string;
  currency: string;
  status: PaymentLinkStatus;
  deliveryChannel: string;
  deliveryStatus: PaymentLinkDeliveryStatus;
  deliveryAttempts: Array<{
    channel: string;
    status: string;
    timestamp: string;
    actorName: string;
    note?: string;
  }>;
  expiresAt: string | null;
  cancelledAt: string | null;
  lastError: string;
  createdById: string;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
}

export interface PaymentLinksListResponseDTO {
  context: FinanceAccessContextDTO;
  profile: FinanceProfileDTO;
  razorpayStatus: RazorpayConfigStatusDTO;
  items: FinancePaymentLinkDTO[];
  eligibleInstallments: Array<{
    id: string;
    installmentReference: string;
    name: string;
    scheduleId: string;
    scheduleReference: string;
    clientId: string;
    clientName: string;
    clientEmail: string;
    clientPhone: string;
    remainingPaise: number;
    remainingDisplay: string;
    currency: string;
    dueDate: string;
    hasActiveLink: boolean;
  }>;
  totalCount: number;
  page: number;
  pageSize: number;
  summary: {
    activeCount: number;
    paidCount: number;
    expiredCount: number;
    cancelledCount: number;
  };
}

export interface UnifiedTransactionItemDTO {
  id: string;
  workspaceId: string;
  internalReference: string;
  entryType: 'MANUAL' | 'RAZORPAY' | 'REFUND';
  paymentSource: 'MANUAL' | 'RAZORPAY';
  clientId: string;
  clientName: string;
  scheduleId: string;
  scheduleReference: string;
  installmentId: string;
  installmentReference: string;
  installmentName: string;
  amount: string;
  amountPaise: number;
  amountDisplay: string;
  refundableRemainingPaise: number;
  refundableRemainingDisplay: string;
  currency: string;
  paymentMethod: string;
  status: string;
  razorpayPaymentId: string | null;
  razorpayOrderId: string | null;
  razorpayPaymentLinkId: string | null;
  razorpayRefundId: string | null;
  referenceNumber: string;
  occurredAt: string;
  createdAt: string;
}

export interface GatewayTransactionsResponseDTO {
  context: FinanceAccessContextDTO;
  profile: FinanceProfileDTO;
  razorpayStatus: RazorpayConfigStatusDTO;
  items: UnifiedTransactionItemDTO[];
  totalCount: number;
  page: number;
  pageSize: number;
  summary: {
    onlineCapturedPaise: number;
    onlineCapturedDisplay: string;
    manualVerifiedPaise: number;
    manualVerifiedDisplay: string;
    refundsProcessedPaise: number;
    refundsProcessedDisplay: string;
    failedGatewayCount: number;
  };
}

export interface PaymentRefundDTO {
  id: string;
  workspaceId: string;
  refundReference: string;
  paymentTransactionId: string;
  transactionReference: string;
  razorpayPaymentId: string;
  razorpayRefundId: string | null;
  paymentScheduleId: string;
  scheduleReference: string;
  paymentInstallmentId: string;
  installmentReference: string;
  clientId: string;
  clientName: string;
  amount: string;
  amountPaise: number;
  amountDisplay: string;
  currency: string;
  reason: string;
  status: PaymentRefundStatus;
  rejectionReason: string;
  failureReason: string;
  requestedById: string;
  requestedByName: string;
  approvedById: string | null;
  approvedByName: string | null;
  initiatedById: string | null;
  initiatedByName: string | null;
  canCurrentUserApprove: boolean;
  canCurrentUserInitiate: boolean;
  approvedAt: string | null;
  initiatedAt: string | null;
  processedAt: string | null;
  createdAt: string;
}

export interface RefundsListResponseDTO {
  context: FinanceAccessContextDTO;
  profile: FinanceProfileDTO;
  razorpayStatus: RazorpayConfigStatusDTO;
  items: PaymentRefundDTO[];
  refundableTransactions: Array<{
    id: string;
    internalReference: string;
    razorpayPaymentId: string;
    clientName: string;
    scheduleReference: string;
    installmentReference: string;
    capturedAmountDisplay: string;
    refundableRemainingPaise: number;
    refundableRemainingDisplay: string;
    currency: string;
  }>;
  summary: {
    pendingCount: number;
    approvedCount: number;
    processingCount: number;
    processedCount: number;
    failedOrRejectedCount: number;
  };
}

export interface PaymentReconciliationIssueDTO {
  id: string;
  workspaceId: string;
  issueReference: string;
  issueType: ReconciliationIssueType;
  severity: string;
  status: ReconciliationIssueStatus;
  paymentTransactionId: string | null;
  paymentRefundId: string | null;
  financePaymentLinkId: string | null;
  razorpayPaymentId: string | null;
  razorpayPaymentLinkId: string | null;
  razorpayRefundId: string | null;
  expectedAmountDisplay: string | null;
  actualAmountDisplay: string | null;
  currency: string;
  description: string;
  resolutionNotes: string;
  resolvedByName: string | null;
  detectedAt: string;
  resolvedAt: string | null;
}

export interface ReconciliationResponseDTO {
  context: FinanceAccessContextDTO;
  profile: FinanceProfileDTO;
  razorpayStatus: RazorpayConfigStatusDTO;
  issues: PaymentReconciliationIssueDTO[];
  recentWebhooks: Array<{
    id: string;
    eventId: string;
    eventType: string;
    entityId: string;
    signatureVerified: boolean;
    processingStatus: string;
    failureReason: string;
    receivedAt: string;
    processedAt: string | null;
  }>;
  summary: {
    openCount: number;
    investigatingCount: number;
    resolvedCount: number;
    capturedTransactionsCount: number;
    activeLinksCount: number;
  };
}

export interface MilestoneMappedInstallmentDTO {
  mapId: string;
  installmentId: string;
  installmentReference: string;
  name: string;
  scheduleId: string;
  scheduleReference: string;
  scheduleStatus: PaymentScheduleStatus;
  dueDate: string;
  status: PaymentInstallmentStatus;
  scheduledPaise: number;
  scheduledDisplay: string;
  netPaidPaise: number;
  netPaidDisplay: string;
  manualVerifiedPaise: number;
  gatewayCapturedPaise: number;
  refundedPaise: number;
  remainingPaise: number;
  remainingDisplay: string;
  currency: string;
}

export interface MilestoneReleaseCheckDTO {
  eligibleForRelease: boolean;
  cleared: boolean;
  mappedScheduledPaise: number;
  mappedScheduledDisplay: string;
  mappedNetPaidPaise: number;
  mappedNetPaidDisplay: string;
  mappedRemainingPaise: number;
  mappedRemainingDisplay: string;
  clearancePercent: number;
  blockingReasons: string[];
  conditionsChecklist: Array<{
    key: string;
    label: string;
    passed: boolean;
    detail: string;
  }>;
}

export interface MilestoneReleaseHistoryDTO {
  id: string;
  actionType: string;
  previousReleaseState: string;
  newReleaseState: string;
  previousMilestoneStatus: string;
  newMilestoneStatus: string;
  reason: string;
  paymentSnapshotJson: string;
  actorName: string;
  actorEmail: string;
  createdAt: string;
}

export interface ProjectMilestoneSummaryDTO {
  id: string;
  workspaceId: string;
  milestoneReference: string;
  name: string;
  description: string;
  projectId: string;
  projectCode: string;
  projectName: string;
  projectStatus: string;
  paymentScheduleId: string | null;
  scheduleReference: string | null;
  clientId: string | null;
  clientName: string | null;
  sequenceNumber: number;
  plannedStartDate: string | null;
  plannedCompletionDate: string | null;
  expectedAmount: string;
  expectedAmountDisplay: string;
  clearanceRule: MilestoneClearanceRule;
  requiredMinPercent: string | null;
  requiredMinAmount: string | null;
  currency: string;
  status: MilestoneStatus;
  releaseState: MilestoneReleaseState;
  workCompleted: boolean;
  completionNotes: string;
  evidenceSummary: string;
  mappedInstallmentsCount: number;
  clearance: MilestoneReleaseCheckDTO;
  releasedByName: string | null;
  releasedAt: string | null;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectMilestoneDetailDTO extends ProjectMilestoneSummaryDTO {
  mappedInstallments: MilestoneMappedInstallmentDTO[];
  releaseHistory: MilestoneReleaseHistoryDTO[];
}

export interface MilestonesListResponseDTO {
  context: FinanceAccessContextDTO;
  profile: FinanceProfileDTO;
  items: ProjectMilestoneSummaryDTO[];
  totalCount: number;
  page: number;
  pageSize: number;
  projects: FinanceProjectOptionDTO[];
  schedules: Array<{
    id: string;
    scheduleReference: string;
    clientId: string;
    clientName: string;
    projectId: string | null;
    status: string;
    currency: string;
  }>;
  availableInstallments: Array<{
    id: string;
    installmentReference: string;
    name: string;
    paymentScheduleId: string;
    scheduleReference: string;
    scheduleStatus: string;
    projectId: string | null;
    clientName: string;
    amountDisplay: string;
    remainingDisplay: string;
    dueDate: string;
  }>;
  summary: {
    totalCount: number;
    readyForReleaseCount: number;
    paymentPendingCount: number;
    releasedCount: number;
    onHoldCount: number;
  };
}

export interface ProjectSideMilestoneItemDTO {
  id: string;
  milestoneReference: string;
  sequenceNumber: number;
  name: string;
  status: MilestoneStatus;
  releaseState: MilestoneReleaseState;
  workCompleted: boolean;
  plannedStartDate: string | null;
  plannedCompletionDate: string | null;
  // Populated ONLY when user holds Finance access
  financeSummary?: {
    clearancePercent: number;
    clearanceRule: MilestoneClearanceRule;
    paymentCleared: boolean;
    blockingReasons: string[];
  };
}

export interface ProjectSideMilestonesResponseDTO {
  hasFinanceAccess: boolean;
  items: ProjectSideMilestoneItemDTO[];
}

export interface FinanceOverviewDTO {
  context: FinanceAccessContextDTO;
  profile: FinanceProfileDTO;
  razorpayStatus: RazorpayConfigStatusDTO;
  summaryCards: FinanceSummaryCardDTO[];
  activeFinanceUsersCount: number;
  pendingVerificationCount: number;
  milestoneMetrics: {
    total: number;
    paymentPending: number;
    readyForRelease: number;
    released: number;
    onHold: number;
  };
  collectionMetrics?: {
    totalOutstandingDisplay: string;
    totalOverdueDisplay: string;
    dueTodayCount: number;
    dueNext7DaysCount: number;
    remindersSentCount: number;
    remindersFailedCount: number;
  };
  contractMetrics?: {
    totalContracts: number;
    pendingReviewCount: number;
    activeContractsCount: number;
    activeContractValueDisplay: string;
    mismatchCount: number;
  };
  recentSchedules: PaymentScheduleSummaryDTO[];
  recentEvents: FinanceActivityEventDTO[];
}

export interface FinanceContractTemplateDTO {
  id: string;
  workspaceId: string;
  name: string;
  contractType: ContractType;
  description: string;
  bodyTemplate: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface FinanceContractVersionDTO {
  id: string;
  versionNumber: number;
  titleSnapshot: string;
  contractValue: string;
  contractValueDisplay: string;
  currency: string;
  termsSnapshot: string;
  isApprovedSnapshot: boolean;
  storageProvider: string;
  checksumSha256: string;
  sizeBytes: number;
  driveDocumentId: string | null;
  changeSummary: string;
  createdByName: string;
  approvedByName: string | null;
  createdAt: string;
}

export interface FinanceContractHistoryDTO {
  id: string;
  actionType: ContractHistoryActionType;
  previousStatus: string;
  newStatus: string;
  reason: string;
  actorName: string;
  actorEmail: string;
  createdAt: string;
}

export interface FinanceContractSummaryDTO {
  id: string;
  workspaceId: string;
  contractReference: string;
  title: string;
  contractType: ContractType;
  clientId: string;
  clientName: string;
  clientCode: string;
  projectId: string | null;
  projectCode: string | null;
  projectName: string | null;
  paymentScheduleId: string | null;
  scheduleReference: string | null;
  scheduleStatus: PaymentScheduleStatus | null;
  scheduledDealValueDisplay: string | null;
  scheduledDealValuePaise: number | null;
  hasScheduleMismatch: boolean;
  mismatchDetail: string | null;
  mismatchResolved: boolean;
  mismatchResolutionNotes: string;
  templateId: string | null;
  templateName: string | null;
  contractValue: string;
  contractValuePaise: number;
  contractValueDisplay: string;
  currency: string;
  effectiveDate: string | null;
  expiryDate: string | null;
  description: string;
  status: ContractStatus;
  currentVersionNumber: number;
  driveDocumentId: string | null;
  createdById: string;
  createdByName: string;
  canCurrentUserApprove: boolean;
  approvedByName: string | null;
  approvedAt: string | null;
  rejectionReason: string;
  terminationReason: string;
  createdAt: string;
  updatedAt: string;
}

export interface FinanceContractDetailDTO extends FinanceContractSummaryDTO {
  termsText: string;
  versions: FinanceContractVersionDTO[];
  history: FinanceContractHistoryDTO[];
  linkedMilestones: Array<{
    id: string;
    milestoneReference: string;
    name: string;
    status: MilestoneStatus;
    releaseState: MilestoneReleaseState;
  }>;
}

export interface ContractsListResponseDTO {
  context: FinanceAccessContextDTO;
  profile: FinanceProfileDTO;
  storageStatus: {
    configured: boolean;
    provider: string;
    label: string;
    notice: string;
  };
  items: FinanceContractSummaryDTO[];
  templates: FinanceContractTemplateDTO[];
  clients: FinanceClientOptionDTO[];
  projects: FinanceProjectOptionDTO[];
  schedules: Array<{
    id: string;
    scheduleReference: string;
    clientId: string;
    clientName: string;
    projectId: string | null;
    totalAmountDisplay: string;
    totalAmountPaise: number;
    currency: string;
    status: string;
  }>;
  totalCount: number;
  page: number;
  pageSize: number;
  summary: {
    draftCount: number;
    pendingReviewCount: number;
    activeCount: number;
    activeValueDisplay: string;
    mismatchCount: number;
  };
}

export interface PeriodicReportRowDTO {
  bucketKey: string;
  label: string;
  manualVerifiedPaise: number;
  manualVerifiedDisplay: string;
  gatewayCapturedPaise: number;
  gatewayCapturedDisplay: string;
  grossCollectedPaise: number;
  grossCollectedDisplay: string;
  refundsProcessedPaise: number;
  refundsProcessedDisplay: string;
  netCollectedPaise: number;
  netCollectedDisplay: string;
  receiptCount: number;
}

export interface ClientReportRowDTO {
  clientId: string;
  clientName: string;
  clientCode: string;
  contractValuePaise: number;
  contractValueDisplay: string;
  scheduledValuePaise: number;
  scheduledValueDisplay: string;
  grossCollectedPaise: number;
  grossCollectedDisplay: string;
  refundsProcessedPaise: number;
  refundsProcessedDisplay: string;
  netReceivedPaise: number;
  netReceivedDisplay: string;
  outstandingPaise: number;
  outstandingDisplay: string;
  overduePaise: number;
  overdueDisplay: string;
  overdueInstallmentsCount: number;
}

export interface ProjectReportRowDTO {
  projectId: string;
  projectCode: string;
  projectName: string;
  projectStatus: string;
  contractValuePaise: number;
  contractValueDisplay: string;
  scheduledValuePaise: number;
  scheduledValueDisplay: string;
  netReceivedPaise: number;
  netReceivedDisplay: string;
  outstandingPaise: number;
  outstandingDisplay: string;
  milestonesTotal: number;
  milestonesReleased: number;
  milestonesOnHold: number;
}

export interface ReportLedgerRowDTO {
  id: string;
  reference: string;
  source: 'MANUAL' | 'RAZORPAY' | 'REFUND';
  method: string;
  clientName: string;
  scheduleReference: string;
  installmentReference: string;
  date: string;
  amountPaise: number;
  amountDisplay: string;
  status: string;
}

export interface FinanceReportsResponseDTO {
  context: FinanceAccessContextDTO;
  profile: FinanceProfileDTO;
  appliedFilter: {
    preset: ReportDatePreset;
    fromDate: string;
    toDate: string;
    granularity: ReportPeriodGranularity;
    category: ReportCategory;
    clientId: string;
    projectId: string;
  };
  kpis: {
    totalContractValueDisplay: string;
    totalContractValuePaise: number;
    totalScheduledValueDisplay: string;
    totalScheduledValuePaise: number;
    manualVerifiedDisplay: string;
    manualVerifiedPaise: number;
    gatewayCapturedDisplay: string;
    gatewayCapturedPaise: number;
    grossCollectedDisplay: string;
    grossCollectedPaise: number;
    refundsProcessedDisplay: string;
    refundsProcessedPaise: number;
    netReceivedDisplay: string;
    netReceivedPaise: number;
    outstandingDisplay: string;
    outstandingPaise: number;
    overdueDisplay: string;
    overduePaise: number;
    partiallyPaidDisplay: string;
    partiallyPaidCount: number;
    pendingVerificationDisplay: string;
    pendingVerificationPaise: number;
    pendingVerificationCount: number;
  };
  operations: {
    methodBreakdown: Array<{
      method: string;
      count: number;
      amountPaise: number;
      amountDisplay: string;
    }>;
    reconciliationOpenCount: number;
    reconciliationResolvedCount: number;
    remindersSentCount: number;
    remindersDeliveredCount: number;
    remindersFailedCount: number;
  };
  periodicSeries: PeriodicReportRowDTO[];
  clientReports: ClientReportRowDTO[];
  projectReports: ProjectReportRowDTO[];
  ledgerRows: ReportLedgerRowDTO[];
  totalLedgerCount: number;
  page: number;
  pageSize: number;
  clients: FinanceClientOptionDTO[];
  projects: FinanceProjectOptionDTO[];
}

export interface WhatsAppConfigStatusDTO {
  status: 'NOT_CONFIGURED' | 'CONFIGURATION_REQUIRED' | 'CONFIGURED';
  statusLabel: string;
  isConfigured: boolean;
  hasToken: boolean;
  hasPhoneNumberId: boolean;
  hasBusinessAccountId: boolean;
  hasWebhookVerifyToken: boolean;
  hasAppSecret: boolean;
  phoneNumberIdMasked: string | null;
  missingVars: string[];
  message: string;
}

export interface EmailConfigStatusDTO {
  status: 'NOT_CONFIGURED' | 'CONFIGURATION_REQUIRED' | 'CONFIGURED';
  statusLabel: string;
  provider: string;
  isConfigured: boolean;
  fromAddress: string | null;
  missingVars: string[];
  message: string;
}

export interface ClientCommunicationPreferenceDTO {
  id: string;
  clientId: string;
  clientName: string;
  clientCode: string;
  contactEmail: string;
  phone: string;
  whatsappEnabled: boolean;
  emailEnabled: boolean;
  preferredChannel: ReminderChannelPreference;
  contactValidationStatus: ContactValidationStatus;
  optedOut: boolean;
  optOutReason: string;
  communicationRestrictionReason: string;
  lastReminderSentAt: string | null;
  updatedAt: string;
}

export interface CollectionInstallmentItemDTO {
  installmentId: string;
  installmentReference: string;
  name: string;
  sequenceNumber: number;
  scheduleId: string;
  scheduleReference: string;
  scheduleStatus: PaymentScheduleStatus;
  projectId: string | null;
  projectName: string | null;
  clientId: string;
  clientName: string;
  clientCode: string;
  clientEmail: string;
  clientPhone: string;
  assignedEmployeeId: string | null;
  assignedEmployeeName: string | null;
  dueDate: string;
  daysUntilDue: number;
  daysOverdue: number;
  priority: CollectionPriority;
  effectiveStatus: PaymentInstallmentStatus;
  currency: string;
  scheduledPaise: number;
  scheduledDisplay: string;
  verifiedPaidPaise: number;
  verifiedPaidDisplay: string;
  pendingVerificationPaise: number;
  pendingVerificationDisplay: string;
  outstandingPaise: number;
  outstandingDisplay: string;
  activeDispute: boolean;
  disputeNotes: string;
  optedOut: boolean;
  communicationRestrictionReason: string;
  contactValidationStatus: ContactValidationStatus;
  preferredChannel: ReminderChannelPreference;
  activePaymentLinkId: string | null;
  activePaymentLinkUrl: string | null;
  lastReminderAt: string | null;
  lastReminderStatus: string | null;
  totalRemindersSent: number;
}

export interface ClientOutstandingSummaryDTO {
  clientId: string;
  clientName: string;
  clientCode: string;
  contactEmail: string;
  phone: string;
  currency: string;
  totalOutstandingPaise: number;
  totalOutstandingDisplay: string;
  overduePaise: number;
  overdueDisplay: string;
  openInstallmentsCount: number;
  overdueInstallmentsCount: number;
  optedOut: boolean;
  preferredChannel: ReminderChannelPreference;
}

export interface CollectionsDashboardResponseDTO {
  context: FinanceAccessContextDTO;
  profile: FinanceProfileDTO;
  razorpayStatus: RazorpayConfigStatusDTO;
  whatsappStatus: WhatsAppConfigStatusDTO;
  emailStatus: EmailConfigStatusDTO;
  metrics: {
    totalOutstandingPaise: number;
    totalOutstandingDisplay: string;
    totalOverduePaise: number;
    totalOverdueDisplay: string;
    dueTodayPaise: number;
    dueTodayDisplay: string;
    dueTodayCount: number;
    dueNext7DaysPaise: number;
    dueNext7DaysDisplay: string;
    dueNext7DaysCount: number;
    partiallyPaidCount: number;
    partiallyPaidRemainingDisplay: string;
    pendingVerificationPaise: number;
    pendingVerificationDisplay: string;
    collectedThisMonthPaise: number;
    collectedThisMonthDisplay: string;
    remindersDeliveredCount: number;
    remindersSentCount: number;
    remindersFailedCount: number;
  };
  items: CollectionInstallmentItemDTO[];
  totalCount: number;
  page: number;
  pageSize: number;
  clientSummaries: ClientOutstandingSummaryDTO[];
  clients: FinanceClientOptionDTO[];
  employees: FinanceEmployeeOptionDTO[];
}

export interface FinanceReminderRuleDTO {
  id: string;
  workspaceId: string;
  name: string;
  triggerType: ReminderRuleTriggerType;
  dayOffset: number;
  repeatIntervalDays: number | null;
  maxOccurrences: number;
  channels: CollectionChannelType[];
  isEnabled: boolean;
  whatsappTemplateName: string;
  whatsappTemplateLanguage: string;
  whatsappTemplateApproved: boolean;
  emailSubjectTemplate: string;
  priorityOrder: number;
  updatedAt: string;
}

export interface FinanceReminderJobDTO {
  id: string;
  workspaceId: string;
  jobReference: string;
  clientId: string;
  clientName: string;
  scheduleId: string;
  scheduleReference: string;
  installmentId: string;
  installmentReference: string;
  installmentName: string;
  dueDate: string;
  ruleId: string | null;
  ruleName: string | null;
  triggerKind: string;
  occurrenceKey: string;
  channel: CollectionChannelType;
  status: ReminderJobStatus;
  scheduledFor: string;
  dispatchedAt: string | null;
  deliveredAt: string | null;
  readAt: string | null;
  attemptCount: number;
  maxAttempts: number;
  nextRetryAt: string | null;
  paymentLinkId: string | null;
  paymentLinkUrl: string | null;
  outstandingSnapshotDisplay: string;
  lastError: string;
  skipOrCancelReason: string;
  canRetry: boolean;
  canCancel: boolean;
  latestDelivery: {
    id: string;
    provider: string;
    providerMessageId: string | null;
    status: string;
    templateName: string;
    failureReason: string;
  } | null;
}

export interface FinanceReminderSettingsDTO {
  id: string;
  workspaceId: string;
  isEnabled: boolean;
  timezone: string;
  quietHoursEnabled: boolean;
  quietHoursStart: string;
  quietHoursEnd: string;
  defaultChannels: CollectionChannelType[];
  maxAttemptsPerJob: number;
  retryIntervalMinutes: number;
  attachPaymentLink: boolean;
  defaultWhatsappTemplateName: string;
  defaultWhatsappTemplateLanguage: string;
  whatsappTemplateApprovalStatus: WhatsAppApprovalStatus;
  financeSupportEmail: string;
  financeSupportPhone: string;
  schedulerBatchSize: number;
  lastSchedulerRunAt: string | null;
  lastSchedulerRunStatus: string;
  lastSchedulerRunSummary: string;
  updatedAt: string;
}

export interface RemindersManagementResponseDTO {
  context: FinanceAccessContextDTO;
  profile: FinanceProfileDTO;
  whatsappStatus: WhatsAppConfigStatusDTO;
  emailStatus: EmailConfigStatusDTO;
  razorpayStatus: RazorpayConfigStatusDTO;
  settings: FinanceReminderSettingsDTO;
  rules: FinanceReminderRuleDTO[];
  jobs: FinanceReminderJobDTO[];
  totalJobsCount: number;
  page: number;
  pageSize: number;
}

export interface FinanceCollectionActivityDTO {
  id: string;
  workspaceId: string;
  clientId: string;
  clientName: string;
  scheduleId: string | null;
  scheduleReference: string | null;
  installmentId: string | null;
  installmentReference: string | null;
  reminderJobId: string | null;
  activityType: CollectionActivityType;
  channel: string | null;
  summary: string;
  notes: string;
  assignedEmployeeId: string | null;
  assignedEmployeeName: string | null;
  actorName: string;
  createdAt: string;
}

export interface CollectionActivityResponseDTO {
  context: FinanceAccessContextDTO;
  profile: FinanceProfileDTO;
  items: FinanceCollectionActivityDTO[];
  totalCount: number;
  page: number;
  pageSize: number;
  clients: FinanceClientOptionDTO[];
  employees: FinanceEmployeeOptionDTO[];
}

export interface ReminderSettingsPageResponseDTO {
  context: FinanceAccessContextDTO;
  profile: FinanceProfileDTO;
  settings: FinanceReminderSettingsDTO;
  whatsappStatus: WhatsAppConfigStatusDTO;
  emailStatus: EmailConfigStatusDTO;
  razorpayStatus: RazorpayConfigStatusDTO;
  clientPreferences: ClientCommunicationPreferenceDTO[];
  cronConfiguredHint: string;
}

export interface FinanceAuthorizedMemberDTO {
  id: string;
  userId: string;
  name: string;
  email: string;
  initials: string;
  avatarColor: string;
  systemRole: string;
  departmentName: string;
  userStatus: string;
  financeRole: FinanceRole;
  isActive: boolean;
  grantedByName: string | null;
  grantedAt: string;
  revokedAt: string | null;
  notes: string;
}

export interface FinanceSettingsPayloadDTO {
  context: FinanceAccessContextDTO;
  profile: FinanceProfileDTO;
  razorpayConfigStatus: RazorpayConfigStatusDTO;
  authorizedMembers: FinanceAuthorizedMemberDTO[];
}

export interface WorkspaceUserOptionDTO {
  id: string;
  name: string;
  email: string;
  initials: string;
  avatarColor: string;
  systemRole: string;
  departmentName: string;
  roleTitle: string;
  status: string;
}

export interface FinanceAccessManagementDTO {
  workspaceId: string;
  workspaceName: string;
  records: FinanceAuthorizedMemberDTO[];
  eligibleUsers: WorkspaceUserOptionDTO[];
  recentAuditLogs: FinanceActivityEventDTO[];
  summary: {
    activeCount: number;
    adminCount: number;
    executiveCount: number;
    viewerCount: number;
    revokedCount: number;
  };
}
