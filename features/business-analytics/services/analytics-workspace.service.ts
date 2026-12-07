import { cache } from 'react';
import { prisma } from '@/lib/prisma';
import { inspectEmailConfig } from '@/features/finance/services/email.service';
import { inspectWhatsAppConfig } from '@/features/finance/services/whatsapp.service';
import { ANALYTICS_PORTAL_ROUTES, SUGGESTED_ANALYTICS_ROLE_TEMPLATES } from '../constants';
import type {
  AnalyticsDataSourceStatus,
  AnalyticsDomainKey,
  AnalyticsOverviewFoundationDTO,
  AnalyticsPortalAccessContextDTO,
  AnalyticsSettingsFoundationDTO,
  AnalyticsWorkspaceReadinessDTO,
} from '../types';
import { ANALYTICS_CONFIDENTIAL_GUARDRAILS } from './analytics-access.service';
import {
  ANALYTICS_DATA_SOURCE_CATALOG,
  enrichDataSourcesWithSafeWorkspaceCounts,
  filterDataSources,
  summarizeDataSourceStatuses,
} from './analytics-data-source.service';

export interface AnalyticsWorkspaceDefaults {
  workspaceId: string;
  workspaceName: string;
  defaultCurrency: string;
  timezone: string;
  fiscalYearStartMonth: number;
  integrations: {
    razorpayConfigured: boolean;
    whatsappConfigured: boolean;
    emailConfigured: boolean;
    googleDriveConfigured: boolean;
  };
}

export const resolveAnalyticsWorkspaceDefaults = cache(
  async (workspaceId: string): Promise<AnalyticsWorkspaceDefaults> => {
    const [workspaceSettings, financeProfile, googleDriveCount] =
      await Promise.all([
        prisma.workspaceSettings.findUnique({
          where: { id: workspaceId },
          select: {
            id: true,
            workspaceName: true,
            timezone: true,
          },
        }),
        prisma.financeProfile.findUnique({
          where: { workspaceId },
          select: {
            defaultCurrency: true,
            timezone: true,
          },
        }),
        prisma.driveGoogleIntegration.count({
          where: { workspaceId },
        }),
      ]);

    const razorpayConfigured = Boolean(
      process.env.RAZORPAY_KEY_ID?.trim() &&
        process.env.RAZORPAY_KEY_SECRET?.trim()
    );
    const whatsappConfigured = inspectWhatsAppConfig().isConfigured;
    const emailConfigured = inspectEmailConfig().isConfigured;

    return {
      workspaceId,
      workspaceName: workspaceSettings?.workspaceName || 'ArthoVista Workspace',
      defaultCurrency: financeProfile?.defaultCurrency || 'INR',
      timezone:
        financeProfile?.timezone ||
        workspaceSettings?.timezone ||
        'Asia/Kolkata',
      fiscalYearStartMonth: 4, // Standard Indian FY (April - March)
      integrations: {
        razorpayConfigured,
        whatsappConfigured,
        emailConfigured,
        googleDriveConfigured: googleDriveCount > 0,
      },
    };
  }
);

export async function loadAnalyticsOverviewFoundation(
  context: AnalyticsPortalAccessContextDTO,
  filters: {
    status?: AnalyticsDataSourceStatus | 'ALL';
    domain?: AnalyticsDomainKey | 'ALL';
    search?: string;
  } = {},
  preloadedDefaults?: AnalyticsWorkspaceDefaults
): Promise<AnalyticsOverviewFoundationDTO> {
  const [defaults, enrichedSources] = await Promise.all([
    preloadedDefaults
      ? Promise.resolve(preloadedDefaults)
      : resolveAnalyticsWorkspaceDefaults(context.workspaceId),
    enrichDataSourcesWithSafeWorkspaceCounts(
      context.workspaceId,
      context.grantedPermissions,
      filterDataSources(ANALYTICS_DATA_SOURCE_CATALOG, filters)
    ),
  ]);

  const permSet = new Set(context.grantedPermissions);
  const authorizedRouteCount = ANALYTICS_PORTAL_ROUTES.filter((route) =>
    permSet.has(route.requiredPermission)
  ).length;

  const readiness: AnalyticsWorkspaceReadinessDTO = {
    workspaceId: defaults.workspaceId,
    workspaceName: defaults.workspaceName,
    defaultCurrency: defaults.defaultCurrency,
    timezone: defaults.timezone,
    fiscalYearStartMonth: defaults.fiscalYearStartMonth,
    statusCounts: summarizeDataSourceStatuses(ANALYTICS_DATA_SOURCE_CATALOG),
    authorizedRouteCount,
    totalRouteCount: ANALYTICS_PORTAL_ROUTES.length,
    checkedAt: new Date().toISOString(),
  };

  return {
    readiness,
    sources: enrichedSources,
    roleTemplates: SUGGESTED_ANALYTICS_ROLE_TEMPLATES.map((t) => ({
      ...t,
      recommendedPermissions: [...t.recommendedPermissions],
    })),
  };
}

export async function loadAnalyticsSettingsFoundation(
  context: AnalyticsPortalAccessContextDTO
): Promise<AnalyticsSettingsFoundationDTO> {
  const [defaults, enrichedSources] = await Promise.all([
    resolveAnalyticsWorkspaceDefaults(context.workspaceId),
    enrichDataSourcesWithSafeWorkspaceCounts(
      context.workspaceId,
      context.grantedPermissions,
      ANALYTICS_DATA_SOURCE_CATALOG
    ),
  ]);

  return {
    workspaceId: defaults.workspaceId,
    workspaceName: defaults.workspaceName,
    defaultCurrency: defaults.defaultCurrency,
    timezone: defaults.timezone,
    fiscalYearStartMonth: defaults.fiscalYearStartMonth,
    razorpayConfigured: defaults.integrations.razorpayConfigured,
    whatsappConfigured: defaults.integrations.whatsappConfigured,
    emailConfigured: defaults.integrations.emailConfigured,
    googleDriveConfigured: defaults.integrations.googleDriveConfigured,
    sources: enrichedSources,
    roleTemplates: SUGGESTED_ANALYTICS_ROLE_TEMPLATES.map((t) => ({
      ...t,
      recommendedPermissions: [...t.recommendedPermissions],
    })),
    confidentialGuardrails: ANALYTICS_CONFIDENTIAL_GUARDRAILS.map((g) => ({
      ...g,
    })),
  };
}
