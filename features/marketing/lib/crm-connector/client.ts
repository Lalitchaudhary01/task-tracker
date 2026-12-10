import { prisma } from '@/lib/prisma';
import type { PlatformConnectionReadinessDTO } from '../../types';

export interface SalesCrmEnvConfig {
  apiUrl: string;
  apiKey: string;
  webhookSecret: string;
  missingVars: string[];
  configured: boolean;
}

export function inspectSalesCrmConnectorConfig(
  env: Record<string, string | undefined> = process.env
): SalesCrmEnvConfig {
  const apiUrl = env.SALES_CRM_API_URL?.trim() || '';
  const apiKey = env.SALES_CRM_API_KEY?.trim() || '';
  const webhookSecret = env.MARKETING_ATTRIBUTION_WEBHOOK_SECRET?.trim() || '';

  const missingVars: string[] = [];
  if (!apiUrl) missingVars.push('SALES_CRM_API_URL');
  if (!apiKey) missingVars.push('SALES_CRM_API_KEY');

  return {
    apiUrl,
    apiKey,
    webhookSecret,
    missingVars,
    configured: Boolean(apiUrl && apiKey),
  };
}

export function evaluateSalesCrmReadiness(
  linkedDealsCount: number,
  env: Record<string, string | undefined> = process.env
): PlatformConnectionReadinessDTO {
  const cfg = inspectSalesCrmConnectorConfig(env);
  if (cfg.configured) {
    return {
      platform: 'SALES_CRM',
      label: 'Sales CRM Attribution Bridge',
      envConfigured: true,
      oauthConfigured: true,
      missingEnvKeys: [],
      connectedAccountsCount: linkedDealsCount,
      status: 'CONNECTED',
      statusDetail: `External Sales CRM bridge configured (${linkedDealsCount} linked records in workspace).`,
      requirementsNotice:
        'Stores MarketingAttribution links (`externalLeadId`, `crmDealId`, `driveClientId`) without duplicating CRM leads.',
    };
  }

  return {
    platform: 'SALES_CRM',
    label: 'Sales CRM Attribution Bridge',
    envConfigured: false,
    oauthConfigured: false,
    missingEnvKeys: cfg.missingVars,
    connectedAccountsCount: linkedDealsCount,
    status: 'CONFIGURATION_REQUIRED',
    statusDetail:
      'External Sales CRM API not configured. Internal DriveClient & PaymentSchedule.crmDealId references remain linkable locally.',
    requirementsNotice:
      'Set SALES_CRM_API_URL + SALES_CRM_API_KEY for automated read-only Sales CRM lead pulls, or use `/api/marketing/attribution/ingest`.',
  };
}

export async function listWorkspaceFinanceCrmDealRefs(workspaceId: string) {
  return prisma.paymentSchedule.findMany({
    where: {
      workspaceId,
      crmDealId: { not: null },
    },
    select: {
      crmDealId: true,
      clientId: true,
      client: { select: { name: true } },
    },
    take: 50,
    orderBy: { createdAt: 'desc' },
  });
}
