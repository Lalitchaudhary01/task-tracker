import { z } from 'zod';
import {
  ANALYTICS_DATA_SOURCE_STATUS_VALUES,
  ANALYTICS_DOMAIN_VALUES,
  ANALYTICS_PRESET_VALUES,
} from './internal';

const isoDateRegex = /^\d{4}-\d{2}-\d{2}$/;

export const analyticsWorkspaceQuerySchema = z.object({
  workspaceId: z.string().trim().min(1).max(64).optional(),
});

export const analyticsDateRangeSchema = z
  .object({
    preset: z.enum(ANALYTICS_PRESET_VALUES).default('THIS_MONTH'),
    startDate: z.string().regex(isoDateRegex, 'Use YYYY-MM-DD format').optional(),
    endDate: z.string().regex(isoDateRegex, 'Use YYYY-MM-DD format').optional(),
    timezone: z.string().trim().min(1).max(64).default('Asia/Kolkata'),
    comparePreviousPeriod: z.boolean().default(true),
  })
  .superRefine((val, ctx) => {
    if (val.preset === 'CUSTOM' && (!val.startDate || !val.endDate)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Custom date range requires both startDate and endDate.',
      });
    }
    if (val.startDate && val.endDate && val.startDate > val.endDate) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'startDate cannot be later than endDate.',
      });
    }
  });

export const analyticsExecutiveQuerySchema = z.object({
  workspaceId: z.string().trim().min(1).max(64).optional(),
  dateRange: analyticsDateRangeSchema.optional(),
  upcomingDueDays: z.number().int().min(1).max(60).default(7),
});

export const REVENUE_TREND_GRANULARITY_VALUES = [
  'DAILY',
  'WEEKLY',
  'MONTHLY',
  'QUARTERLY',
] as const;

export const REVENUE_COLLECTIONS_EXPORT_DATASETS = [
  'REVENUE_SUMMARY',
  'REVENUE_TRENDS',
  'OUTSTANDING_PAYMENTS',
  'PAYMENT_AGEING',
  'CLIENT_COLLECTIONS',
  'REFUND_REPORT',
] as const;

export const revenueAnalyticsQuerySchema = z.object({
  workspaceId: z.string().trim().min(1).max(64).optional(),
  dateRange: analyticsDateRangeSchema.optional(),
  granularity: z.enum(REVENUE_TREND_GRANULARITY_VALUES).default('MONTHLY'),
});

export const collectionsAnalyticsQuerySchema = z.object({
  workspaceId: z.string().trim().min(1).max(64).optional(),
  dateRange: analyticsDateRangeSchema.optional(),
});

export const revenueCollectionsExportSchema = z.object({
  workspaceId: z.string().trim().min(1).max(64).optional(),
  dataset: z.enum(REVENUE_COLLECTIONS_EXPORT_DATASETS),
  dateRange: analyticsDateRangeSchema.optional(),
  granularity: z.enum(REVENUE_TREND_GRANULARITY_VALUES).default('MONTHLY'),
});

export const PHASE4_EXPORT_DATASETS = [
  'SALES_SUMMARY',
  'CLIENT_REVENUE_CONTRIBUTION',
  'PROJECT_REVENUE',
  'EMPLOYEE_PRODUCTIVITY',
  'DEPARTMENT_PERFORMANCE',
] as const;

export const salesAnalyticsQuerySchema = z.object({
  workspaceId: z.string().trim().min(1).max(64).optional(),
  dateRange: analyticsDateRangeSchema.optional(),
});

export const employeeAnalyticsQuerySchema = z.object({
  workspaceId: z.string().trim().min(1).max(64).optional(),
  dateRange: analyticsDateRangeSchema.optional(),
  departmentId: z.string().trim().min(1).max(64).optional(),
  teamId: z.string().trim().min(1).max(64).optional(),
});

export const employeeDetailQuerySchema = z.object({
  workspaceId: z.string().trim().min(1).max(64).optional(),
  employeeId: z.string().trim().min(1).max(64),
  dateRange: analyticsDateRangeSchema.optional(),
});

