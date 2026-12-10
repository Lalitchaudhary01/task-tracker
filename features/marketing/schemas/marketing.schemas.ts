import { z } from 'zod';

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const PERIOD_MONTH_RE = /^\d{4}-\d{2}$/;

export const marketingPlatformSchema = z.enum([
  'GOOGLE_ADS',
  'META_ADS',
  'LINKEDIN_ADS',
  'ORGANIC',
  'OTHER',
]);

export const marketingCampaignStatusSchema = z.enum([
  'DRAFT',
  'ACTIVE',
  'PAUSED',
  'COMPLETED',
  'ARCHIVED',
]);

export const marketingAttributionModelSchema = z.enum([
  'FIRST_TOUCH',
  'LAST_TOUCH',
]);

export const marketingLeadStageSchema = z.enum([
  'NEW',
  'QUALIFIED',
  'CONVERTED',
  'LOST',
  'UNKNOWN',
]);

export const safeOptionalUrlSchema = z
  .string()
  .trim()
  .max(1000)
  .refine(
    (val) => {
      if (!val) return true;
      try {
        const u = new URL(val);
        return u.protocol === 'https:' || u.protocol === 'http:';
      } catch {
        return false;
      }
    },
    { message: 'Landing page URL must start with http:// or https://.' }
  )
  .default('');

export const overviewQuerySchema = z.object({
  dateFrom: z.string().regex(ISO_DATE_RE).optional(),
  dateTo: z.string().regex(ISO_DATE_RE).optional(),
  platform: z.union([z.literal('ALL'), marketingPlatformSchema]).default('ALL'),
});

export const campaignListQuerySchema = z.object({
  search: z.string().trim().max(120).default(''),
  platform: z.union([z.literal('ALL'), marketingPlatformSchema]).default('ALL'),
  status: z.union([z.literal('ALL'), marketingCampaignStatusSchema]).default('ALL'),
  page: z.number().int().min(1).max(1000).default(1),
  pageSize: z.number().int().min(1).max(100).default(20),
});

export const createMarketingCampaignSchema = z
  .object({
    name: z.string().trim().min(2, 'Campaign name is required.').max(180),
    description: z.string().trim().max(4000).default(''),
    platform: marketingPlatformSchema,
    objective: z.string().trim().min(2).max(80).default('LEAD_GENERATION'),
    status: marketingCampaignStatusSchema.default('DRAFT'),
    budgetAmount: z.number().min(0).max(1_000_000_000),
    startDate: z.string().regex(ISO_DATE_RE, 'Start date must be YYYY-MM-DD.'),
    endDate: z
      .string()
      .regex(ISO_DATE_RE, 'End date must be YYYY-MM-DD.')
      .nullable()
      .optional(),
    targetAudience: z.string().trim().max(1000).default(''),
    landingPageUrl: safeOptionalUrlSchema,
    utmSource: z.string().trim().max(120).default(''),
    utmMedium: z.string().trim().max(120).default(''),
    utmCampaign: z.string().trim().max(160).default(''),
    utmTerm: z.string().trim().max(160).default(''),
    utmContent: z.string().trim().max(160).default(''),
    managerId: z.string().trim().max(80).nullable().optional(),
    platformAccountId: z.string().trim().max(80).nullable().optional(),
    notes: z.string().trim().max(4000).default(''),
  })
  .refine(
    (d) => !d.endDate || d.endDate >= d.startDate,
    { message: 'End date cannot be earlier than start date.', path: ['endDate'] }
  );

export const updateMarketingCampaignSchema = z
  .object({
    campaignId: z.string().trim().min(1).max(80),
    name: z.string().trim().min(2).max(180).optional(),
    description: z.string().trim().max(4000).optional(),
    platform: marketingPlatformSchema.optional(),
    objective: z.string().trim().min(2).max(80).optional(),
    status: marketingCampaignStatusSchema.optional(),
    budgetAmount: z.number().min(0).max(1_000_000_000).optional(),
    startDate: z.string().regex(ISO_DATE_RE).optional(),
    endDate: z.string().regex(ISO_DATE_RE).nullable().optional(),
    targetAudience: z.string().trim().max(1000).optional(),
    landingPageUrl: safeOptionalUrlSchema.optional(),
    utmSource: z.string().trim().max(120).optional(),
    utmMedium: z.string().trim().max(120).optional(),
    utmCampaign: z.string().trim().max(160).optional(),
    utmTerm: z.string().trim().max(160).optional(),
    utmContent: z.string().trim().max(160).optional(),
    managerId: z.string().trim().max(80).nullable().optional(),
    notes: z.string().trim().max(4000).optional(),
  })
  .refine(
    (d) => !d.endDate || !d.startDate || d.endDate >= d.startDate,
    { message: 'End date cannot be earlier than start date.', path: ['endDate'] }
  );

