import { prisma } from '@/lib/prisma';
import type {
  AnalyticsDataSourceDefinition,
  AnalyticsDataSourceStatus,
  AnalyticsDomainKey,
  AnalyticsPortalPermissionKey,
} from '../types';

/**
 * Authoritative Phase 1 inventory of ArthoVista Business Analytics & MIS domains.
 * Classifies only verified Prisma schema models and existing portal modules without
 * fabricating placeholder tables or future-phase sources.
 */
export const ANALYTICS_DATA_SOURCE_CATALOG: readonly AnalyticsDataSourceDefinition[] =
  [
    {
      domain: 'crm_leads',
      label: 'CRM & Leads',
      status: 'NOT_IMPLEMENTED',
      prismaModels: [],
      relevantFields: [
        'PaymentSchedule.dealReference (unlinked optional string)',
        'PaymentSchedule.crmDealId (unlinked optional string)',
      ],
      relationships: [],
      workspaceOwnershipField: null,
      dateFields: [],
      statusFields: [],
      existingAccessLayers: [],
      missingOrExternal: [
        'No CRM Lead, Opportunity, Pipeline, or Deal Prisma model exists yet.',
        'Conversion funnel metrics, lead aging, and source attribution await a CRM module.',
      ],
    },
    {
      domain: 'clients',
      label: 'Clients & Accounts',
      status: 'AVAILABLE',
      prismaModels: [
        'DriveClient',
        'DriveFolder',
        'DriveDocument',
        'DriveFolderPermission',
        'DriveAccessRequest',
        'DriveActivityLog',
        'DriveSecurityFinding',
      ],
      relevantFields: [
        'DriveClient.id',
        'DriveClient.clientCode',
        'DriveClient.companyName',
        'DriveClient.contactName',
        'DriveClient.status',
        'DriveClient.ownerId',
        'DriveClient.workspaceId',
      ],
      relationships: [
        'DriveClient -> owner (User)',
        'DriveClient -> folders (DriveFolder[])',
        'DriveClient -> documents (DriveDocument[])',
        'DriveClient -> financeContracts (FinanceContract[])',
      ],
      workspaceOwnershipField: 'DriveClient.workspaceId',
      dateFields: ['DriveClient.createdAt', 'DriveClient.updatedAt'],
      statusFields: ['DriveClient.status (ACTIVE / ARCHIVED / INACTIVE)'],
      existingAccessLayers: [
        'features/drive-management/services/*',
        'features/drive-management/actions/*',
      ],
      missingOrExternal: [
        'DriveGoogleIntegration requires Google OAuth credentials for live external Drive sync.',
      ],
      confidentialityGuardrail:
        'Never read DriveGoogleIntegration OAuth access/refresh tokens in analytics.',
    },
    {
      domain: 'finance',
      label: 'Finance, Revenue & Collections',
      status: 'AVAILABLE',
      prismaModels: [
        'FinanceProfile',
        'PaymentSchedule',
        'PaymentInstallment',
        'ManualPaymentRecord',
        'FinancePaymentLink',
        'PaymentTransaction',
        'PaymentRefund',
        'PaymentReconciliationIssue',
        'FinanceContract',
        'PaymentWebhookEvent',
      ],
      relevantFields: [
        'PaymentSchedule.totalAmount',
        'PaymentSchedule.paidAmount',
        'PaymentSchedule.balanceAmount',
        'PaymentSchedule.currency',
        'PaymentSchedule.serviceName',
        'PaymentSchedule.status',
        'PaymentInstallment.dueDate',
        'PaymentInstallment.amount',
        'PaymentInstallment.paidAmount',
        'PaymentInstallment.status',
        'PaymentTransaction.amount',
        'PaymentTransaction.status',
        'PaymentTransaction.paidAt',
      ],
      relationships: [
        'PaymentSchedule -> installments (PaymentInstallment[])',
        'PaymentSchedule -> transactions (PaymentTransaction[])',
        'PaymentSchedule -> contract (FinanceContract)',
        'PaymentSchedule -> milestoneMappings (MilestoneInstallmentMap[])',
      ],
      workspaceOwnershipField:
        'workspaceId across PaymentSchedule, PaymentInstallment, PaymentTransaction, FinanceContract',
      dateFields: [
        'PaymentSchedule.createdAt',
        'PaymentInstallment.dueDate',
        'PaymentTransaction.paidAt',
        'PaymentRefund.refundedAt',
      ],
      statusFields: [
        'PaymentSchedule.status',
        'PaymentInstallment.status',
        'PaymentTransaction.status',
        'FinanceContract.status',
        'PaymentReconciliationIssue.status',
      ],
      existingAccessLayers: [
        'features/finance/actions/*',
        'features/finance/services/*',
        'app/api/finance/*',
      ],
      missingOrExternal: [
        'Razorpay live settlement & webhook ingestion requires RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET / RAZORPAY_WEBHOOK_SECRET.',
      ],
      confidentialityGuardrail:
        'Exclude raw PaymentWebhookEvent payloads and payment worker tokens from MIS DTOs.',
    },
    {
      domain: 'hr',
      label: 'HR & Workforce',
      status: 'AVAILABLE',
      prismaModels: [
        'User',
        'Department',
        'Team',
        'EmployeeOnboardingCase',
        'EmployeeOnboardingTask',
        'OffboardingCase',
        'TrainingCourse',
        'TrainingAssignment',
        'TrainingCertificate',
      ],
      relevantFields: [
        'User.id',
        'User.name',
        'User.status',
        'User.departmentId',
        'User.teamId',
        'User.roleId',
        'User.workspaceId',
        'EmployeeOnboardingCase.status',
        'EmployeeOnboardingCase.startDate',
        'TrainingAssignment.status',
        'TrainingAssignment.dueDate',
      ],
      relationships: [
        'User -> department (Department)',
        'User -> team (Team)',
        'User -> role (Role)',
        'User -> onboardingCase (EmployeeOnboardingCase)',
        'User -> offboardingCase (OffboardingCase)',
        'User -> trainingAssignments (TrainingAssignment[])',
      ],
      workspaceOwnershipField:
        'User.workspaceId, Department.workspaceId, EmployeeOnboardingCase.workspaceId, OffboardingCase.workspaceId',
      dateFields: [
        'User.createdAt',
        'User.lastActive',
        'EmployeeOnboardingCase.startDate',
        'EmployeeOnboardingCase.completedAt',
        'OffboardingCase.lastWorkingDay',
        'TrainingAssignment.completedAt',
      ],
      statusFields: [
        'User.status (ACTIVE / INACTIVE)',
        'EmployeeOnboardingCase.status',
        'OffboardingCase.status',
        'TrainingAssignment.status',
      ],
      existingAccessLayers: [
        'features/hr/actions/*',
        'features/hr/services/*',
        'lib/hr-rbac.ts',
      ],
      missingOrExternal: [
        'No numeric payroll, CTC, or attendance/timesheet Prisma model exists.',
      ],
      confidentialityGuardrail:
        'Strict boundary: EmployeeDocument (SALARY_SLIPS, APPRAISAL_LETTERS, BANK_DETAILS) and OffboardingCase.exitReason require explicit hr.documents.* / hr.offboarding.view permissions; User.passwordHash and Vault/TOTP tables are permanently excluded.',
    },
    {
      domain: 'tasks',
      label: 'Tasks & Execution',
      status: 'AVAILABLE',
      prismaModels: [
        'Project',
        'ProjectMember',
        'Task',
        'TaskComment',
        'TaskHistory',
        'TaskAttachment',
      ],
      relevantFields: [
        'Project.id',
        'Project.name',
        'Project.departmentId',
        'Project.status',
        'Task.id',
        'Task.projectId',
        'Task.assigneeId',
        'Task.reporterId',
        'Task.status',
        'Task.priority',
        'Task.dueDate',
        'Task.completedAt',
      ],
      relationships: [
        'Project -> department (Department)',
        'Project -> owner (User)',
        'Task -> project (Project)',
        'Task -> assignee (User)',
        'Task -> reporter (User)',
      ],
      workspaceOwnershipField:
        'No direct workspaceId column on Project/Task — must isolate via Project.department.workspaceId or owner/assignee User.workspaceId',
      dateFields: [
        'Task.createdAt',
        'Task.dueDate',
        'Task.completedAt',
        'TaskHistory.createdAt',
      ],
      statusFields: ['Project.status', 'Task.status', 'Task.priority'],
      existingAccessLayers: [
        'features/tasks/actions/*',
        'features/projects/actions/*',
        'features/analytics/*',
      ],
      missingOrExternal: [
        'Phase 2 queries joining Task/Project MUST scope through Department/User workspaceId to prevent cross-workspace leakage.',
      ],
    },
    {
      domain: 'service_delivery',
      label: 'Service Delivery & Milestones',
      status: 'PARTIALLY_AVAILABLE',
      prismaModels: [
        'ProjectMilestone',
        'MilestoneInstallmentMap',
        'MilestoneReleaseHistory',
        'Project',
        'Task',
      ],
      relevantFields: [
        'ProjectMilestone.name',
        'ProjectMilestone.status',
        'ProjectMilestone.targetDate',
        'ProjectMilestone.completedAt',
        'DriveFolder.serviceName',
        'PaymentSchedule.serviceName',
      ],
      relationships: [
        'ProjectMilestone -> project (Project)',
        'MilestoneInstallmentMap -> milestone (ProjectMilestone) & installment (PaymentInstallment)',
      ],
      workspaceOwnershipField:
        'ProjectMilestone.workspaceId (Project/Task require Department/User join)',
      dateFields: [
        'ProjectMilestone.targetDate',
        'ProjectMilestone.completedAt',
        'MilestoneReleaseHistory.createdAt',
      ],
      statusFields: ['ProjectMilestone.status'],
      existingAccessLayers: ['features/finance/actions/*', 'features/projects/actions/*'],
      missingOrExternal: [
        'Dedicated ServiceCase, SLA timer, filing checklist, and turnaround target models are not yet implemented.',
      ],
    },
    {
      domain: 'government_schemes',
      label: 'Government Schemes & Compliance',
      status: 'NOT_IMPLEMENTED',
      prismaModels: [],
      relevantFields: [],
      relationships: [],
      workspaceOwnershipField: null,
      dateFields: [],
      statusFields: [],
      existingAccessLayers: [],
      missingOrExternal: [
        'No Government Scheme catalog, eligibility submission, or subsidy tracking models exist.',
      ],
    },
    {
      domain: 'communication',
      label: 'Client Communication & Reminders',
      status: 'PARTIALLY_AVAILABLE',
      prismaModels: [
        'FinanceReminderJob',
        'FinanceReminderDelivery',
        'FinanceReminderRule',
        'FinanceReminderSettings',
        'ClientCommunicationPreference',
        'FinanceCollectionActivity',
        'Notification',
      ],
      relevantFields: [
        'FinanceReminderDelivery.channel (EMAIL / WHATSAPP)',
        'FinanceReminderDelivery.status',
        'FinanceReminderDelivery.sentAt',
        'FinanceReminderDelivery.deliveredAt',
        'FinanceCollectionActivity.type',
        'Notification.type',
      ],
      relationships: [
        'FinanceReminderDelivery -> job (FinanceReminderJob)',
        'FinanceCollectionActivity -> schedule (PaymentSchedule)',
      ],
      workspaceOwnershipField:
        'workspaceId on FinanceReminder* / ClientCommunicationPreference; Notification scopes via userId -> User.workspaceId',
      dateFields: [
        'FinanceReminderDelivery.sentAt',
        'FinanceReminderDelivery.deliveredAt',
        'FinanceReminderDelivery.readAt',
        'Notification.createdAt',
      ],
      statusFields: [
        'FinanceReminderJob.status',
        'FinanceReminderDelivery.status',
      ],
      existingAccessLayers: [
        'features/finance/services/*',
        'app/api/webhooks/whatsapp/*',
      ],
      missingOrExternal: [
        'Live WhatsApp / Resend delivery analytics depend on external provider credentials (WHATSAPP_*, RESEND_API_KEY).',
        'Inbound two-way client message inbox & WhatsApp conversation threads are not modeled yet.',
      ],
    },
    {
      domain: 'telecaller',
      label: 'Telecaller & Call Logs',
      status: 'NOT_IMPLEMENTED',
      prismaModels: [],
      relevantFields: [
        'FinanceCollectionActivity.type = MANUAL_FOLLOWUP (manual finance note only)',
      ],
      relationships: [],
      workspaceOwnershipField: null,
      dateFields: [],
      statusFields: [],
      existingAccessLayers: [],
      missingOrExternal: [
        'No Telecaller call log, CTI webhook, call disposition, or dialer duration models exist.',
      ],
    },
    {
      domain: 'marketing',
      label: 'Marketing & Campaigns',
      status: 'NOT_IMPLEMENTED',
      prismaModels: [],
      relevantFields: [],
      relationships: [],
      workspaceOwnershipField: null,
      dateFields: [],
      statusFields: [],
      existingAccessLayers: [],
      missingOrExternal: [
        'No Campaign, Ad Spend, UTM source, Funnel, or Marketing Attribution Prisma models exist.',
      ],
    },
    {
      domain: 'partners',
      label: 'Partners & Channel Network',
      status: 'NOT_IMPLEMENTED',
      prismaModels: [],
      relevantFields: [],
      relationships: [],
      workspaceOwnershipField: null,
      dateFields: [],
      statusFields: [],
      existingAccessLayers: [],
      missingOrExternal: [
        'No Partner, Referral, Affiliate, or Commission Payout Prisma models exist.',
      ],
    },
  ] as const;

