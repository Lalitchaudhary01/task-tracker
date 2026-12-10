import type {
  MarketingCampaignStatusType,
  MarketingLeadStageType,
  MarketingPlatformType,
} from '../types';

export const MARKETING_PLATFORM_LABELS: Record<MarketingPlatformType, string> = {
  GOOGLE_ADS: 'Google Ads',
  META_ADS: 'Meta Ads',
  LINKEDIN_ADS: 'LinkedIn Ads',
  ORGANIC: 'Organic',
  OTHER: 'Other',
};

export const MARKETING_STATUS_LABELS: Record<MarketingCampaignStatusType, string> = {
  DRAFT: 'Draft',
  ACTIVE: 'Active',
  PAUSED: 'Paused',
  COMPLETED: 'Completed',
  ARCHIVED: 'Archived',
};

export const MARKETING_LEAD_STAGE_LABELS: Record<MarketingLeadStageType, string> = {
  NEW: 'New',
  QUALIFIED: 'Qualified',
  CONVERTED: 'Converted',
  LOST: 'Lost',
  UNKNOWN: 'Unknown',
};

export const MARKETING_OBJECTIVES = [
  'LEAD_GENERATION',
  'WEBSITE_TRAFFIC',
  'CONVERSIONS',
  'BRAND_AWARENESS',
  'RETARGETING',
] as const;

export const ROAS_FORMULA_DISCLOSURE =
  'ROAS = Attributed Revenue / Actual Ad Spend (ratio, e.g. 3.20x). Returns N/A when Spend = 0.';

export const ROI_FORMULA_DISCLOSURE =
  'ROI = ((Attributed Revenue - Actual Ad Spend) / Actual Ad Spend) * 100 (%). Never mixed with ROAS.';