export const phase4ExportSchema = z.object({
  workspaceId: z.string().trim().min(1).max(64).optional(),
  dataset: z.enum(PHASE4_EXPORT_DATASETS),
  dateRange: analyticsDateRangeSchema.optional(),
  departmentId: z.string().trim().min(1).max(64).optional(),
  teamId: z.string().trim().min(1).max(64).optional(),
});

export const OPERATIONS_TREND_GRANULARITY_VALUES = [
  'DAILY',
  'WEEKLY',
  'MONTHLY',
] as const;

export const PHASE5_EXPORT_DATASETS = [
  'PROJECT_DELIVERY',
  'MILESTONE_REPORT',
  'CLIENT_SERVICE',
  'TASK_PERFORMANCE',
  'DEPARTMENT_OPERATIONS',
  'OVERDUE_WORK',
] as const;

export const serviceAnalyticsQuerySchema = z.object({
  workspaceId: z.string().trim().min(1).max(64).optional(),
  dateRange: analyticsDateRangeSchema.optional(),
  clientId: z.string().trim().min(1).max(64).optional(),
  departmentId: z.string().trim().min(1).max(64).optional(),
});

export const operationsAnalyticsQuerySchema = z.object({
  workspaceId: z.string().trim().min(1).max(64).optional(),
  dateRange: analyticsDateRangeSchema.optional(),
  granularity: z.enum(OPERATIONS_TREND_GRANULARITY_VALUES).default('WEEKLY'),
  departmentId: z.string().trim().min(1).max(64).optional(),
  projectId: z.string().trim().min(1).max(64).optional(),
});

export const phase5ExportSchema = z.object({
  workspaceId: z.string().trim().min(1).max(64).optional(),
  dataset: z.enum(PHASE5_EXPORT_DATASETS),
  dateRange: analyticsDateRangeSchema.optional(),
  granularity: z.enum(OPERATIONS_TREND_GRANULARITY_VALUES).default('WEEKLY'),
  departmentId: z.string().trim().min(1).max(64).optional(),
  projectId: z.string().trim().min(1).max(64).optional(),
  clientId: z.string().trim().min(1).max(64).optional(),
});

export const PHASE6_EXPORT_DATASETS = [
  'MARKETING_CAMPAIGNS',
  'ADVERTISING_SPEND',
  'CAMPAIGN_ATTRIBUTION',
  'PARTNER_PERFORMANCE',
  'PARTNER_REFERRALS',
  'PARTNER_COMMISSIONS',
] as const;

export const marketingAnalyticsQuerySchema = z.object({
  workspaceId: z.string().trim().min(1).max(64).optional(),
  dateRange: analyticsDateRangeSchema.optional(),
  granularity: z.enum(OPERATIONS_TREND_GRANULARITY_VALUES).default('MONTHLY'),
});

export const partnerAnalyticsQuerySchema = z.object({
  workspaceId: z.string().trim().min(1).max(64).optional(),
  dateRange: analyticsDateRangeSchema.optional(),
});

export const phase6ExportSchema = z.object({
  workspaceId: z.string().trim().min(1).max(64).optional(),
  dataset: z.enum(PHASE6_EXPORT_DATASETS),
  dateRange: analyticsDateRangeSchema.optional(),
  granularity: z.enum(OPERATIONS_TREND_GRANULARITY_VALUES).default('MONTHLY'),
});