export function filterDataSources(
  sources: readonly AnalyticsDataSourceDefinition[],
  filters: {
    status?: AnalyticsDataSourceStatus | 'ALL';
    domain?: AnalyticsDomainKey | 'ALL';
    search?: string;
  } = {}
): AnalyticsDataSourceDefinition[] {
  const search = filters.search?.trim().toLowerCase() ?? '';
  return sources
    .filter((source) => {
      if (filters.status && filters.status !== 'ALL' && source.status !== filters.status) {
        return false;
      }
      if (filters.domain && filters.domain !== 'ALL' && source.domain !== filters.domain) {
        return false;
      }
      if (search) {
        const haystack = [
          source.label,
          source.domain,
          ...source.prismaModels,
          ...source.missingOrExternal,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(search)) {
          return false;
        }
      }
      return true;
    })
    .map((item) => ({ ...item }));
}

export function summarizeDataSourceStatuses(
  sources: readonly AnalyticsDataSourceDefinition[]
): Record<AnalyticsDataSourceStatus, number> {
  const summary: Record<AnalyticsDataSourceStatus, number> = {
    AVAILABLE: 0,
    PARTIALLY_AVAILABLE: 0,
    NOT_IMPLEMENTED: 0,
    EXTERNAL_INTEGRATION_REQUIRED: 0,
  };
  for (const source of sources) {
    summary[source.status] += 1;
  }
  return summary;
}

