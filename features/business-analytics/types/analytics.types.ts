import type { PermissionKey, UserRole } from '@/types';

export type AnalyticsPortalPermissionKey = Extract<
  PermissionKey,
  | 'analytics.portal.view'
  | 'analytics.overview.view'
  | 'analytics.revenue.view'
  | 'analytics.sales.view'
  | 'analytics.marketing.view'
  | 'analytics.employee.view'
  | 'analytics.service.view'
  | 'analytics.collections.view'
  | 'analytics.operations.view'
  | 'analytics.partner.view'
  | 'analytics.reports.view'
  | 'analytics.reports.export'
  | 'analytics.reports.manage'
  | 'analytics.schedules.view'
  | 'analytics.schedules.manage'
  | 'analytics.schedules.execute'
  | 'analytics.goals.manage'
  | 'analytics.settings.manage'
>;

export type AnalyticsRouteGroup = 'CORE' | 'DOMAINS' | 'MIS_GOVERNANCE';

export type AnalyticsDataSourceStatus =
  | 'AVAILABLE'
  | 'PARTIALLY_AVAILABLE'
  | 'NOT_IMPLEMENTED'
  | 'EXTERNAL_INTEGRATION_REQUIRED';

export type AnalyticsDomainKey =
  | 'crm_leads'
  | 'clients'
  | 'finance'
  | 'hr'
  | 'tasks'
  | 'service_delivery'
  | 'government_schemes'
  | 'communication'
  | 'telecaller'
  | 'marketing'
  | 'partners';

export type AnalyticsDateRangePreset =
  | 'LAST_7_DAYS'
  | 'LAST_30_DAYS'
  | 'THIS_MONTH'
  | 'LAST_MONTH'
  | 'THIS_QUARTER'
  | 'THIS_FY'
  | 'CUSTOM';

export interface AnalyticsDateRange {
  preset: AnalyticsDateRangePreset;
  startDate: string; // ISO YYYY-MM-DD
  endDate: string; // ISO YYYY-MM-DD
  timezone: string;
  comparePreviousPeriod: boolean;
  previousStartDate?: string;
  previousEndDate?: string;
}

export interface AnalyticsFilter {
  workspaceId: string;
  dateRange: AnalyticsDateRange;
  departmentIds?: string[];
  teamIds?: string[];
  clientIds?: string[];
  ownerIds?: string[];
  statuses?: string[];
  serviceCategories?: string[];
  search?: string;
}

export interface AnalyticsComparison {
  currentValue: number;
  previousValue: number | null;
  deltaAbsolute: number | null;
  deltaPercent: number | null;
  trend: 'UP' | 'DOWN' | 'FLAT';
  isPositive: boolean | null;
}

export interface AnalyticsMetric {
  id: string;
  label: string;
  value: number | null;
  unit: 'COUNT' | 'CURRENCY' | 'PERCENT' | 'HOURS' | 'DAYS' | 'BYTES' | 'NONE';
  formattedValue: string;
  comparison?: AnalyticsComparison | null;
  sourceStatus: AnalyticsDataSourceStatus;
  note?: string;
}

export interface AnalyticsSummary {
  domain: AnalyticsDomainKey | 'overview';
  scopeLabel: string;
  periodLabel: string;
  sourceStatus: AnalyticsDataSourceStatus;
  metrics: AnalyticsMetric[];
  warnings: string[];
  generatedAt: string;
}

export interface AnalyticsRouteItem {
  key: string;
  label: string;
  href: string;
  group: AnalyticsRouteGroup;
  requiredPermission: AnalyticsPortalPermissionKey;
  domainKey?: AnalyticsDomainKey;
  description: string;
}

export interface AnalyticsConfidentialBoundaries {
  canReadSalaryDocuments: boolean;
  canReadOffboardingReasons: boolean;
  canReadVaultSecrets: false; // Always false: Zero-Knowledge Vault is strictly excluded from Analytics
  canExportReports: boolean;
}

export interface AnalyticsPortalContextDTO {
  userId: string;
  userName: string;
  userEmail: string;
  userInitials: string;
  avatarColor: string;
  workspaceId: string;
  workspaceName: string;
  systemRole: UserRole;
  roleTitle: string;
  isMainAdmin: boolean;
  grantedPermissions: AnalyticsPortalPermissionKey[];
  confidentialBoundaries: AnalyticsConfidentialBoundaries;
}

export type AnalyticsPortalAccessContextDTO = AnalyticsPortalContextDTO;

export interface AnalyticsRoleTemplateSpec {
  id: string;
  roleName: string;
  audience: string;
  summary: string;
  recommendedPermissions: AnalyticsPortalPermissionKey[];
  restrictedNote?: string;
}

export interface AnalyticsDataSourceDefinition {
  domain: AnalyticsDomainKey;
  label: string;
  status: AnalyticsDataSourceStatus;
  prismaModels: string[];
  relevantFields: string[];
  relationships: string[];
  workspaceOwnershipField: string | null;
  dateFields: string[];
  statusFields: string[];
  existingAccessLayers: string[];
  missingOrExternal: string[];
  confidentialityGuardrail?: string;
  liveRecordCount?: number | null;
}

export interface AnalyticsWorkspaceReadinessDTO {
  workspaceId: string;
  workspaceName: string;
  defaultCurrency: string;
  timezone: string;
  fiscalYearStartMonth: number;
  statusCounts: Record<AnalyticsDataSourceStatus, number>;
  authorizedRouteCount: number;
  totalRouteCount: number;
  checkedAt: string;
}

export interface AnalyticsOverviewFoundationDTO {
  readiness: AnalyticsWorkspaceReadinessDTO;
  sources: AnalyticsDataSourceDefinition[];
  roleTemplates: AnalyticsRoleTemplateSpec[];
}

export interface AnalyticsSettingsFoundationDTO {
  workspaceId: string;
  workspaceName: string;
  defaultCurrency: string;
  timezone: string;
  fiscalYearStartMonth: number;
  razorpayConfigured: boolean;
  whatsappConfigured: boolean;
  emailConfigured: boolean;
  googleDriveConfigured: boolean;
  sources: AnalyticsDataSourceDefinition[];
  roleTemplates: AnalyticsRoleTemplateSpec[];
  confidentialGuardrails: Array<{
    area: string;
    rule: string;
    requiredExplicitPermission: string;
  }>;
}

// ==========================================
// PHASE 2 — EXECUTIVE OVERVIEW DASHBOARD DTOs
// ==========================================

