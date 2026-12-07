import type {
  AnalyticsPortalPermissionKey,
  AnalyticsRoleTemplateSpec,
  AnalyticsRouteItem,
} from '../types';

export const ANALYTICS_PORTAL_BASE_PATH = '/analytics';

export const ANALYTICS_PORTAL_PERMISSION_KEYS: readonly AnalyticsPortalPermissionKey[] =
  [
    'analytics.portal.view',
    'analytics.overview.view',
    'analytics.revenue.view',
    'analytics.sales.view',
    'analytics.marketing.view',
    'analytics.employee.view',
    'analytics.service.view',
    'analytics.collections.view',
    'analytics.operations.view',
    'analytics.partner.view',
    'analytics.reports.view',
    'analytics.reports.export',
    'analytics.reports.manage',
    'analytics.schedules.view',
    'analytics.schedules.manage',
    'analytics.schedules.execute',
    'analytics.goals.manage',
    'analytics.settings.manage',
  ] as const;

export const ANALYTICS_PORTAL_ROUTES: readonly AnalyticsRouteItem[] = [
  {
    key: 'overview',
    label: 'Overview',
    href: '/analytics',
    group: 'CORE',
    requiredPermission: 'analytics.overview.view',
    description:
      'Executive summary, portal readiness, and authorized domain snapshots.',
  },
  {
    key: 'revenue',
    label: 'Revenue Analytics',
    href: '/analytics/revenue',
    group: 'DOMAINS',
    requiredPermission: 'analytics.revenue.view',
    domainKey: 'finance',
    description:
      'Invoiced commitments, payment capture, refunds, and contract value trends.',
  },
  {
    key: 'sales',
    label: 'Sales Analytics',
    href: '/analytics/sales',
    group: 'DOMAINS',
    requiredPermission: 'analytics.sales.view',
    domainKey: 'crm_leads',
    description:
      'Lead pipeline funnel, deal conversion velocity, and telecaller activity.',
  },
  {
    key: 'marketing',
    label: 'Marketing Analytics',
    href: '/analytics/marketing',
    group: 'DOMAINS',
    requiredPermission: 'analytics.marketing.view',
    domainKey: 'marketing',
    description:
      'Campaign performance, lead source attribution, and channel ROI.',
  },
  {
    key: 'employees',
    label: 'Employee Performance',
    href: '/analytics/employees',
    group: 'DOMAINS',
    requiredPermission: 'analytics.employee.view',
    domainKey: 'hr',
    description:
      'Task execution, onboarding/training progress, and non-confidential HR capacity.',
  },
  {
    key: 'services',
    label: 'Service Analytics',
    href: '/analytics/services',
    group: 'DOMAINS',
    requiredPermission: 'analytics.service.view',
    domainKey: 'service_delivery',
    description:
      'Client service delivery milestones, release clearance, and turnaround SLAs.',
  },
  {
    key: 'collections',
    label: 'Collections Analytics',
    href: '/analytics/collections',
    group: 'DOMAINS',
    requiredPermission: 'analytics.collections.view',
    domainKey: 'finance',
    description:
      'Installment aging buckets, reminder effectiveness, and overdue recovery.',
  },
  {
    key: 'operations',
    label: 'Operations Analytics',
    href: '/analytics/operations',
    group: 'DOMAINS',
    requiredPermission: 'analytics.operations.view',
    domainKey: 'tasks',
    description:
      'Cross-department workload, overdue tasks, projects, and Drive compliance.',
  },
  {
    key: 'partners',
    label: 'Partner Analytics',
    href: '/analytics/partners',
    group: 'DOMAINS',
    requiredPermission: 'analytics.partner.view',
    domainKey: 'partners',
    description:
      'Partner referral volume, co-delivery attribution, and commission insights.',
  },
  {
    key: 'reports',
    label: 'MIS Reports',
    href: '/analytics/reports',
    group: 'MIS_GOVERNANCE',
    requiredPermission: 'analytics.reports.view',
    description:
      'Standardized executive & departmental MIS summary statements.',
  },
  {
    key: 'custom-reports',
    label: 'Custom Reports',
    href: '/analytics/custom-reports',
    group: 'MIS_GOVERNANCE',
    requiredPermission: 'analytics.reports.manage',
    description:
      'Configurable report builder definitions across authorized domains.',
  },
  {
    key: 'goals',
    label: 'Goals & Targets',
    href: '/analytics/goals',
    group: 'MIS_GOVERNANCE',
    requiredPermission: 'analytics.goals.manage',
    description:
      'Department, revenue, collection, and SLA target definitions.',
  },
  {
    key: 'scheduled-reports',
    label: 'Scheduled Reports',
    href: '/analytics/scheduled-reports',
    group: 'MIS_GOVERNANCE',
    requiredPermission: 'analytics.schedules.view',
    description:
      'Recurring executive MIS digests and automated export schedules.',
  },
  {
    key: 'settings',
    label: 'Analytics Settings',
    href: '/analytics/settings',
    group: 'MIS_GOVERNANCE',
    requiredPermission: 'analytics.settings.manage',
    description:
      'Fiscal calendar conventions, RBAC role mapping reference, and data sources.',
  },
] as const;