export const MIS_REPORT_KEYS = [
  'EXECUTIVE_BUSINESS_SUMMARY',
  'MONTHLY_BUSINESS_PERFORMANCE',
  'QUARTERLY_BUSINESS_PERFORMANCE',
  'FINANCIAL_YEAR_PERFORMANCE',
  'BUSINESS_GROWTH_REPORT',
  'REVENUE_SUMMARY',
  'COLLECTIONS_REPORT',
  'OUTSTANDING_PAYMENTS',
  'PAYMENT_AGEING',
  'REFUND_REPORT',
  'CLIENT_REVENUE_CONTRIBUTION',
  'CLIENT_ACQUISITION',
  'SALES_CLIENT_REVENUE',
  'SALES_PROJECT_REVENUE',
  'SALES_PERFORMANCE_SUMMARY',
  'EMPLOYEE_HEADCOUNT',
  'DEPARTMENT_HEADCOUNT',
  'EMPLOYEE_PRODUCTIVITY',
  'HR_DEPARTMENT_PERFORMANCE',
  'ONBOARDING_OFFBOARDING_SUMMARY',
  'PROJECT_DELIVERY',
  'MILESTONE_REPORT',
  'TASK_PERFORMANCE',
  'OVERDUE_WORK',
  'DEPARTMENT_OPERATIONS',
  'OPERATIONAL_ACTIVITY_SUMMARY',
  'MARKETING_READINESS',
  'PARTNER_READINESS',
] as const;

export const CUSTOM_REPORT_DATA_SOURCES = [
  'CLIENTS',
  'REVENUE_SCHEDULES',
  'COLLECTIONS_INSTALLMENTS',
  'PROJECTS',
  'TASKS',
  'EMPLOYEES',
  'DEPARTMENTS',
  'MILESTONES',
  'CRM_LEADS',
  'MARKETING_CAMPAIGNS',
  'PARTNERS',
] as const;

export const CUSTOM_FILTER_OPERATORS = [
  'EQUALS',
  'NOT_EQUALS',
  'CONTAINS',
  'GT',
  'LT',
  'DATE_RANGE',
  'IN',
  'IS_EMPTY',
  'IS_NOT_EMPTY',
] as const;

export const CUSTOM_AGGREGATION_OPS = ['COUNT', 'SUM', 'AVG'] as const;

export const misReportRunSchema = z.object({
  workspaceId: z.string().trim().min(1).max(64).optional(),
  reportKey: z.enum(MIS_REPORT_KEYS),
  dateRange: analyticsDateRangeSchema.optional(),
  departmentId: z.string().trim().min(1).max(64).optional(),
  clientId: z.string().trim().min(1).max(64).optional(),
  projectId: z.string().trim().min(1).max(64).optional(),
  employeeId: z.string().trim().min(1).max(64).optional(),
  status: z.string().trim().min(1).max(64).optional(),
});

const safeIdentifierRegex = /^[a-zA-Z][a-zA-Z0-9_]{0,63}$/;

export const customReportFilterSchema = z.object({
  field: z.string().regex(safeIdentifierRegex, 'Invalid field identifier.'),
  operator: z.enum(CUSTOM_FILTER_OPERATORS),
  value: z.union([z.string().max(200), z.number().finite(), z.boolean(), z.null()]).optional(),
  valueTo: z.union([z.string().max(200), z.number().finite(), z.null()]).optional(),
  values: z.array(z.string().max(120)).max(25).optional(),
});

export const customReportAggregationSchema = z.object({
  field: z.string().regex(safeIdentifierRegex, 'Invalid aggregation field.'),
  op: z.enum(CUSTOM_AGGREGATION_OPS),
});

export const customReportDefinitionSchema = z.object({
  schemaVersion: z.number().int().min(1).max(10).default(1),
  dataSource: z.enum(CUSTOM_REPORT_DATA_SOURCES),
  columns: z
    .array(z.string().regex(safeIdentifierRegex, 'Invalid column identifier.'))
    .min(1, 'Select at least one column.')
    .max(20),
  filters: z.array(customReportFilterSchema).max(15).default([]),
  groupBy: z
    .array(z.string().regex(safeIdentifierRegex, 'Invalid groupBy identifier.'))
    .max(3)
    .default([]),
  aggregations: z.array(customReportAggregationSchema).max(6).default([]),
  sortBy: z.string().regex(safeIdentifierRegex, 'Invalid sort field.').optional(),
  sortOrder: z.enum(['ASC', 'DESC']).default('DESC'),
});