export type ExecutiveKpiId =
  | 'total_clients'
  | 'new_clients'
  | 'revenue_booked'
  | 'revenue_collected'
  | 'outstanding_payments'
  | 'collection_rate'
  | 'active_projects'
  | 'completed_projects'
  | 'pending_tasks'
  | 'overdue_tasks'
  | 'active_employees'
  | 'avg_revenue_per_client';

export interface ExecutiveKpiCardDTO {
  id: ExecutiveKpiId;
  label: string;
  value: number | null;
  unit: 'COUNT' | 'CURRENCY' | 'PERCENT';
  formattedValue: string;
  comparison: AnalyticsComparison | null;
  previousFormattedValue: string | null;
  description: string;
  sourceLabel: string;
  status: 'AVAILABLE' | 'UNAVAILABLE' | 'RESTRICTED';
  href: string | null;
  statusNote?: string;
}

export interface ExecutiveKpiSummaryDTO {
  dateRange: AnalyticsDateRange;
  currency: string;
  generatedAt: string;
  cards: ExecutiveKpiCardDTO[];
}

export interface RevenueTrendPointDTO {
  monthKey: string; // YYYY-MM
  monthLabel: string; // e.g. Nov 2026
  bookedPaise: number;
  collectedNetPaise: number;
  collectedGrossPaise: number;
  refundsProcessedPaise: number;
  manualVerifiedPaise: number;
  gatewayCapturedPaise: number;
}

export interface RevenueTrendDTO {
  dateRange: AnalyticsDateRange;
  currency: string;
  generatedAt: string;
  totals: {
    bookedPaise: number;
    collectedNetPaise: number;
    collectedGrossPaise: number;
    refundsProcessedPaise: number;
    outstandingPaise: number;
  };
  collectionStatusBreakdown: StatusDistributionItemDTO[];
  points: RevenueTrendPointDTO[];
}

export interface StatusDistributionItemDTO {
  key: string;
  label: string;
  count: number;
  amountPaise?: number;
  percent: number;
  tone: 'indigo' | 'emerald' | 'amber' | 'rose' | 'slate';
}

export interface ClientAcquisitionPointDTO {
  monthKey: string; // YYYY-MM
  monthLabel: string;
  newClients: number;
  cumulativeActiveClients: number;
}

export interface ClientOverviewDTO {
  dateRange: AnalyticsDateRange;
  generatedAt: string;
  totalActiveClients: number;
  archivedClients: number;
  newClientsInPeriod: number;
  acquisitionTrend: ClientAcquisitionPointDTO[];
}

export interface ProjectTaskOverviewDTO {
  dateRange: AnalyticsDateRange;
  generatedAt: string;
  projects: {
    total: number;
    active: number;
    planning: number;
    onHold: number;
    completed: number;
    distribution: StatusDistributionItemDTO[];
  };
  tasks: {
    total: number;
    pending: number;
    overdue: number;
    completedInPeriod: number;
    completedTotal: number;
    completionRatePercent: number | null;
    distribution: StatusDistributionItemDTO[];
  };
  milestones: {
    total: number;
    delayed: number;
    completed: number;
    blocked: number;
  };
}

export interface DepartmentHeadcountItemDTO {
  departmentId: string;
  departmentName: string;
  activeCount: number;
  percent: number;
}

export interface EmployeeOverviewDTO {
  generatedAt: string;
  totalActiveEmployees: number;
  totalInactiveEmployees: number;
  onboardingInProgressCount: number;
  activeOffboardingCount: number;
  byDepartment: DepartmentHeadcountItemDTO[];
}

export type OperationalAlertSeverity = 'HIGH' | 'MEDIUM' | 'INFO';

export type OperationalAlertCategory =
  | 'OVERDUE_TASKS'
  | 'PENDING_PAYMENTS'
  | 'UPCOMING_DUES'
  | 'DELAYED_MILESTONES'
  | 'INTEGRATION_GAPS';

export interface OperationalAlertDTO {
  id: string;
  category: OperationalAlertCategory;
  severity: OperationalAlertSeverity;
  title: string;
  description: string;
  count: number;
  amountDisplay?: string;
  href: string | null;
  actionLabel: string | null;
}

export interface OperationalAlertsDTO {
  generatedAt: string;
  alerts: OperationalAlertDTO[];
}

export interface ExecutiveDashboardBundleDTO {
  kpis: ExecutiveKpiSummaryDTO;
  revenueTrend: RevenueTrendDTO | null;
  clientOverview: ClientOverviewDTO | null;
  projectTaskOverview: ProjectTaskOverviewDTO | null;
  employeeOverview: EmployeeOverviewDTO | null;
  alerts: OperationalAlertsDTO;
  readiness: AnalyticsOverviewFoundationDTO;
}

// ==========================================
// PHASE 3 — REVENUE & COLLECTIONS ANALYTICS DTOs
// ==========================================

export type RevenueTrendGranularity = 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'QUARTERLY';

export type RevenueCollectionsExportDataset =
  | 'REVENUE_SUMMARY'
  | 'REVENUE_TRENDS'
  | 'OUTSTANDING_PAYMENTS'
  | 'PAYMENT_AGEING'
  | 'CLIENT_COLLECTIONS'
  | 'REFUND_REPORT';

export interface Phase3KpiCardDTO {
  id: string;
  label: string;
  value: number | null;
  unit: 'COUNT' | 'CURRENCY' | 'PERCENT';
  formattedValue: string;
  comparison: AnalyticsComparison | null;
  previousFormattedValue: string | null;
  description: string;
  status: 'AVAILABLE' | 'UNAVAILABLE';
  statusNote?: string;
}

export interface RevenueBucketPointDTO {
  bucketKey: string;
  label: string;
  bookedPaise: number;
  collectedGrossPaise: number;
  refundsProcessedPaise: number;
  collectedNetPaise: number;
  manualVerifiedPaise: number;
  gatewayCapturedPaise: number;
}

export interface FinancialYearComparisonPointDTO {
  monthIndex: number; // 1..12 (4=Apr .. 3=Mar)
  monthShortLabel: string;
  currentFyBookedPaise: number;
  currentFyNetCollectedPaise: number;
  previousFyBookedPaise: number;
  previousFyNetCollectedPaise: number;
}

export interface ClientRevenueRowDTO {
  clientId: string;
  clientName: string;
  clientCode: string;
  scheduleCount: number;
  bookedPaise: number;
  collectedNetPaise: number;
  outstandingPaise: number;
  overduePaise: number;
  collectionRatePercent: number | null;
  drilldownHref: string | null;
}

