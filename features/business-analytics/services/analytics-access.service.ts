import { ANALYTICS_PORTAL_ROUTES, SUGGESTED_ANALYTICS_ROLE_TEMPLATES } from '../constants';
import type {
  AnalyticsPortalAccessContextDTO,
  AnalyticsPortalPermissionKey,
  AnalyticsRoleTemplateSpec,
  AnalyticsRouteItem,
} from '../types';

export interface AnalyticsConfidentialGuardrail {
  area: string;
  rule: string;
  requiredExplicitPermission: string;
}

export const ANALYTICS_CONFIDENTIAL_GUARDRAILS: readonly AnalyticsConfidentialGuardrail[] =
  [
    {
      area: 'Password Manager Zero-Knowledge Vault',
      rule: 'Vault items, encrypted secrets, Master Password verifiers, Secret Keys, and TOTP tables are permanently excluded from all analytics queries and exports.',
      requiredExplicitPermission: 'Never Accessible (Hard Isolation)',
    },
    {
      area: 'HR Confidential Documents & Salary Files',
      rule: 'EmployeeDocument records (SALARY_SLIPS, APPRAISAL_LETTERS, BANK_DETAILS, ID_PROOFS) are blocked in MIS analytics unless the caller explicitly holds HR document permissions.',
      requiredExplicitPermission: 'hr.documents.view / hr.documents.manage',
    },
    {
      area: 'Employee Exit & Offboarding Reasons',
      rule: 'OffboardingCase.exitReason and exit-interview notes are masked unless the caller explicitly holds HR offboarding permissions.',
      requiredExplicitPermission: 'hr.offboarding.view / hr.offboarding.manage',
    },
    {
      area: 'External Provider Tokens & Payment Webhooks',
      rule: 'Google Drive OAuth tokens (DriveGoogleIntegration) and raw PaymentWebhookEvent / Razorpay API secrets never leave server-side service layers.',
      requiredExplicitPermission: 'Server-Only Secret Isolation',
    },
  ] as const;

export function getAuthorizedAnalyticsRoutes(
  grantedPermissions: readonly AnalyticsPortalPermissionKey[]
): AnalyticsRouteItem[] {
  const permSet = new Set(grantedPermissions);
  return ANALYTICS_PORTAL_ROUTES.filter((route) =>
    permSet.has(route.requiredPermission)
  ).map((route) => ({ ...route }));
}

export function evaluateAnalyticsDomainAccess(
  context: AnalyticsPortalAccessContextDTO
): {
  authorizedRoutes: AnalyticsRouteItem[];
  restrictedRoutes: AnalyticsRouteItem[];
  roleTemplates: AnalyticsRoleTemplateSpec[];
  confidentialGuardrails: AnalyticsConfidentialGuardrail[];
} {
  const permSet = new Set(context.grantedPermissions);
  const authorizedRoutes: AnalyticsRouteItem[] = [];
  const restrictedRoutes: AnalyticsRouteItem[] = [];

  for (const route of ANALYTICS_PORTAL_ROUTES) {
    if (permSet.has(route.requiredPermission)) {
      authorizedRoutes.push({ ...route });
    } else {
      restrictedRoutes.push({ ...route });
    }
  }

  return {
    authorizedRoutes,
    restrictedRoutes,
    roleTemplates: SUGGESTED_ANALYTICS_ROLE_TEMPLATES.map((t) => ({
      ...t,
      recommendedPermissions: [...t.recommendedPermissions],
    })),
    confidentialGuardrails: ANALYTICS_CONFIDENTIAL_GUARDRAILS.map((g) => ({
      ...g,
    })),
  };
}