export const customReportPreviewSchema = z.object({
  workspaceId: z.string().trim().min(1).max(64).optional(),
  definition: customReportDefinitionSchema,
  page: z.number().int().min(1).max(500).default(1),
  pageSize: z.number().int().min(5).max(100).default(20),
});

export const customReportSaveSchema = z.object({
  workspaceId: z.string().trim().min(1).max(64).optional(),
  id: z.string().trim().min(1).max(64).optional(),
  name: z.string().trim().min(2, 'Report name is required.').max(120),
  description: z.string().trim().max(400).default(''),
  definition: customReportDefinitionSchema,
});

export const customReportDeleteSchema = z.object({
  workspaceId: z.string().trim().min(1).max(64).optional(),
  id: z.string().trim().min(1).max(64),
});

export const GOAL_CATEGORIES = [
  'REVENUE',
  'SALES',
  'OPERATIONS',
  'EMPLOYEE',
  'MARKETING',
  'PARTNER',
] as const;

export const GOAL_UNITS = ['CURRENCY_INR', 'COUNT', 'PERCENT'] as const;

export const GOAL_DIRECTIONS = [
  'HIGHER_IS_BETTER',
  'LOWER_IS_BETTER',
  'EXACT_TARGET',
] as const;

export const GOAL_FREQUENCIES = [
  'MONTHLY',
  'QUARTERLY',
  'ANNUALLY',
  'CUSTOM',
] as const;

export const GOAL_VISIBILITIES = [
  'WORKSPACE',
  'DEPARTMENT',
  'OWNER_ONLY',
] as const;

export const GOAL_STATUS_FILTER_VALUES = [
  'ALL',
  'NOT_STARTED',
  'ON_TRACK',
  'AT_RISK',
  'BEHIND',
  'ACHIEVED',
  'OVERDUE',
  'CANCELLED',
] as const;

export const PHASE8_GOAL_EXPORT_DATASETS = [
  'GOALS_OVERVIEW',
  'GOAL_ACHIEVEMENT',
  'DEPARTMENT_GOALS',
  'OVERDUE_GOALS',
] as const;

export const goalCreateSchema = z
  .object({
    workspaceId: z.string().trim().min(1).max(64).optional(),
    title: z.string().trim().min(3, 'Title must be at least 3 characters.').max(140),
    description: z.string().trim().max(500).default(''),
    category: z.enum(GOAL_CATEGORIES),
    metricKey: z.string().trim().min(2).max(64),
    targetValue: z.number().finite().min(0, 'Target value cannot be negative.'),
    unit: z.enum(GOAL_UNITS),
    direction: z.enum(GOAL_DIRECTIONS),
    frequency: z.enum(GOAL_FREQUENCIES).default('MONTHLY'),
    startDate: z.string().regex(isoDateRegex, 'Use YYYY-MM-DD startDate.'),
    endDate: z.string().regex(isoDateRegex, 'Use YYYY-MM-DD endDate.'),
    departmentId: z.string().trim().min(1).max(64).optional().nullable(),
    ownerId: z.string().trim().min(1).max(64).optional().nullable(),
    clientId: z.string().trim().min(1).max(64).optional().nullable(),
    projectId: z.string().trim().min(1).max(64).optional().nullable(),
    visibility: z.enum(GOAL_VISIBILITIES).default('WORKSPACE'),
  })
  .superRefine((val, ctx) => {
    if (val.startDate > val.endDate) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'startDate cannot be later than endDate.',
      });
    }
    if (val.direction !== 'LOWER_IS_BETTER' && val.targetValue <= 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Target value must be > 0 for higher-is-better or exact targets.',
      });
    }
    if (val.unit === 'PERCENT' && val.targetValue > 100) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Percentage targets cannot exceed 100%.',
      });
    }
  });