export interface ProjectRevenueRowDTO {
  projectId: string;
  projectCode: string;
  projectName: string;
  projectStatus: string;
  bookedPaise: number;
  collectedNetPaise: number;
  outstandingPaise: number;
  overduePaise: number;
  collectionRatePercent: number | null;
  drilldownHref: string | null;
}

export interface ServiceCategoryBreakdownDTO {
  serviceName: string;
  scheduleCount: number;
  bookedPaise: number;
  percentOfBooked: number;
}

export interface PaymentMethodBreakdownDTO {
  source: 'MANUAL' | 'RAZORPAY';
  method: string;
  label: string;
  count: number;
  amountPaise: number;
  percent: number;
}

export interface PaymentChannelStatusSummaryDTO {
  manualVerifiedCount: number;
  manualVerifiedPaise: number;
  manualPendingCount: number;
  manualPendingPaise: number;
  manualRejectedCount: number;
  manualRejectedPaise: number;
  gatewayCapturedCount: number;
  gatewayCapturedPaise: number;
  gatewayFailedCount: number;
  gatewayFailedPaise: number;
  gatewayAuthorizedCount: number;
  gatewayAuthorizedPaise: number;
}

export interface RefundStatusSummaryDTO {
  processedCount: number;
  processedPaise: number;
  pendingCount: number;
  pendingPaise: number;
  rejectedOrFailedCount: number;
  rejectedOrFailedPaise: number;
  totalRequests: number;
}

export interface FiscalYearTotalRowDTO {
  fyLabel: string;
  bookedPaise: number;
  collectedNetPaise: number;
  refundsProcessedPaise: number;
}

export interface RevenueForecastHorizonDTO {
  available: boolean;
  reasonIfUnavailable?: string;
  methodologyNote: string;
  next30DaysScheduledPaise: number;
  next60DaysScheduledPaise: number;
  next90DaysScheduledPaise: number;
  totalUpcomingScheduledPaise: number;
}

export interface RevenueAnalyticsDTO {
  dateRange: AnalyticsDateRange;
  granularity: RevenueTrendGranularity;
  currency: string;
  generatedAt: string;
  hasFinancePortalAccess: boolean;
  canExportReports: boolean;
  kpis: Phase3KpiCardDTO[];
  trendPoints: RevenueBucketPointDTO[];
  fyComparison: {
    currentFyLabel: string;
    previousFyLabel: string;
    points: FinancialYearComparisonPointDTO[];
    currentFyTotals: { bookedPaise: number; netCollectedPaise: number };
    previousFyTotals: { bookedPaise: number; netCollectedPaise: number };
  };
  byClient: ClientRevenueRowDTO[];
  byProject: ProjectRevenueRowDTO[];
  byServiceCategory: ServiceCategoryBreakdownDTO[];
  byPaymentMethod: PaymentMethodBreakdownDTO[];
  channelStatuses: PaymentChannelStatusSummaryDTO;
  refundSummary: RefundStatusSummaryDTO;
  byFiscalYear: FiscalYearTotalRowDTO[];
  forecast: RevenueForecastHorizonDTO;
}

export type AgeingBucketKey =
  | 'NOT_YET_DUE'
  | 'DAYS_1_30'
  | 'DAYS_31_60'
  | 'DAYS_61_90'
  | 'DAYS_90_PLUS';

export interface PaymentAgeingBucketDTO {
  bucket: AgeingBucketKey;
  label: string;
  installmentCount: number;
  amountPaise: number;
  percentOfOutstanding: number;
  tone: 'indigo' | 'emerald' | 'amber' | 'rose';
}

export interface InstallmentDueRowDTO {
  installmentId: string;
  installmentReference: string;
  scheduleReference: string;
  clientId: string;
  clientName: string;
  clientCode: string;
  projectName: string | null;
  dueDate: string;
  daysOverdue: number; // >0 overdue, <=0 upcoming/not due
  scheduledPaise: number;
  netPaidPaise: number;
  remainingPaise: number;
  effectiveStatus: string;
  activeDispute: boolean;
  drilldownHref: string | null;
}

export interface ClientCollectionRowDTO {
  clientId: string;
  clientName: string;
  clientCode: string;
  projectNames: string[];
  totalScheduledPaise: number;
  collectedNetPaise: number;
  outstandingPaise: number;
  overduePaise: number;
  nextDueDate: string | null;
  collectionRatePercent: number | null;
  collectionStatus: 'SETTLED' | 'OVERDUE' | 'UPCOMING' | 'NO_SCHEDULES';
  drilldownHref: string | null;
}

export interface RefundAnalyticsRowDTO {
  refundId: string;
  refundReference: string;
  clientName: string;
  scheduleReference: string;
  amountPaise: number;
  status: string;
  reason: string;
  requestedDate: string;
  processedDate: string | null;
  drilldownHref: string | null;
}

export interface CollectionsAnalyticsDTO {
  dateRange: AnalyticsDateRange;
  currency: string;
  generatedAt: string;
  todayIso: string;
  hasFinancePortalAccess: boolean;
  canExportReports: boolean;
  kpis: Phase3KpiCardDTO[];
  ageingBuckets: PaymentAgeingBucketDTO[];
  monthlyCollectionTrend: RevenueBucketPointDTO[];
  collectionStatusDistribution: StatusDistributionItemDTO[];
  byClient: ClientCollectionRowDTO[];
  byProject: ProjectRevenueRowDTO[];
  overdueInstallments: InstallmentDueRowDTO[];
  upcomingInstallments: InstallmentDueRowDTO[];
  channelStatuses: PaymentChannelStatusSummaryDTO;
  refundSummary: RefundStatusSummaryDTO;
  recentRefunds: RefundAnalyticsRowDTO[];
}

// ==========================================
// PHASE 4 — SALES & EMPLOYEE ANALYTICS DTOs
// ==========================================

export type Phase4ExportDataset =
  | 'SALES_SUMMARY'
  | 'CLIENT_REVENUE_CONTRIBUTION'
  | 'PROJECT_REVENUE'
  | 'EMPLOYEE_PRODUCTIVITY'
  | 'DEPARTMENT_PERFORMANCE';

export interface SalesClientContributionRowDTO {
  clientId: string;
  clientName: string;
  clientCode: string;
  clientStatus: string;
  industry: string;
  scheduleCount: number;
  bookedInPeriodPaise: number;
  collectedNetInPeriodPaise: number;
  lifetimeBookedPaise: number;
  lifetimeCollectedNetPaise: number;
  outstandingPaise: number;
  bookedSharePercent: number;
  collectedSharePercent: number;
  drilldownHref: string | null;
}