/**
 * Advisory templates for configuring custom roles via Roles & Permissions (/dashboard/roles).
 * Never used as hardcoded authorization checks on the server or client.
 */
export const SUGGESTED_ANALYTICS_ROLE_TEMPLATES: readonly AnalyticsRoleTemplateSpec[] =
  [
    {
      id: 'founder',
      roleName: 'Founder',
      audience: 'Executive Leadership / Workspace Owner',
      summary: 'Full authorized Business Analytics & MIS Portal access across all domains.',
      recommendedPermissions: [...ANALYTICS_PORTAL_PERMISSION_KEYS],
      restrictedNote:
        'Excludes Password Manager vault secrets and HR salary/document files unless explicit hr.documents.* permissions are granted.',
    },
    {
      id: 'vp',
      roleName: 'VP',
      audience: 'Vice President / Management Leadership',
      summary:
        'Management analytics across revenue, operations, services, employee performance, MIS reports, and targets.',
      recommendedPermissions: [
        'analytics.portal.view',
        'analytics.overview.view',
        'analytics.revenue.view',
        'analytics.sales.view',
        'analytics.marketing.view',
        'analytics.employee.view',
        'analytics.service.view',
        'analytics.collections.view',
        'analytics.operations.view',
        'analytics.partner.view',
        'analytics.reports.view',
        'analytics.reports.export',
        'analytics.goals.manage',
      ],
    },
    {
      id: 'sales_head',
      roleName: 'Sales Head',
      audience: 'Sales & Telecaller Leadership',
      summary: 'Pipeline, sales conversion, partner attribution, and follow-up MIS reports.',
      recommendedPermissions: [
        'analytics.portal.view',
        'analytics.overview.view',
        'analytics.sales.view',
        'analytics.partner.view',
        'analytics.reports.view',
        'analytics.reports.export',
        'analytics.goals.manage',
      ],
    },
    {
      id: 'marketing',
      roleName: 'Marketing',
      audience: 'Growth & Campaign Team',
      summary: 'Campaign analytics, attribution views, and marketing MIS summaries.',
      recommendedPermissions: [
        'analytics.portal.view',
        'analytics.overview.view',
        'analytics.marketing.view',
        'analytics.reports.view',
      ],
    },
    {
      id: 'finance',
      roleName: 'Finance',
      audience: 'Finance & Collections Team',
      summary: 'Revenue, collections aging, contracts, and financial MIS export views.',
      recommendedPermissions: [
        'analytics.portal.view',
        'analytics.overview.view',
        'analytics.revenue.view',
        'analytics.collections.view',
        'analytics.reports.view',
        'analytics.reports.export',
      ],
    },
    {
      id: 'hr',
      roleName: 'HR',
      audience: 'People Operations',
      summary: 'Non-confidential employee performance, onboarding/training, and operations analytics.',
      recommendedPermissions: [
        'analytics.portal.view',
        'analytics.overview.view',
        'analytics.employee.view',
        'analytics.operations.view',
        'analytics.reports.view',
      ],
      restrictedNote:
        'Confidential HR documents and offboarding exit reasons still require explicit hr.documents.view / hr.offboarding.view.',
    },
  ] as const;