export const goalUpdateSchema = z
  .object({
    workspaceId: z.string().trim().min(1).max(64).optional(),
    goalId: z.string().trim().min(1).max(64),
    title: z.string().trim().min(3).max(140),
    description: z.string().trim().max(500).default(''),
    targetValue: z.number().finite().min(0),
    direction: z.enum(GOAL_DIRECTIONS),
    frequency: z.enum(GOAL_FREQUENCIES),
    startDate: z.string().regex(isoDateRegex),
    endDate: z.string().regex(isoDateRegex),
    departmentId: z.string().trim().min(1).max(64).optional().nullable(),
    ownerId: z.string().trim().min(1).max(64).optional().nullable(),
    visibility: z.enum(GOAL_VISIBILITIES),
  })
  .superRefine((val, ctx) => {
    if (val.startDate > val.endDate) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'startDate cannot be later than endDate.',
      });
    }
    if (val.direction !== 'LOWER_IS_BETTER' && val.targetValue <= 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Target value must be > 0 unless LOWER_IS_BETTER.',
      });
    }
  });

export const goalCancelSchema = z.object({
  workspaceId: z.string().trim().min(1).max(64).optional(),
  goalId: z.string().trim().min(1).max(64),
  reason: z.string().trim().min(5, 'Provide a brief cancellation reason (min 5 chars).').max(300),
});

export const goalsListQuerySchema = z.object({
  workspaceId: z.string().trim().min(1).max(64).optional(),
  category: z.enum(['ALL', ...GOAL_CATEGORIES]).default('ALL'),
  status: z.enum(GOAL_STATUS_FILTER_VALUES).default('ALL'),
  departmentId: z.string().trim().min(1).max(64).optional(),
  ownerId: z.string().trim().min(1).max(64).optional(),
  fiscalYearStart: z.number().int().min(2020).max(2040).optional(),
  quarter: z.number().int().min(1).max(4).optional(),
  monthKey: z.string().regex(/^\d{4}-\d{2}$/).optional(),
});

export const goalExportSchema = z.object({
  workspaceId: z.string().trim().min(1).max(64).optional(),
  dataset: z.enum(PHASE8_GOAL_EXPORT_DATASETS),
  category: z.enum(['ALL', ...GOAL_CATEGORIES]).default('ALL'),
  status: z.enum(GOAL_STATUS_FILTER_VALUES).default('ALL'),
  departmentId: z.string().trim().min(1).max(64).optional(),
  ownerId: z.string().trim().min(1).max(64).optional(),
});

export const analyticsFilterSchema = z.object({
  workspaceId: z.string().trim().min(1).max(64).optional(),
  dateRange: analyticsDateRangeSchema.optional(),
  departmentIds: z.array(z.string().min(1).max(64)).max(50).optional(),
  teamIds: z.array(z.string().min(1).max(64)).max(50).optional(),
  clientIds: z.array(z.string().min(1).max(64)).max(100).optional(),
  ownerIds: z.array(z.string().min(1).max(64)).max(100).optional(),
  statuses: z.array(z.string().min(1).max(64)).max(25).optional(),
  serviceCategories: z.array(z.string().min(1).max(64)).max(50).optional(),
  search: z.string().trim().max(120).optional(),
});

export const dataSourceInventoryQuerySchema = z.object({
  workspaceId: z.string().trim().min(1).max(64).optional(),
  status: z.enum(['ALL', ...ANALYTICS_DATA_SOURCE_STATUS_VALUES]).default('ALL'),
  domain: z.enum(['ALL', ...ANALYTICS_DOMAIN_VALUES]).default('ALL'),
  search: z.string().trim().max(120).optional(),
});

// ==========================================
// PHASE 9 — SCHEDULED REPORTS & AUTOMATION
// ==========================================

export const SCHEDULE_SOURCE_TYPE_VALUES = [
  'STANDARD_MIS',
  'CUSTOM_REPORT',
] as const;

export const SCHEDULE_FREQUENCY_VALUES = [
  'DAILY',
  'WEEKLY',
  'MONTHLY',
  'QUARTERLY',
] as const;

export const SCHEDULE_QUARTER_TIMING_VALUES = [
  'QUARTER_START',
  'QUARTER_END',
] as const;

export const SCHEDULE_DELIVERY_CHANNEL_VALUES = [
  'EMAIL',
  'IN_APP',
  'WHATSAPP',
] as const;