export interface SalesMonthlyTrendPointDTO {
  monthKey: string;
  monthLabel: string;
  newClients: number;
  cumulativeActiveClients: number;
  bookedPaise: number;
  collectedNetPaise: number;
}

export interface SalesAnalyticsDTO {
  dateRange: AnalyticsDateRange;
  currency: string;
  generatedAt: string;
  hasFinancePortalAccess: boolean;
  hasDriveClientsAccess: boolean;
  canExportReports: boolean;
  kpis: Phase3KpiCardDTO[];
  clientStatusBreakdown: {
    activeCount: number;
    archivedCount: number;
    totalCount: number;
    activePercent: number;
  };
  monthlyTrend: SalesMonthlyTrendPointDTO[];
  clientContributions: SalesClientContributionRowDTO[];
  projectPerformance: ProjectRevenueRowDTO[];
  unavailableModules: Array<{
    module: string;
    reason: string;
    missingCapabilities: string[];
  }>;
}

export interface EmployeeFilterOptionDTO {
  id: string;
  name: string;
  departmentId?: string;
}

export interface EmployeeProductivityRowDTO {
  employeeId: string;
  name: string;
  employeeCode: string | null;
  roleTitle: string;
  departmentId: string;
  departmentName: string;
  teamId: string | null;
  teamName: string | null;
  employmentType: string;
  status: string;
  assignedTasks: number;
  completedTasks: number;
  pendingTasks: number;
  overdueTasks: number;
  completionRatePercent: number | null;
  onTimeCompletionRatePercent: number | null;
  avgCompletionDays: number | null;
  projectCount: number;
  lastTaskActivityIso: string | null;
  taskProductivityIndicator: number | null;
  hrProfileHref: string | null;
}

export interface DepartmentPerformanceRowDTO {
  departmentId: string;
  departmentName: string;
  activeEmployees: number;
  totalTasks: number;
  completedTasks: number;
  pendingTasks: number;
  overdueTasks: number;
  completionRatePercent: number | null;
  avgTasksPerActiveEmployee: number | null;
}

export interface TeamHeadcountRowDTO {
  teamId: string;
  teamName: string;
  departmentId: string;
  departmentName: string;
  activeMembers: number;
  assignedTasks: number;
  completedTasks: number;
}

export interface EmployeeAnalyticsDTO {
  dateRange: AnalyticsDateRange;
  generatedAt: string;
  todayIso: string;
  hasHrPortalAccess: boolean;
  canExportReports: boolean;
  appliedFilters: {
    departmentId: string | null;
    teamId: string | null;
  };
  overview: {
    totalActiveEmployees: number;
    totalInactiveEmployees: number;
    newEmployeesInPeriod: number;
    statusDistribution: StatusDistributionItemDTO[];
    departmentHeadcount: DepartmentHeadcountItemDTO[];
    teamHeadcount: TeamHeadcountRowDTO[];
  };
  kpis: Phase3KpiCardDTO[];
  departments: DepartmentPerformanceRowDTO[];
  employees: EmployeeProductivityRowDTO[];
  filterOptions: {
    departments: EmployeeFilterOptionDTO[];
    teams: EmployeeFilterOptionDTO[];
  };
  scoringMethodologyNote: string;
}

export interface EmployeeDetailAnalyticsDTO {
  employee: EmployeeProductivityRowDTO;
  assignedProjects: Array<{
    projectId: string;
    projectCode: string;
    projectName: string;
    projectStatus: string;
    projectRole: string;
    taskCount: number;
    completedCount: number;
  }>;
  completionTrend: Array<{
    monthKey: string;
    monthLabel: string;
    assignedCount: number;
    completedCount: number;
  }>;
  recentTasks: Array<{
    taskId: string;
    code: string;
    title: string;
    projectName: string;
    priority: string;
    status: string;
    dueDate: string;
    isOverdue: boolean;
    completedIsoDate: string | null;
  }>;
  recentTaskHistory: Array<{
    id: string;
    taskCode: string;
    taskTitle: string;
    action: string;
    timestamp: string;
  }>;
}

// ==========================================
// PHASE 5 — SERVICE & OPERATIONS ANALYTICS DTOs
// ==========================================

export type Phase5ExportDataset =
  | 'PROJECT_DELIVERY'
  | 'MILESTONE_REPORT'
  | 'CLIENT_SERVICE'
  | 'TASK_PERFORMANCE'
  | 'DEPARTMENT_OPERATIONS'
  | 'OVERDUE_WORK';

export type OperationsTrendGranularity = 'DAILY' | 'WEEKLY' | 'MONTHLY';

export interface ServiceTrendPointDTO {
  monthKey: string;
  monthLabel: string;
  projectsCreated: number;
  milestonesPlannedDue: number;
  milestonesCompleted: number;
}

export interface ServiceProjectRowDTO {
  projectId: string;
  projectCode: string;
  projectName: string;
  departmentId: string;
  departmentName: string;
  clientId: string | null;
  clientName: string | null;
  status: string;
  startDate: string;
  deadline: string;
  isDelayed: boolean;
  delayDays: number | null;
  delayReason: string | null;
  totalMilestones: number;
  completedMilestones: number;
  pendingMilestones: number;
  overdueMilestones: number;
  milestoneProgressPercent: number | null;
  totalTasks: number;
  completedTasks: number;
  pendingTasks: number;
  overdueTasks: number;
  taskCompletionPercent: number | null;
  latestActivityIso: string | null;
  drilldownHref: string | null;
}

export interface ServiceMilestoneRowDTO {
  milestoneId: string;
  milestoneReference: string;
  name: string;
  projectId: string;
  projectCode: string;
  projectName: string;
  clientId: string | null;
  clientName: string | null;
  sequenceNumber: number;
  plannedStartDate: string | null;
  plannedCompletionDate: string | null;
  completedDateIso: string | null;
  status: string;
  releaseState: string;
  workCompleted: boolean;
  isOverdue: boolean;
  isUpcoming: boolean;
  delayDays: number | null;
  associatedInstallmentCount: number;
  associatedInstallmentRef: string | null; // Null unless caller has Finance portal access
  drilldownHref: string | null;
}

export interface ServiceClientRowDTO {
  clientId: string;
  clientName: string;
  clientCode: string;
  clientStatus: string;
  activeProjects: number;
  completedProjects: number;
  otherProjects: number;
  totalMilestones: number;
  completedMilestones: number;
  pendingMilestones: number;
  overdueMilestones: number;
  outstandingPaise: number | null; // Strictly null unless caller holds Finance access
  latestProjectActivityIso: string | null;
  drilldownHref: string | null;
}