export const recordCampaignMetricSchema = z.object({
  campaignId: z.string().trim().min(1).max(80),
  metricDate: z.string().regex(ISO_DATE_RE, 'Metric date must be YYYY-MM-DD.'),
  impressions: z.number().int().min(0).max(1_000_000_000),
  reach: z.number().int().min(0).max(1_000_000_000).default(0),
  clicks: z.number().int().min(0).max(1_000_000_000),
  spendAmount: z.number().min(0).max(1_000_000_000),
  leadsCount: z.number().int().min(0).max(1_000_000),
  conversionsCount: z.number().int().min(0).max(1_000_000),
  revenueAmount: z.number().min(0).max(1_000_000_000).default(0),
});

export const leadsQuerySchema = z.object({
  attributionModel: marketingAttributionModelSchema.default('LAST_TOUCH'),
  campaignId: z.string().trim().max(80).default('ALL'),
  stage: z.union([z.literal('ALL'), marketingLeadStageSchema]).default('ALL'),
  search: z.string().trim().max(120).default(''),
  unattributedOnly: z.boolean().default(false),
  page: z.number().int().min(1).max(1000).default(1),
  pageSize: z.number().int().min(1).max(100).default(25),
});

export const upsertAttributionSchema = z.object({
  attributionId: z.string().trim().max(80).optional(),
  campaignId: z.string().trim().max(80).nullable().optional(),
  utmSource: z.string().trim().max(120).default(''),
  utmMedium: z.string().trim().max(120).default(''),
  utmCampaign: z.string().trim().max(160).default(''),
  utmTerm: z.string().trim().max(160).default(''),
  utmContent: z.string().trim().max(160).default(''),
  landingPage: safeOptionalUrlSchema,
  referrer: z.string().trim().max(500).default(''),
  attributionModel: marketingAttributionModelSchema.default('LAST_TOUCH'),
  leadStage: marketingLeadStageSchema.default('NEW'),
  externalLeadId: z.string().trim().max(120).nullable().optional(),
  externalLeadName: z.string().trim().min(1, 'Lead label/reference is required.').max(180),
  crmDealId: z.string().trim().max(120).nullable().optional(),
  driveClientId: z.string().trim().max(80).nullable().optional(),
  ownerId: z.string().trim().max(80).nullable().optional(),
  attributedRevenueAmount: z.number().min(0).max(1_000_000_000).default(0),
  leadCreatedDate: z.string().regex(ISO_DATE_RE).optional(),
});

export const upsertBudgetSchema = z.object({
  campaignId: z.string().trim().min(1).max(80),
  periodMonth: z.string().regex(PERIOD_MONTH_RE, 'Month must be YYYY-MM.'),
  plannedBudgetAmount: z.number().min(0).max(1_000_000_000),
  actualSpendAmount: z.number().min(0).max(1_000_000_000),
  attributedRevenueAmount: z.number().min(0).max(1_000_000_000).default(0),
  notes: z.string().trim().max(1000).default(''),
});

export const triggerPlatformSyncSchema = z.object({
  platform: z.enum(['GOOGLE_ADS', 'META_ADS']),
  platformAccountId: z.string().trim().min(1).max(80),
  dateFrom: z.string().regex(ISO_DATE_RE),
  dateTo: z.string().regex(ISO_DATE_RE),
  idempotencyKey: z.string().trim().min(8).max(120).optional(),
});

export const selectPlatformSubAccountSchema = z.object({
  platformAccountId: z.string().trim().min(1).max(80),
  externalAccountId: z.string().trim().min(1).max(120).optional(),
  accountName: z.string().trim().min(1).max(180).optional(),
  facebookPageId: z.string().trim().max(120).nullable().optional(),
  facebookPageName: z.string().trim().max(180).nullable().optional(),
  managerAccountId: z.string().trim().max(120).nullable().optional(),
});

export const reportQuerySchema = z.object({
  reportType: z
    .enum([
      'CAMPAIGN_PERFORMANCE',
      'GOOGLE_ADS',
      'META_ADS',
      'LEAD_ATTRIBUTION',
      'MARKETING_SPEND',
      'ROI_ROAS',
      'MONTHLY_SUMMARY',
    ])
    .default('CAMPAIGN_PERFORMANCE'),
  dateFrom: z.string().regex(ISO_DATE_RE).optional(),
  dateTo: z.string().regex(ISO_DATE_RE).optional(),
  platform: z.union([z.literal('ALL'), marketingPlatformSchema]).default('ALL'),
});