export const SCHEDULE_EXPORT_FORMAT_VALUES = ['CSV', 'HTML', 'PDF'] as const;

export const SCHEDULE_STATUS_VALUES = [
  'ACTIVE',
  'PAUSED',
  'CANCELLED',
  'COMPLETED',
] as const;

export const SCHEDULE_DATE_RANGE_PRESET_VALUES = [
  'LAST_7_DAYS',
  'LAST_30_DAYS',
  'THIS_MONTH',
  'LAST_MONTH',
  'THIS_QUARTER',
  'THIS_FY',
] as const;

const time24hRegex = /^([01]\d|2[0-3]):[0-5]\d$/;

export const scheduledReportRecipientInputSchema = z
  .object({
    recipientType: z.enum(['WORKSPACE_USER', 'EXTERNAL_EMAIL']),
    userId: z.string().trim().min(1).max(64).optional().nullable(),
    email: z.string().trim().email('Provide a valid email address.').max(180).optional().nullable(),
    displayName: z.string().trim().max(120).optional(),
  })
  .superRefine((val, ctx) => {
    if (val.recipientType === 'WORKSPACE_USER' && !val.userId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Workspace user recipient requires userId.',
      });
    }
    if (val.recipientType === 'EXTERNAL_EMAIL' && !val.email) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'External recipient requires a valid email address.',
      });
    }
  });

export const scheduledReportCreateSchema = z
  .object({
    workspaceId: z.string().trim().min(1).max(64).optional(),
    name: z.string().trim().min(3, 'Schedule name must be at least 3 characters.').max(140),
    description: z.string().trim().max(500).default(''),
    reportType: z.enum(SCHEDULE_SOURCE_TYPE_VALUES),
    reportKey: z.string().trim().min(2).max(80).optional().nullable(),
    savedReportId: z.string().trim().min(1).max(64).optional().nullable(),
    frequency: z.enum(SCHEDULE_FREQUENCY_VALUES),
    timezone: z.string().trim().min(1).max(64).default('Asia/Kolkata'),
    runTime: z.string().regex(time24hRegex, 'Use HH:mm 24-hour runTime.'),
    dayOfWeek: z.number().int().min(0).max(6).optional().nullable(),
    dayOfMonth: z.number().int().min(1).max(31).optional().nullable(),
    quarterTiming: z.enum(SCHEDULE_QUARTER_TIMING_VALUES).default('QUARTER_START'),
    dateRangePreset: z.enum(SCHEDULE_DATE_RANGE_PRESET_VALUES).default('LAST_30_DAYS'),
    startDate: z.string().regex(isoDateRegex, 'Use YYYY-MM-DD startDate.'),
    endDate: z.string().regex(isoDateRegex, 'Use YYYY-MM-DD endDate.').optional().nullable(),
    deliveryChannel: z.enum(SCHEDULE_DELIVERY_CHANNEL_VALUES),
    exportFormat: z.enum(SCHEDULE_EXPORT_FORMAT_VALUES),
    recipients: z
      .array(scheduledReportRecipientInputSchema)
      .min(1, 'Select at least one recipient.')
      .max(25, 'Maximum 25 recipients per schedule.'),
  })
  .superRefine((val, ctx) => {
    if (val.reportType === 'STANDARD_MIS' && !val.reportKey) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Standard MIS schedule requires reportKey.',
      });
    }
    if (val.reportType === 'CUSTOM_REPORT' && !val.savedReportId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Custom Report schedule requires savedReportId.',
      });
    }
    if (val.frequency === 'WEEKLY' && (val.dayOfWeek === null || val.dayOfWeek === undefined)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Weekly schedule requires dayOfWeek (0-6).',
      });
    }
    if (val.frequency === 'MONTHLY' && (val.dayOfMonth === null || val.dayOfMonth === undefined)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Monthly schedule requires dayOfMonth (1-31).',
      });
    }
    if (val.endDate && val.startDate > val.endDate) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'startDate cannot be later than endDate.',
      });
    }
    if (val.deliveryChannel === 'WHATSAPP') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          'WhatsApp delivery is unavailable for Business Analytics reports because pre-approved analytics templates are not configured.',
      });
    }
    if (
      val.deliveryChannel === 'IN_APP' &&
      val.recipients.some((r) => r.recipientType !== 'WORKSPACE_USER')
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'In-app notification delivery supports authorized workspace users only.',
      });
    }
  });