export interface ServiceAnalyticsDTO {
  dateRange: AnalyticsDateRange;
  currency: string;
  generatedAt: string;
  todayIso: string;
  hasFinancePortalAccess: boolean;
  hasDriveClientsAccess: boolean;
  canExportReports: boolean;
  kpis: Phase3KpiCardDTO[];
  projectStatusDistribution: StatusDistributionItemDTO[];
  milestoneStatusDistribution: StatusDistributionItemDTO[];
  monthlyTrend: ServiceTrendPointDTO[];
  projects: ServiceProjectRowDTO[];
  delayedProjects: ServiceProjectRowDTO[];
  milestones: ServiceMilestoneRowDTO[];
  upcomingMilestones: ServiceMilestoneRowDTO[];
  clients: ServiceClientRowDTO[];
  unavailableCapabilities: Array<{
    capability: string;
    reason: string;
    missingSource: string;
  }>;
}

export interface OperationsTaskTrendPointDTO {
  bucketKey: string;
  bucketLabel: string;
  createdCount: number;
  completedCount: number;
}

export interface OperationsOverdueBreakdownDTO {
  byPriority: StatusDistributionItemDTO[];
  byDepartment: Array<{
    departmentId: string;
    departmentName: string;
    overdueCount: number;
    pendingCount: number;
    percentOfOverdue: number;
  }>;
}

export interface OperationsEmployeeWorkloadRowDTO {
  employeeId: string;
  name: string;
  employeeCode: string | null;
  roleTitle: string;
  departmentId: string;
  departmentName: string;
  assignedTasks: number;
  completedTasks: number;
  pendingTasks: number;
  overdueTasks: number;
  completionRatePercent: number | null;
  onTimeRatePercent: number | null;
  avgCompletionDays: number | null;
  shareOfWorkspaceTasksPercent: number;
  isHighWorkload: boolean;
  lastActivityIso: string | null;
}

export interface OperationsProjectTaskRowDTO {
  projectId: string;
  projectCode: string;
  projectName: string;
  departmentName: string;
  projectStatus: string;
  deadline: string;
  totalTasks: number;
  completedTasks: number;
  pendingTasks: number;
  overdueTasks: number;
  completionRatePercent: number | null;
  drilldownHref: string | null;
}

export interface OperationalBottleneckDTO {
  id: string;
  category:
    | 'PROJECT_PENDING'
    | 'PROJECT_OVERDUE'
    | 'DEPARTMENT_BACKLOG'
    | 'EMPLOYEE_WORKLOAD'
    | 'MILESTONE_APPROACHING'
    | 'MILESTONE_OVERDUE';
  severity: 'HIGH' | 'MEDIUM' | 'INFO';
  title: string;
  entityName: string;
  metricSummary: string;
  thresholdRule: string;
  href: string | null;
}

export interface OperationalActivityItemDTO {
  id: string;
  source: 'TASK' | 'MILESTONE' | 'CLIENT_DRIVE';
  action: string;
  summary: string;
  entityLabel: string;
  actorName: string;
  timestampIso: string;
  dateIso: string;
}

export interface OperationsAnalyticsDTO {
  dateRange: AnalyticsDateRange;
  granularity: OperationsTrendGranularity;
  generatedAt: string;
  todayIso: string;
  hasFinancePortalAccess: boolean;
  hasHrPortalAccess: boolean;
  hasEmployeeAnalyticsAccess: boolean;
  canExportReports: boolean;
  appliedFilters: {
    departmentId: string | null;
    projectId: string | null;
  };
  kpis: Phase3KpiCardDTO[];
  taskStatusDistribution: StatusDistributionItemDTO[];
  taskPriorityDistribution: StatusDistributionItemDTO[];
  overdueBreakdown: OperationsOverdueBreakdownDTO;
  taskTrend: OperationsTaskTrendPointDTO[];
  departments: DepartmentPerformanceRowDTO[];
  employeeWorkloads: OperationsEmployeeWorkloadRowDTO[];
  projectPerformance: OperationsProjectTaskRowDTO[];
  bottlenecks: OperationalBottleneckDTO[];
  recentActivities: OperationalActivityItemDTO[];
  filterOptions: {
    departments: EmployeeFilterOptionDTO[];
    projects: Array<{ id: string; code: string; name: string }>;
  };
}

// ==========================================
// PHASE 6 — MARKETING & PARTNER ANALYTICS DTOs
// ==========================================

export type Phase6ExportDataset =
  | 'MARKETING_CAMPAIGNS'
  | 'ADVERTISING_SPEND'
  | 'CAMPAIGN_ATTRIBUTION'
  | 'PARTNER_PERFORMANCE'
  | 'PARTNER_REFERRALS'
  | 'PARTNER_COMMISSIONS';

export interface PlatformIntegrationReadinessDTO {
  id: string;
  platformName: string;
  category: 'ADVERTISING' | 'WEB_ANALYTICS' | 'MESSAGING' | 'STORAGE';
  connectionStatus:
    | 'CONNECTED'
    | 'CONFIGURED_LIMITED_SCOPE'
    | 'CONFIGURATION_REQUIRED'
    | 'NOT_CONFIGURED'
    | 'NOT_IMPLEMENTED';
  supportsMarketingAttribution: boolean;
  summary: string;
  availableSignals: string[];
  missingPrerequisites: string[];
}

export interface MarketingCampaignRowDTO {
  campaignId: string;
  campaignCode: string;
  campaignName: string;
  platform: string;
  status: string;
  spendPaise: number;
  leadsGenerated: number;
  convertedClients: number;
  attributedRevenuePaise: number | null; // Null when Finance access denied
  cplPaise: number | null;
  cacPaise: number | null;
  roasRatio: number | null;
  roiPercent: number | null;
  conversionRatePercent: number | null;
}

export interface MarketingPlatformBreakdownDTO {
  platform: string;
  campaignCount: number;
  spendPaise: number;
  leadsGenerated: number;
  convertedClients: number;
  attributedRevenuePaise: number | null;
  cplPaise: number | null;
  roasRatio: number | null;
}

export interface MarketingSpendTrendPointDTO {
  bucketKey: string;
  bucketLabel: string;
  spendPaise: number;
  leadsGenerated: number;
  convertedClients: number;
  attributedRevenuePaise: number | null;
}

