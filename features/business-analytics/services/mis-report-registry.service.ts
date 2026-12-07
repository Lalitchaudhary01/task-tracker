import type {
  AnalyticsPortalContextDTO,
  MisReportCatalogItemDTO,
  MisReportCategoryKey,
  MisReportKey,
} from '../types';

interface MisCatalogDefinition {
  reportKey: MisReportKey;
  name: string;
  category: MisReportCategoryKey;
  categoryLabel: string;
  description: string;
  dataSource: string;
  requiredPermission: MisReportCatalogItemDTO['requiredPermission'];
  requiresFinanceAccess?: boolean;
  requiresHrAccess?: boolean;
  availability: MisReportCatalogItemDTO['availability'];
  availabilityNote?: string;
  supportedFilters: MisReportCatalogItemDTO['supportedFilters'];
}

const MIS_CATALOG_DEFINITIONS: readonly MisCatalogDefinition[] = [
  // A. Executive Reports
  {
    reportKey: 'EXECUTIVE_BUSINESS_SUMMARY',
    name: 'Executive Business Summary',
    category: 'EXECUTIVE',
    categoryLabel: 'Executive Reports',
    description:
      'Cross-domain executive statement covering clients, revenue booked/collected, active projects, tasks & workforce.',
    dataSource: 'DriveClient + Finance + Project + Task + User',
    requiredPermission: 'analytics.overview.view',
    availability: 'AVAILABLE',
    supportedFilters: {
      dateRange: true,
      comparePreviousPeriod: true,
      department: false,
      client: false,
      project: false,
      employee: false,
      status: false,
    },
  },
  {
    reportKey: 'MONTHLY_BUSINESS_PERFORMANCE',
    name: 'Monthly Business Performance',
    category: 'EXECUTIVE',
    categoryLabel: 'Executive Reports',
    description:
      'Month-by-month revenue booked, gross/net collected, refunds, and client acquisition velocity.',
    dataSource: 'PaymentSchedule + ManualPaymentRecord + PaymentTransaction + DriveClient',
    requiredPermission: 'analytics.overview.view',
    availability: 'AVAILABLE',
    supportedFilters: {
      dateRange: true,
      comparePreviousPeriod: true,
      department: false,
      client: false,
      project: false,
      employee: false,
      status: false,
    },
  },
  {
    reportKey: 'QUARTERLY_BUSINESS_PERFORMANCE',
    name: 'Quarterly Business Performance',
    category: 'EXECUTIVE',
    categoryLabel: 'Executive Reports',
    description:
      'Quarterly breakdown of revenue booked, cash receipts, refunds & net realization.',
    dataSource: 'PaymentSchedule + ManualPaymentRecord + PaymentTransaction + PaymentRefund',
    requiredPermission: 'analytics.overview.view',
    requiresFinanceAccess: true,
    availability: 'AVAILABLE',
    supportedFilters: {
      dateRange: true,
      comparePreviousPeriod: true,
      department: false,
      client: false,
      project: false,
      employee: false,
      status: false,
    },
  },
  {
    reportKey: 'FINANCIAL_YEAR_PERFORMANCE',
    name: 'Financial Year Performance (Apr–Mar)',
    category: 'EXECUTIVE',
    categoryLabel: 'Executive Reports',
    description:
      'Multi-FY summary comparing Indian financial years (April–March) across bookings, collections & refunds.',
    dataSource: 'PaymentSchedule + PaymentTransaction + ManualPaymentRecord + PaymentRefund',
    requiredPermission: 'analytics.overview.view',
    requiresFinanceAccess: true,
    availability: 'AVAILABLE',
    supportedFilters: {
      dateRange: true,
      comparePreviousPeriod: false,
      department: false,
      client: false,
      project: false,
      employee: false,
      status: false,
    },
  },
  {
    reportKey: 'BUSINESS_GROWTH_REPORT',
    name: 'Business Growth Report',
    category: 'EXECUTIVE',
    categoryLabel: 'Executive Reports',
    description:
      'Period-over-period growth delta across booked revenue, net collected cash, and active client base.',
    dataSource: 'DriveClient + Finance Ledgers',
    requiredPermission: 'analytics.overview.view',
    availability: 'AVAILABLE',
    supportedFilters: {
      dateRange: true,
      comparePreviousPeriod: true,
      department: false,
      client: false,
      project: false,
      employee: false,
      status: false,
    },
  },

  // B. Finance Reports
  {
    reportKey: 'REVENUE_SUMMARY',
    name: 'Revenue Summary',
    category: 'FINANCE',
    categoryLabel: 'Finance Reports',
    description:
      'Authoritative statement separating Revenue Booked, Gross Collected, Processed Refunds, Net Cash & Outstanding.',
    dataSource: 'PaymentSchedule + ManualPaymentRecord + PaymentTransaction + PaymentRefund',
    requiredPermission: 'analytics.revenue.view',
    requiresFinanceAccess: true,
    availability: 'AVAILABLE',
    supportedFilters: {
      dateRange: true,
      comparePreviousPeriod: true,
      department: false,
      client: true,
      project: true,
      employee: false,
      status: false,
    },
  },
  {
    reportKey: 'COLLECTIONS_REPORT',
    name: 'Collections Report',
    category: 'FINANCE',
    categoryLabel: 'Finance Reports',
    description:
      'Client-wise scheduled commitments, realized receipts, outstanding balances, and collection statuses.',
    dataSource: 'PaymentInstallment + ManualPaymentRecord + PaymentTransaction',
    requiredPermission: 'analytics.collections.view',
    requiresFinanceAccess: true,
    availability: 'AVAILABLE',
    supportedFilters: {
      dateRange: true,
      comparePreviousPeriod: false,
      department: false,
      client: true,
      project: false,
      employee: false,
      status: true,
    },
  },
  {
    reportKey: 'OUTSTANDING_PAYMENTS',
    name: 'Outstanding Payments Report',
    category: 'FINANCE',
    categoryLabel: 'Finance Reports',
    description:
      'Installment-level receivables showing due dates, remaining balances, days overdue & dispute status.',
    dataSource: 'PaymentInstallment + PaymentSchedule',
    requiredPermission: 'analytics.collections.view',
    requiresFinanceAccess: true,
    availability: 'AVAILABLE',
    supportedFilters: {
      dateRange: true,
      comparePreviousPeriod: false,
      department: false,
      client: true,
      project: false,
      employee: false,
      status: true,
    },
  },
  {
    reportKey: 'PAYMENT_AGEING',
    name: 'Payment Ageing Report',
    category: 'FINANCE',
    categoryLabel: 'Finance Reports',
    description:
      'Receivables bucketed across Not Yet Due, 1–30, 31–60, 61–90 & 90+ overdue days.',
    dataSource: 'PaymentInstallment',
    requiredPermission: 'analytics.collections.view',
    requiresFinanceAccess: true,
    availability: 'AVAILABLE',
    supportedFilters: {
      dateRange: false,
      comparePreviousPeriod: false,
      department: false,
      client: false,
      project: false,
      employee: false,
      status: false,
    },
  },
  {
    reportKey: 'REFUND_REPORT',
    name: 'Refund Report',
    category: 'FINANCE',
    categoryLabel: 'Finance Reports',
    description:
      'Refund register separating Processed deductions from Pending/Rejected refund requests.',
    dataSource: 'PaymentRefund',
    requiredPermission: 'analytics.collections.view',
    requiresFinanceAccess: true,
    availability: 'AVAILABLE',
    supportedFilters: {
      dateRange: true,
      comparePreviousPeriod: false,
      department: false,
      client: true,
      project: false,
      employee: false,
      status: true,
    },
  },
  {
    reportKey: 'CLIENT_REVENUE_CONTRIBUTION',
    name: 'Client Revenue Contribution',
    category: 'FINANCE',
    categoryLabel: 'Finance Reports',
    description:
      'Pareto contribution table ranking clients by period & lifetime booked and collected net revenue.',
    dataSource: 'DriveClient + PaymentSchedule + Verified Cash Receipts',
    requiredPermission: 'analytics.revenue.view',
    requiresFinanceAccess: true,
    availability: 'AVAILABLE',
    supportedFilters: {
      dateRange: true,
      comparePreviousPeriod: false,
      department: false,
      client: true,
      project: false,
      employee: false,
      status: true,
    },
  },

  // C. Sales Reports
  {
    reportKey: 'CLIENT_ACQUISITION',
    name: 'Client Acquisition Report',
    category: 'SALES',
    categoryLabel: 'Sales Reports',
    description:
      'Monthly new active clients vs archived ratio from verified DriveClient records (CRM pipeline unavailable).',
    dataSource: 'DriveClient',
    requiredPermission: 'analytics.sales.view',
    availability: 'PARTIAL',
    availabilityNote:
      'CRM Lead & Sales Pipeline models not implemented; reports client acquisition & revenue only.',
    supportedFilters: {
      dateRange: true,
      comparePreviousPeriod: true,
      department: false,
      client: false,
      project: false,
      employee: false,
      status: false,
    },
  },
  {
    reportKey: 'SALES_CLIENT_REVENUE',
    name: 'Client Revenue Report',
    category: 'SALES',
    categoryLabel: 'Sales Reports',
    description:
      'Client-level booked sales, collected net share %, and active schedule volume.',
    dataSource: 'DriveClient + PaymentSchedule + Finance Receipts',
    requiredPermission: 'analytics.sales.view',
    requiresFinanceAccess: true,
    availability: 'AVAILABLE',
    supportedFilters: {
      dateRange: true,
      comparePreviousPeriod: false,
      department: false,
      client: true,
      project: false,
      employee: false,
      status: true,
    },
  },
  {
    reportKey: 'SALES_PROJECT_REVENUE',
    name: 'Project Revenue Report',
    category: 'SALES',
    categoryLabel: 'Sales Reports',
    description:
      'Project-wise booked value, net realized cash, outstanding & collection rate.',
    dataSource: 'Project + PaymentSchedule + PaymentInstallment',
    requiredPermission: 'analytics.sales.view',
    requiresFinanceAccess: true,
    availability: 'AVAILABLE',
    supportedFilters: {
      dateRange: true,
      comparePreviousPeriod: false,
      department: false,
      client: false,
      project: true,
      employee: false,
      status: true,
    },
  },
  {
    reportKey: 'SALES_PERFORMANCE_SUMMARY',
    name: 'Sales Performance Summary',
    category: 'SALES',
    categoryLabel: 'Sales Reports',
    description:
      'Combined Sales KPIs (clients acquired, average deal value, booked vs collected). CRM leads unavailable.',
    dataSource: 'DriveClient + PaymentSchedule (CRM Lead pipeline unavailable)',
    requiredPermission: 'analytics.sales.view',
    availability: 'PARTIAL',
    availabilityNote:
      'CRM Leads, Deal Stages, and Telecaller call logs are unavailable and excluded.',
    supportedFilters: {
      dateRange: true,
      comparePreviousPeriod: true,
      department: false,
      client: false,
      project: false,
      employee: false,
      status: false,
    },
  },

  // D. HR Reports (strictly non-confidential)
  {
    reportKey: 'EMPLOYEE_HEADCOUNT',
    name: 'Employee Headcount Report',
    category: 'HR',
    categoryLabel: 'HR Reports',
    description:
      'Non-confidential staff directory breakdown (code, role, department, team, status, join date). Excludes PII/salary.',
    dataSource: 'User + Department + Team (Confidential HR excluded)',
    requiredPermission: 'analytics.employee.view',
    availability: 'AVAILABLE',
    supportedFilters: {
      dateRange: true,
      comparePreviousPeriod: false,
      department: true,
      client: false,
      project: false,
      employee: true,
      status: true,
    },
  },
  {
    reportKey: 'DEPARTMENT_HEADCOUNT',
    name: 'Department-wise Headcount',
    category: 'HR',
    categoryLabel: 'HR Reports',
    description:
      'Active headcount distribution and workload balance across workspace departments.',
    dataSource: 'Department + User',
    requiredPermission: 'analytics.employee.view',
    availability: 'AVAILABLE',
    supportedFilters: {
      dateRange: true,
      comparePreviousPeriod: false,
      department: true,
      client: false,
      project: false,
      employee: false,
      status: false,
    },
  },
  {
    reportKey: 'EMPLOYEE_PRODUCTIVITY',
    name: 'Employee Productivity Report',
    category: 'HR',
    categoryLabel: 'HR Reports',
    description:
      'Task execution cohort metrics (assigned, completed, pending, overdue, on-time %, Task Productivity Indicator).',
    dataSource: 'User + Task + TaskHistory',
    requiredPermission: 'analytics.employee.view',
    availability: 'AVAILABLE',
    supportedFilters: {
      dateRange: true,
      comparePreviousPeriod: false,
      department: true,
      client: false,
      project: false,
      employee: true,
      status: true,
    },
  },
  {
    reportKey: 'HR_DEPARTMENT_PERFORMANCE',
    name: 'Department Performance Report',
    category: 'HR',
    categoryLabel: 'HR Reports',
    description:
      'Department completion efficiency, backlog count, overdue tasks & average load per staff.',
    dataSource: 'Department + Task',
    requiredPermission: 'analytics.employee.view',
    availability: 'AVAILABLE',
    supportedFilters: {
      dateRange: true,
      comparePreviousPeriod: false,
      department: true,
      client: false,
      project: false,
      employee: false,
      status: false,
    },
  },
  {
    reportKey: 'ONBOARDING_OFFBOARDING_SUMMARY',
    name: 'Onboarding & Offboarding Summary',
    category: 'HR',
    categoryLabel: 'HR Reports',
    description:
      'Workflow status summary counts for EmployeeOnboarding & OffboardingCase (requires HR access; exit reasons excluded).',
    dataSource: 'EmployeeOnboarding + OffboardingCase (status counts only)',
    requiredPermission: 'analytics.employee.view',
    requiresHrAccess: true,
    availability: 'AVAILABLE',
    availabilityNote:
      'Exit reasons, remarks, and confidential HR documents are permanently excluded.',
    supportedFilters: {
      dateRange: false,
      comparePreviousPeriod: false,
      department: false,
      client: false,
      project: false,
      employee: false,
      status: true,
    },
  },

  // E. Operations Reports
  {
    reportKey: 'PROJECT_DELIVERY',
    name: 'Project Delivery Report',
    category: 'OPERATIONS',
    categoryLabel: 'Operations Reports',
    description:
      'Project-wise milestone completion, task completion, deadlines & reliable delay status.',
    dataSource: 'Project + ProjectMilestone + Task',
    requiredPermission: 'analytics.service.view',
    availability: 'AVAILABLE',
    supportedFilters: {
      dateRange: true,
      comparePreviousPeriod: false,
      department: true,
      client: true,
      project: true,
      employee: false,
      status: true,
    },
  },
  {
    reportKey: 'MILESTONE_REPORT',
    name: 'Milestone Report',
    category: 'OPERATIONS',
    categoryLabel: 'Operations Reports',
    description:
      'Deliverable schedule, completion timestamps, release states & overdue delay duration.',
    dataSource: 'ProjectMilestone',
    requiredPermission: 'analytics.service.view',
    availability: 'AVAILABLE',
    supportedFilters: {
      dateRange: true,
      comparePreviousPeriod: false,
      department: true,
      client: true,
      project: true,
      employee: false,
      status: true,
    },
  },
  {
    reportKey: 'TASK_PERFORMANCE',
    name: 'Task Performance Report',
    category: 'OPERATIONS',
    categoryLabel: 'Operations Reports',
    description:
      'Project-wise task cohort throughput, pending/overdue ratios, and completion efficiency.',
    dataSource: 'Task + Project',
    requiredPermission: 'analytics.operations.view',
    availability: 'AVAILABLE',
    supportedFilters: {
      dateRange: true,
      comparePreviousPeriod: true,
      department: true,
      client: false,
      project: true,
      employee: false,
      status: true,
    },
  },
  {
    reportKey: 'OVERDUE_WORK',
    name: 'Overdue Work Report',
    category: 'OPERATIONS',
    categoryLabel: 'Operations Reports',
    description:
      'Consolidated register of delayed projects, overdue milestones, and overdue task backlogs.',
    dataSource: 'Project + ProjectMilestone + Task',
    requiredPermission: 'analytics.operations.view',
    availability: 'AVAILABLE',
    supportedFilters: {
      dateRange: true,
      comparePreviousPeriod: false,
      department: true,
      client: false,
      project: true,
      employee: false,
      status: false,
    },
  },
  {
    reportKey: 'DEPARTMENT_OPERATIONS',
    name: 'Department Operations Report',
    category: 'OPERATIONS',
    categoryLabel: 'Operations Reports',
    description:
      'Cross-department capacity load, completed vs pending balance, and average load per staff.',
    dataSource: 'Department + Task + User',
    requiredPermission: 'analytics.operations.view',
    availability: 'AVAILABLE',
    supportedFilters: {
      dateRange: true,
      comparePreviousPeriod: false,
      department: true,
      client: false,
      project: false,
      employee: false,
      status: false,
    },
  },
  {
    reportKey: 'OPERATIONAL_ACTIVITY_SUMMARY',
    name: 'Operational Activity Summary',
    category: 'OPERATIONS',
    categoryLabel: 'Operations Reports',
    description:
      'Chronological summary of real TaskHistory, MilestoneReleaseHistory, and safe DriveActivityLog updates.',
    dataSource: 'TaskHistory + MilestoneReleaseHistory + DriveActivityLog',
    requiredPermission: 'analytics.operations.view',
    availability: 'AVAILABLE',
    supportedFilters: {
      dateRange: true,
      comparePreviousPeriod: false,
      department: true,
      client: false,
      project: true,
      employee: false,
      status: false,
    },
  },

  // F. Marketing & Partner Reports
  {
    reportKey: 'MARKETING_READINESS',
    name: 'Marketing & Integration Readiness',
    category: 'MARKETING_PARTNER',
    categoryLabel: 'Marketing & Partner Reports',
    description:
      'Integration readiness matrix for Meta Ads, Google Ads, GA4, WhatsApp & Email. Campaign tables unimplemented.',
    dataSource: 'External Integration Config (MarketingCampaign unavailable)',
    requiredPermission: 'analytics.marketing.view',
    availability: 'UNAVAILABLE',
    availabilityNote:
      'Not Available — Marketing campaign & ad spend data sources not implemented.',
    supportedFilters: {
      dateRange: true,
      comparePreviousPeriod: false,
      department: false,
      client: false,
      project: false,
      employee: false,
      status: false,
    },
  },
  {
    reportKey: 'PARTNER_READINESS',
    name: 'Partner Network Readiness',
    category: 'MARKETING_PARTNER',
    categoryLabel: 'Marketing & Partner Reports',
    description:
      'Schema readiness specification for Partner, PartnerReferral, and PartnerCommission reporting.',
    dataSource: 'None (Partner models unimplemented)',
    requiredPermission: 'analytics.partner.view',
    availability: 'UNAVAILABLE',
    availabilityNote:
      'Not Available — Partner Management data source not implemented.',
    supportedFilters: {
      dateRange: true,
      comparePreviousPeriod: false,
      department: false,
      client: false,
      project: false,
      employee: false,
      status: false,
    },
  },
];

export function findMisCatalogDefinition(
  reportKey: MisReportKey
): MisCatalogDefinition | null {
  return (
    MIS_CATALOG_DEFINITIONS.find((d) => d.reportKey === reportKey) ?? null
  );
}

export function getAuthorizedMisReportCatalog(params: {
  context: AnalyticsPortalContextDTO;
  hasFinancePortalAccess: boolean;
  hasHrPortalAccess: boolean;
}): MisReportCatalogItemDTO[] {
  const { context, hasFinancePortalAccess, hasHrPortalAccess } = params;
  const permSet = new Set(context.grantedPermissions);

  return MIS_CATALOG_DEFINITIONS.map((def) => {
    const hasSectionPerm =
      context.isMainAdmin || permSet.has(def.requiredPermission);
    const passesFinance = !def.requiresFinanceAccess || hasFinancePortalAccess;
    const passesHr = !def.requiresHrAccess || hasHrPortalAccess;

    return {
      ...def,
      authorized: Boolean(hasSectionPerm && passesFinance && passesHr),
    };
  });
}