export const scheduledReportUpdateSchema = z
  .object({
    workspaceId: z.string().trim().min(1).max(64).optional(),
    scheduleId: z.string().trim().min(1).max(64),
    name: z.string().trim().min(3).max(140),
    description: z.string().trim().max(500).default(''),
    frequency: z.enum(SCHEDULE_FREQUENCY_VALUES),
    timezone: z.string().trim().min(1).max(64).default('Asia/Kolkata'),
    runTime: z.string().regex(time24hRegex, 'Use HH:mm 24-hour runTime.'),
    dayOfWeek: z.number().int().min(0).max(6).optional().nullable(),
    dayOfMonth: z.number().int().min(1).max(31).optional().nullable(),
    quarterTiming: z.enum(SCHEDULE_QUARTER_TIMING_VALUES).default('QUARTER_START'),
    dateRangePreset: z.enum(SCHEDULE_DATE_RANGE_PRESET_VALUES).default('LAST_30_DAYS'),
    startDate: z.string().regex(isoDateRegex),
    endDate: z.string().regex(isoDateRegex).optional().nullable(),
    deliveryChannel: z.enum(SCHEDULE_DELIVERY_CHANNEL_VALUES),
    exportFormat: z.enum(SCHEDULE_EXPORT_FORMAT_VALUES),
    recipients: z.array(scheduledReportRecipientInputSchema).min(1).max(25),
  })
  .superRefine((val, ctx) => {
    if (val.frequency === 'WEEKLY' && (val.dayOfWeek === null || val.dayOfWeek === undefined)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Weekly schedule requires dayOfWeek (0-6).',
      });
    }
    if (val.frequency === 'MONTHLY' && (val.dayOfMonth === null || val.dayOfMonth === undefined)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Monthly schedule requires dayOfMonth (1-31).',
      });
    }
    if (val.endDate && val.startDate > val.endDate) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'startDate cannot be later than endDate.',
      });
    }
    if (val.deliveryChannel === 'WHATSAPP') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          'WhatsApp delivery is unavailable for Business Analytics reports because pre-approved analytics templates are not configured.',
      });
    }
    if (
      val.deliveryChannel === 'IN_APP' &&
      val.recipients.some((r) => r.recipientType !== 'WORKSPACE_USER')
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'In-app notification delivery supports authorized workspace users only.',
      });
    }
  });

export const scheduledReportStatusActionSchema = z.object({
  workspaceId: z.string().trim().min(1).max(64).optional(),
  scheduleId: z.string().trim().min(1).max(64),
  reason: z.string().trim().max(300).optional(),
});

export const scheduledReportsListQuerySchema = z.object({
  workspaceId: z.string().trim().min(1).max(64).optional(),
  status: z.enum(['ALL', ...SCHEDULE_STATUS_VALUES]).default('ALL'),
  frequency: z.enum(['ALL', ...SCHEDULE_FREQUENCY_VALUES]).default('ALL'),
  deliveryChannel: z.enum(['ALL', ...SCHEDULE_DELIVERY_CHANNEL_VALUES]).default('ALL'),
  search: z.string().trim().max(120).optional(),
  page: z.number().int().min(1).max(200).default(1),
  pageSize: z.number().int().min(5).max(50).default(15),
});

export const goalIdQuerySchema = z.object({
  goalId: z.string().trim().min(1, 'goalId is required.').max(128),
  workspaceId: z.string().trim().min(1).max(64).optional(),
});

export const scheduledExecutionRetrySchema = z.object({
  executionId: z.string().trim().min(1, 'executionId is required.').max(128),
  workspaceId: z.string().trim().min(1).max(64).optional(),
});