export interface MarketingAnalyticsDTO {
  dateRange: AnalyticsDateRange;
  granularity: OperationsTrendGranularity;
  currency: string;
  generatedAt: string;
  dataAvailable: boolean;
  unavailableReason: string | null;
  hasFinancePortalAccess: boolean;
  canExportReports: boolean;
  kpis: Phase3KpiCardDTO[];
  campaignStatusDistribution: StatusDistributionItemDTO[];
  platformBreakdown: MarketingPlatformBreakdownDTO[];
  spendTrend: MarketingSpendTrendPointDTO[];
  campaigns: MarketingCampaignRowDTO[];
  integrations: PlatformIntegrationReadinessDTO[];
  requiredModelsAndIntegrations: Array<{
    component: string;
    purpose: string;
    requiredSchemaOrEnv: string;
  }>;
  attributionPolicyNote: string;
}

export interface PartnerDetailRowDTO {
  partnerId: string;
  partnerCode: string;
  partnerName: string;
  partnerType: string;
  status: string;
  referralCount: number;
  convertedClients: number;
  conversionRatePercent: number | null;
  bookedRevenuePaise: number | null; // Null when Finance access denied
  collectedRevenuePaise: number | null;
  commissionPayablePaise: number | null;
  commissionPaidPaise: number | null;
}

export interface PartnerTrendPointDTO {
  monthKey: string;
  monthLabel: string;
  newPartners: number;
  referralsGenerated: number;
  convertedClients: number;
}

export interface PartnerReferralRowDTO {
  referralId: string;
  partnerId: string;
  partnerName: string;
  referralDateIso: string;
  status: string;
  convertedClientId: string | null;
  attributedBookedPaise: number | null;
}

export interface PartnerCommissionRowDTO {
  commissionId: string;
  partnerId: string;
  partnerName: string;
  status: string;
  amountPaise: number | null;
  earnedIsoDate: string;
  paidIsoDate: string | null;
}

export interface PartnerAnalyticsDTO {
  dateRange: AnalyticsDateRange;
  currency: string;
  generatedAt: string;
  dataAvailable: boolean;
  unavailableReason: string | null;
  hasFinancePortalAccess: boolean;
  canExportReports: boolean;
  kpis: Phase3KpiCardDTO[];
  partnerStatusDistribution: StatusDistributionItemDTO[];
  commissionStatusDistribution: StatusDistributionItemDTO[];
  monthlyTrend: PartnerTrendPointDTO[];
  topPartnersByReferrals: PartnerDetailRowDTO[];
  topPartnersByRevenue: PartnerDetailRowDTO[];
  partners: PartnerDetailRowDTO[];
  referrals: PartnerReferralRowDTO[];
  commissions: PartnerCommissionRowDTO[];
  requiredFutureModels: Array<{
    modelName: string;
    purpose: string;
    keyFields: string[];
  }>;
  attributionPolicyNote: string;
}

// ==========================================
// PHASE 7 — MIS REPORTS & CUSTOM REPORTS DTOs
// ==========================================

export type MisReportCategoryKey =
  | 'EXECUTIVE'
  | 'FINANCE'
  | 'SALES'
  | 'HR'
  | 'OPERATIONS'
  | 'MARKETING_PARTNER';

export type MisReportKey =
  | 'EXECUTIVE_BUSINESS_SUMMARY'
  | 'MONTHLY_BUSINESS_PERFORMANCE'
  | 'QUARTERLY_BUSINESS_PERFORMANCE'
  | 'FINANCIAL_YEAR_PERFORMANCE'
  | 'BUSINESS_GROWTH_REPORT'
  | 'REVENUE_SUMMARY'
  | 'COLLECTIONS_REPORT'
  | 'OUTSTANDING_PAYMENTS'
  | 'PAYMENT_AGEING'
  | 'REFUND_REPORT'
  | 'CLIENT_REVENUE_CONTRIBUTION'
  | 'CLIENT_ACQUISITION'
  | 'SALES_CLIENT_REVENUE'
  | 'SALES_PROJECT_REVENUE'
  | 'SALES_PERFORMANCE_SUMMARY'
  | 'EMPLOYEE_HEADCOUNT'
  | 'DEPARTMENT_HEADCOUNT'
  | 'EMPLOYEE_PRODUCTIVITY'
  | 'HR_DEPARTMENT_PERFORMANCE'
  | 'ONBOARDING_OFFBOARDING_SUMMARY'
  | 'PROJECT_DELIVERY'
  | 'MILESTONE_REPORT'
  | 'TASK_PERFORMANCE'
  | 'OVERDUE_WORK'
  | 'DEPARTMENT_OPERATIONS'
  | 'OPERATIONAL_ACTIVITY_SUMMARY'
  | 'MARKETING_READINESS'
  | 'PARTNER_READINESS';

export interface MisReportCatalogItemDTO {
  reportKey: MisReportKey;
  name: string;
  category: MisReportCategoryKey;
  categoryLabel: string;
  description: string;
  dataSource: string;
  requiredPermission: AnalyticsPortalPermissionKey;
  requiresFinanceAccess?: boolean;
  requiresHrAccess?: boolean;
  availability: 'AVAILABLE' | 'PARTIAL' | 'UNAVAILABLE';
  availabilityNote?: string;
  supportedFilters: {
    dateRange: boolean;
    comparePreviousPeriod: boolean;
    department: boolean;
    client: boolean;
    project: boolean;
    employee: boolean;
    status: boolean;
  };
  authorized: boolean;
}

export interface MisReportColumnDTO {
  key: string;
  label: string;
  dataType: 'STRING' | 'NUMBER' | 'CURRENCY' | 'PERCENT' | 'DATE';
}

export interface MisReportExecutionResultDTO {
  reportKey: MisReportKey;
  name: string;
  category: MisReportCategoryKey;
  description: string;
  dataSource: string;
  requiredPermission: AnalyticsPortalPermissionKey;
  availability: 'AVAILABLE' | 'PARTIAL' | 'UNAVAILABLE';
  unavailableReason: string | null;
  generatedAt: string;
  dateRange: AnalyticsDateRange;
  summaryCards: Array<{ label: string; value: string }>;
  columns: MisReportColumnDTO[];
  rows: Array<Record<string, string | number | null>>;
  totalRows: number;
  canExportReports: boolean;
  notes: string[];
}

export type CustomReportDataSourceKey =
  | 'CLIENTS'
  | 'REVENUE_SCHEDULES'
  | 'COLLECTIONS_INSTALLMENTS'
  | 'PROJECTS'
  | 'TASKS'
  | 'EMPLOYEES'
  | 'DEPARTMENTS'
  | 'MILESTONES'
  | 'CRM_LEADS'
  | 'MARKETING_CAMPAIGNS'
  | 'PARTNERS';

export type CustomFieldDataType =
  | 'STRING'
  | 'NUMBER'
  | 'CURRENCY_PAISE'
  | 'DATE'
  | 'BOOLEAN'
  | 'ENUM';