/**
 * Attaches safe, non-confidential workspace existence counts strictly for authorized
 * domains where Prisma tables already exist. Never exposes PII, salaries, HR documents,
 * or Zero-Knowledge Vault data.
 */
export async function enrichDataSourcesWithSafeWorkspaceCounts(
  workspaceId: string,
  grantedPermissions: AnalyticsPortalPermissionKey[],
  sources: readonly AnalyticsDataSourceDefinition[]
): Promise<AnalyticsDataSourceDefinition[]> {
  const permSet = new Set(grantedPermissions);
  const canReadFinance =
    permSet.has('analytics.revenue.view') ||
    permSet.has('analytics.collections.view') ||
    permSet.has('analytics.overview.view');
  const canReadClients =
    permSet.has('analytics.service.view') ||
    permSet.has('analytics.operations.view') ||
    permSet.has('analytics.overview.view');
  const canReadEmployees =
    permSet.has('analytics.employee.view') ||
    permSet.has('analytics.operations.view') ||
    permSet.has('analytics.overview.view');
  const canReadTasks =
    permSet.has('analytics.operations.view') ||
    permSet.has('analytics.employee.view') ||
    permSet.has('analytics.overview.view');

  const [clientCount, financeScheduleCount, activeUserCount, projectCount, milestoneCount, reminderJobCount] =
    await Promise.all([
      canReadClients
        ? prisma.driveClient.count({ where: { workspaceId } })
        : Promise.resolve(null),
      canReadFinance
        ? prisma.paymentSchedule.count({ where: { workspaceId } })
        : Promise.resolve(null),
      canReadEmployees
        ? prisma.user.count({
            where: { workspaceId, deletedAt: null, status: 'ACTIVE' },
          })
        : Promise.resolve(null),
      canReadTasks
        ? prisma.project.count({
            where: { department: { workspaceId } },
          })
        : Promise.resolve(null),
      canReadClients || canReadFinance
        ? prisma.projectMilestone.count({ where: { workspaceId } })
        : Promise.resolve(null),
      canReadFinance
        ? prisma.financeReminderJob.count({ where: { workspaceId } })
        : Promise.resolve(null),
    ]);

  const countByDomain: Partial<Record<AnalyticsDomainKey, number | null>> = {
    clients: clientCount,
    finance: financeScheduleCount,
    hr: activeUserCount,
    tasks: projectCount,
    service_delivery: milestoneCount,
    communication: reminderJobCount,
  };

  return sources.map((source) => ({
    ...source,
    liveRecordCount:
      source.domain in countByDomain ? (countByDomain[source.domain] ?? null) : null,
  }));
}
