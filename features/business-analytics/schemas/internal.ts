export const ANALYTICS_PRESET_VALUES = [
  'LAST_7_DAYS',
  'LAST_30_DAYS',
  'THIS_MONTH',
  'LAST_MONTH',
  'THIS_QUARTER',
  'THIS_FY',
  'CUSTOM',
] as const;

export const ANALYTICS_DATA_SOURCE_STATUS_VALUES = [
  'AVAILABLE',
  'PARTIALLY_AVAILABLE',
  'NOT_IMPLEMENTED',
  'EXTERNAL_INTEGRATION_REQUIRED',
] as const;

export const ANALYTICS_DOMAIN_VALUES = [
  'crm_leads',
  'clients',
  'finance',
  'hr',
  'tasks',
  'service_delivery',
  'government_schemes',
  'communication',
  'telecaller',
  'marketing',
  'partners',
] as const;