export type CustomFilterOperator =
  | 'EQUALS'
  | 'NOT_EQUALS'
  | 'CONTAINS'
  | 'GT'
  | 'LT'
  | 'DATE_RANGE'
  | 'IN'
  | 'IS_EMPTY'
  | 'IS_NOT_EMPTY';

export type CustomAggregationOp = 'COUNT' | 'SUM' | 'AVG';

export interface CustomReportFieldSpecDTO {
  key: string;
  label: string;
  dataType: CustomFieldDataType;
  sourceModel: string;
  requiredPermission: AnalyticsPortalPermissionKey;
  requiresFinanceAccess: boolean;
  confidentiality: 'PUBLIC_INTERNAL' | 'NON_CONFIDENTIAL_HR' | 'FINANCE_SENSITIVE';
  aggregatable: boolean;
  groupable: boolean;
  supportedOperators: CustomFilterOperator[];
  enumValues?: string[];
}

export interface CustomReportDataSourceSpecDTO {
  key: CustomReportDataSourceKey;
  label: string;
  description: string;
  sourceModel: string;
  available: boolean;
  unavailableReason?: string;
  requiredPermission: AnalyticsPortalPermissionKey;
  requiresFinanceAccess: boolean;
  authorized: boolean;
  fields: CustomReportFieldSpecDTO[];
}

export interface CustomReportFilterInput {
  field: string;
  operator: CustomFilterOperator;
  value?: string | number | boolean | null;
  valueTo?: string | number | null;
  values?: string[];
}

export interface CustomReportAggregationInput {
  field: string;
  op: CustomAggregationOp;
}

export interface CustomReportDefinitionDTO {
  schemaVersion: number;
  dataSource: CustomReportDataSourceKey;
  columns: string[];
  filters: CustomReportFilterInput[];
  groupBy: string[];
  aggregations: CustomReportAggregationInput[];
  sortBy?: string;
  sortOrder: 'ASC' | 'DESC';
}

export interface CustomReportPreviewResultDTO {
  dataSource: CustomReportDataSourceKey;
  columns: Array<{ key: string; label: string; dataType: string }>;
  rows: Array<Record<string, string | number | boolean | null>>;
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
  isGrouped: boolean;
  appliedFiltersCount: number;
  generatedAt: string;
}

export interface SavedCustomReportDTO {
  id: string;
  workspaceId: string;
  name: string;
  description: string;
  dataSource: CustomReportDataSourceKey;
  schemaVersion: number;
  definition: CustomReportDefinitionDTO;
  createdById: string;
  createdByName: string;
  updatedAt: string;
  createdAt: string;
}

// ==========================================
// PHASE 8 — BUSINESS GOALS & TARGETS DTOs
// ==========================================

export type GoalCategoryKey =
  | 'REVENUE'
  | 'SALES'
  | 'OPERATIONS'
  | 'EMPLOYEE'
  | 'MARKETING'
  | 'PARTNER';

export type GoalUnitType = 'CURRENCY_INR' | 'COUNT' | 'PERCENT';

export type GoalDirectionType =
  | 'HIGHER_IS_BETTER'
  | 'LOWER_IS_BETTER'
  | 'EXACT_TARGET';

export type GoalFrequencyType = 'MONTHLY' | 'QUARTERLY' | 'ANNUALLY' | 'CUSTOM';

export type GoalVisibilityType = 'WORKSPACE' | 'DEPARTMENT' | 'OWNER_ONLY';

export type GoalProgressStatus =
  | 'NOT_STARTED'
  | 'ON_TRACK'
  | 'AT_RISK'
  | 'BEHIND'
  | 'ACHIEVED'
  | 'OVERDUE'
  | 'CANCELLED';

export type Phase8GoalExportDataset =
  | 'GOALS_OVERVIEW'
  | 'GOAL_ACHIEVEMENT'
  | 'DEPARTMENT_GOALS'
  | 'OVERDUE_GOALS';

export interface GoalMetricSpecDTO {
  metricKey: string;
  label: string;
  category: GoalCategoryKey;
  unit: GoalUnitType;
  defaultDirection: GoalDirectionType;
  description: string;
  sourceModel: string;
  linkedAnalyticsHref: string;
  requiredPermission: AnalyticsPortalPermissionKey;
  requiresFinanceAccess: boolean;
  supportsDepartmentScope: boolean;
  supportsClientScope: boolean;
  supportsProjectScope: boolean;
  available: boolean;
  unavailableReason?: string;
}

export interface GoalComputedProgressDTO {
  actualValue: number | null;
  actualFormatted: string;
  targetValue: number;
  targetFormatted: string;
  remainingValue: number | null;
  remainingFormatted: string;
  achievementPercent: number | null;
  computedStatus: GoalProgressStatus;
  statusNote: string;
  lastCalculatedAt: string;
}

export interface AnalyticsGoalDTO {
  id: string;
  workspaceId: string;
  title: string;
  description: string;
  category: GoalCategoryKey;
  metricKey: string;
  metricLabel: string;
  linkedAnalyticsHref: string;
  sourceModel: string;
  targetValue: number;
  unit: GoalUnitType;
  direction: GoalDirectionType;
  frequency: GoalFrequencyType;
  startDate: string;
  endDate: string;
  departmentId: string | null;
  departmentName: string | null;
  ownerId: string | null;
  ownerName: string | null;
  clientId: string | null;
  projectId: string | null;
  visibility: GoalVisibilityType;
  dbStatus: 'ACTIVE' | 'CANCELLED';
  cancellationReason: string;
  progress: GoalComputedProgressDTO;
  createdById: string;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
}

export interface GoalHistoryEntryDTO {
  id: string;
  goalId: string;
  actionType: string;
  summary: string;
  actorName: string;
  createdAt: string;
}

export interface GoalDetailDTO {
  goal: AnalyticsGoalDTO;
  history: GoalHistoryEntryDTO[];
}

export interface GoalsDashboardSummaryDTO {
  totalActiveGoals: number;
  achievedGoals: number;
  onTrackGoals: number;
  atRiskGoals: number;
  behindGoals: number;
  overdueGoals: number;
  dueThisMonthGoals: number;
  overallAchievementPercent: number | null;
}

export interface GoalsDashboardDTO {
  todayIso: string;
  currency: string;
  generatedAt: string;
  canManageGoals: boolean;
  canExportReports: boolean;
  hasFinancePortalAccess: boolean;
  summary: GoalsDashboardSummaryDTO;
  goals: AnalyticsGoalDTO[];
  metricCatalog: GoalMetricSpecDTO[];
  unavailableCategories: Array<{
    category: GoalCategoryKey;
    reason: string;
  }>;
  filterOptions: {
    departments: Array<{ id: string; name: string }>;
    owners: Array<{ id: string; name: string }>;
    clients: Array<{ id: string; name: string; code: string }>;
    projects: Array<{ id: string; code: string; name: string }>;
  };
}

// ==========================================
// PHASE 9 — SCHEDULED REPORTS & AUTOMATION
// ==========================================

export type ScheduledReportSourceType = 'STANDARD_MIS' | 'CUSTOM_REPORT';

export type ScheduledReportFrequency =
  | 'DAILY'
  | 'WEEKLY'
  | 'MONTHLY'
  | 'QUARTERLY';

export type ScheduledReportQuarterTiming = 'QUARTER_START' | 'QUARTER_END';

export type ScheduledReportDeliveryChannel = 'EMAIL' | 'IN_APP' | 'WHATSAPP';

export type ScheduledReportFormat = 'CSV' | 'HTML' | 'PDF';

export type ScheduledReportStatus =
  | 'ACTIVE'
  | 'PAUSED'
  | 'CANCELLED'
  | 'COMPLETED';

export type ScheduledReportExecutionStatus =
  | 'PENDING'
  | 'RUNNING'
  | 'COMPLETED'
  | 'PARTIALLY_FAILED'
  | 'FAILED'
  | 'SKIPPED';

export type ScheduledReportExecutionTrigger = 'CRON' | 'MANUAL' | 'RETRY';

export type ScheduledReportRecipientType = 'WORKSPACE_USER' | 'EXTERNAL_EMAIL';

export interface ScheduledReportRecipientDTO {
  id: string;
  recipientType: ScheduledReportRecipientType;
  userId: string | null;
  userName: string | null;
  userEmail: string | null;
  roleName: string | null;
  email: string | null;
  displayName: string;
  isActive: boolean;
}

export interface ScheduledReportDeliveryDetailDTO {
  recipientType: ScheduledReportRecipientType;
  recipientLabel: string;
  status: 'DELIVERED' | 'FAILED' | 'SKIPPED';
  reason: string;
}

export interface ScheduledReportExecutionDTO {
  id: string;
  scheduleId: string;
  scheduleName: string;
  executionKey: string;
  triggerType: ScheduledReportExecutionTrigger;
  triggeredByName: string;
  parentExecutionId: string | null;
  scheduledFor: string;
  startedAt: string;
  completedAt: string | null;
  durationMs: number | null;
  status: ScheduledReportExecutionStatus;
  deliveryChannel: ScheduledReportDeliveryChannel;
  exportFormat: ScheduledReportFormat;
  rowCount: number;
  recipientCount: number;
  deliveredCount: number;
  failedCount: number;
  skippedCount: number;
  retryCount: number;
  nextRetryAt: string | null;
  artifactName: string | null;
  artifactSizeBytes: number | null;
  errorSummary: string;
  deliveryDetails: ScheduledReportDeliveryDetailDTO[];
}

export interface AnalyticsScheduledReportDTO {
  id: string;
  workspaceId: string;
  name: string;
  description: string;
  reportType: ScheduledReportSourceType;
  reportKey: string | null;
  savedReportId: string | null;
  reportLabel: string;
  reportCategoryLabel: string;
  frequency: ScheduledReportFrequency;
  timezone: string;
  runTime: string;
  dayOfWeek: number | null;
  dayOfMonth: number | null;
  quarterTiming: ScheduledReportQuarterTiming;
  dateRangePreset: AnalyticsDateRangePreset;
  startDate: string;
  endDate: string | null;
  deliveryChannel: ScheduledReportDeliveryChannel;
  exportFormat: ScheduledReportFormat;
  status: ScheduledReportStatus;
  nextRunAt: string | null;
  lastRunAt: string | null;
  lastRunStatus: ScheduledReportExecutionStatus | null;
  consecutiveFailures: number;
  maxRetries: number;
  createdById: string;
  createdByName: string;
  pausedAt: string | null;
  cancelledAt: string | null;
  cancellationReason: string;
  recipients: ScheduledReportRecipientDTO[];
  createdAt: string;
  updatedAt: string;
}

export interface ScheduledReportsIntegrationStatusDTO {
  inAppNotificationsReady: boolean;
  emailConfigured: boolean;
  emailProvider: string | null;
  emailMessage: string;
  whatsAppConfigured: boolean;
  whatsAppSupportedForAnalytics: false;
  whatsAppMessage: string;
  cronEndpointPath: string;
  cronSecretConfigured: boolean;
  cronMessage: string;
}

export interface ScheduledReportSourceOptionDTO {
  sourceType: ScheduledReportSourceType;
  reportKey: string | null;
  savedReportId: string | null;
  label: string;
  categoryLabel: string;
  description: string;
  availability: 'AVAILABLE' | 'PARTIAL' | 'UNAVAILABLE';
  unavailableReason?: string;
}

export interface ScheduledReportUserOptionDTO {
  id: string;
  name: string;
  email: string;
  roleName: string;
  departmentName: string;
}

export interface ScheduledReportsDashboardSummaryDTO {
  totalSchedules: number;
  activeSchedules: number;
  pausedSchedules: number;
  cancelledSchedules: number;
  completedSchedules: number;
  successfulExecutions: number;
  failedExecutions: number;
  partiallyFailedExecutions: number;
  nextScheduledExecutionAt: string | null;
  nextScheduledReportName: string | null;
}

export interface ScheduledReportsDashboardDTO {
  workspaceId: string;
  generatedAt: string;
  timezone: string;
  canViewSchedules: boolean;
  canManageSchedules: boolean;
  canExecuteSchedules: boolean;
  integrations: ScheduledReportsIntegrationStatusDTO;
  summary: ScheduledReportsDashboardSummaryDTO;
  schedules: AnalyticsScheduledReportDTO[];
  totalScheduleCount: number;
  page: number;
  pageSize: number;
  recentExecutions: ScheduledReportExecutionDTO[];
  availableSources: ScheduledReportSourceOptionDTO[];
  workspaceUsers: ScheduledReportUserOptionDTO[];
}

export interface ScheduledReportDetailDTO {
  schedule: AnalyticsScheduledReportDTO;
  executions: ScheduledReportExecutionDTO[];
  auditNote: string;
}

export interface ScheduledReportMutationResult {
  schedule: AnalyticsScheduledReportDTO;
  execution?: ScheduledReportExecutionDTO;
}
