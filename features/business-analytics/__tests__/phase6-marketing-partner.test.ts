import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import type { AuthUser } from '@/lib/rbac';
import {
  buildAnalyticsPortalAccessContext,
  resolveAnalyticsPortalAuthorizationForUser,
} from '@/features/business-analytics/lib/authorization';
import {
  buildPhase6CsvFromComputed,
  computeMarketingAnalytics,
  computePartnerAnalytics,
  evaluateMarketingIntegrationReadiness,
  generatePhase6CsvExport,
  resolveAnalyticsDateRange,
} from '@/features/business-analytics/services';
import type { AnalyticsPortalPermissionKey } from '@/features/business-analytics/types';

function makeAuthUser(overrides: Partial<AuthUser> = {}): AuthUser {
  return {
    id: 'user-p6',
    workspaceId: 'ws-p6',
    name: 'Growth Analyst',
    email: 'growth@arthovista.in',
    loginRole: 'Finance',
    roleTitle: 'Growth Lead',
    roleId: 'role-growth',
    roleName: 'MANAGER',
    isAdmin: false,
    isSystemRole: false,
    departmentId: 'dept-1',
    departmentName: 'Growth',
    teamId: null,
    managerId: null,
    teamLeadId: null,
    employeeCode: 'AV-601',
    employmentType: 'FULL_TIME',
    phone: '',
    onboardingStatus: 'COMPLETED',
    offboardedAt: null,
    deletedAt: null,
    tokenVersion: 1,
    status: 'ACTIVE',
    availability: 'AVAILABLE',
    avatarColor: '#635BDB',
    initials: 'GA',
    location: 'India',
    joinedDate: '2026-01-01',
    bio: '',
    permissions: [],
    memberProjectIds: new Set<string>(),
    ownedProjectIds: new Set<string>(),
    assignedTaskProjectIds: new Set<string>(),
    directLeadReportIds: new Set<string>(),
    directManagerReportIds: new Set<string>(),
    ...overrides,
  };
}

test('Marketing calculation engine computes spend, CPL, CAC, ROAS, ROI, conversion rate, and enforces strict attribution rules', () => {
  const dateRange = resolveAnalyticsDateRange({
    preset: 'THIS_MONTH',
    timezone: 'UTC',
    fiscalYearStartMonth: 4,
    comparePreviousPeriod: true,
    referenceDate: new Date('2026-05-15T10:00:00.000Z'),
  });

  const result = computeMarketingAnalytics({
    dataSourceImplemented: true,
    campaigns: [
      {
        id: 'cmp-1',
        code: 'CMP-META-1',
        name: '=SummerGSTLeadGen', // Formula probe
        platform: 'META_ADS',
        status: 'ACTIVE',
        startDate: '2026-05-01',
        endDate: null,
      },
      {
        id: 'cmp-2',
        code: 'CMP-GADS-1',
        name: 'Audit Search',
        platform: 'GOOGLE_ADS',
        status: 'PAUSED',
        startDate: '2026-04-01',
        endDate: null,
      },
    ],
    spends: [
      // May: 10,000 INR on cmp-1, 10,000 INR on cmp-2 => 20,000 INR total
      { id: 'sp-1', campaignId: 'cmp-1', isoDate: '2026-05-03', spendPaise: 1_000_000 },
      { id: 'sp-2', campaignId: 'cmp-2', isoDate: '2026-05-04', spendPaise: 1_000_000 },
      // Previous month (Apr 2026) spend for comparison check: 5,000 INR
      { id: 'sp-prev', campaignId: 'cmp-2', isoDate: '2026-04-10', spendPaise: 500_000 },
    ],
    leads: [
      // 4 attributed leads in May (3 on cmp-1, 1 on cmp-2), 2 converted clients
      { id: 'l-1', campaignId: 'cmp-1', isoDate: '2026-05-05', convertedClientId: 'cli-1' },
      { id: 'l-2', campaignId: 'cmp-1', isoDate: '2026-05-06', convertedClientId: 'cli-2' },
      { id: 'l-3', campaignId: 'cmp-1', isoDate: '2026-05-07', convertedClientId: null },
      { id: 'l-4', campaignId: 'cmp-2', isoDate: '2026-05-08', convertedClientId: null },
      // Unattributed lead (`campaignId: null`) MUST NOT enter campaign metrics!
      { id: 'l-unattr', campaignId: null, isoDate: '2026-05-09', convertedClientId: 'cli-99' },
    ],
    attributions: [
      // Explicit campaignId attribution: Rs 60,000 revenue from cmp-1 -> Total ROAS = 60k / 20k = 3.0x, ROI = (60k - 20k)/20k = +200%
      {
        campaignId: 'cmp-1',
        clientId: 'cli-1',
        attributedRevenuePaise: 6_000_000,
        attributedIsoDate: '2026-05-10',
      },
      // Out of range April attribution -> excluded from May
      {
        campaignId: 'cmp-2',
        clientId: 'cli-old',
        attributedRevenuePaise: 9_000_000,
        attributedIsoDate: '2026-04-12',
      },
    ],
    integrations: evaluateMarketingIntegrationReadiness({ env: {} }),
    dateRange,
    granularity: 'MONTHLY',
    currency: 'INR',
    hasFinancePortalAccess: true,
    canExportReports: true,
  });

  const kpi = (id: string) => result.kpis.find((k) => k.id === id);

  assert.equal(result.dataAvailable, true);
  assert.equal(kpi('total_campaigns')?.value, 2);
  assert.equal(kpi('active_campaigns')?.value, 1);
  assert.equal(kpi('total_ad_spend')?.value, 2_000_000); // Rs 20,000
  assert.equal(kpi('leads_generated')?.value, 4); // l-unattr excluded
  assert.equal(kpi('cost_per_lead')?.value, 500_000); // 20k / 4 = Rs 5,000
  assert.equal(kpi('client_acquisition_cost')?.value, 1_000_000); // 20k / 2 = Rs 10,000
  assert.equal(kpi('attributed_revenue')?.value, 6_000_000); // Rs 60,000
  assert.equal(kpi('roas_ratio')?.value, 3); // 3.00x
  assert.equal(kpi('campaign_conversion_rate')?.value, 50); // 2 / 4 = 50.0%
  assert.equal(kpi('campaign_roi_percent')?.value, 200); // ((60k - 20k) / 20k) * 100 = 200%

  // Formula escaping in Marketing CSV
  const csv = buildPhase6CsvFromComputed({
    dataset: 'MARKETING_CAMPAIGNS',
    marketing: result,
    partner: null,
  });
  assert.ok(csv.csvContent.includes(`"'=SummerGSTLeadGen"`));
  assert.equal(csv.rowCount, 2);
});

test('Partner calculation engine computes referrals, conversions, revenue attribution, commissions, and enforces Finance gating', () => {
  const dateRange = resolveAnalyticsDateRange({
    preset: 'THIS_MONTH',
    timezone: 'UTC',
    fiscalYearStartMonth: 4,
    comparePreviousPeriod: false,
    referenceDate: new Date('2026-05-15T10:00:00.000Z'),
  });

  const baseArgs = {
    dataSourceImplemented: true,
    partners: [
      {
        id: 'prt-1',
        code: 'PRT-01',
        name: '+ApexAssociates', // Formula probe
        partnerType: 'CA_FIRM',
        status: 'ACTIVE',
        joinedIsoDate: '2026-05-02',
      },
      {
        id: 'prt-2',
        code: 'PRT-02',
        name: 'Channel Two',
        partnerType: 'CONSULTANT',
        status: 'PENDING',
        joinedIsoDate: '2026-03-10',
      },
    ],
    referrals: [
      {
        id: 'ref-1',
        partnerId: 'prt-1',
        referralDateIso: '2026-05-05',
        status: 'CONVERTED',
        convertedClientId: 'cli-1',
      },
      {
        id: 'ref-2',
        partnerId: 'prt-1',
        referralDateIso: '2026-05-08',
        status: 'QUALIFIED',
        convertedClientId: null,
      },
    ],
    revenueLinks: [
      {
        partnerId: 'prt-1',
        clientId: 'cli-1',
        bookedPaise: 10_000_000, // Rs 1,00,000
        collectedNetPaise: 7_500_000, // Rs 75,000
        attributedIsoDate: '2026-05-06',
      },
    ],
    commissions: [
      {
        id: 'com-1',
        partnerId: 'prt-1',
        status: 'PAID',
        amountPaise: 500_000, // Rs 5,000
        earnedIsoDate: '2026-05-06',
        paidIsoDate: '2026-05-12',
      },
      {
        id: 'com-2',
        partnerId: 'prt-1',
        status: 'APPROVED',
        amountPaise: 250_000, // Rs 2,500 payable
        earnedIsoDate: '2026-05-07',
        paidIsoDate: null,
      },
      {
        id: 'com-can',
        partnerId: 'prt-1',
        status: 'CANCELLED',
        amountPaise: 999_000, // Must NOT count in pending or paid
        earnedIsoDate: '2026-05-08',
        paidIsoDate: null,
      },
    ],
    dateRange,
    currency: 'INR',
    canExportReports: true,
  };

  // With Finance access -> full figures
  const finPartner = computePartnerAnalytics({
    ...baseArgs,
    hasFinancePortalAccess: true,
  });
  const fkpi = (id: string) => finPartner.kpis.find((k) => k.id === id);

  assert.equal(fkpi('total_partners')?.value, 2);
  assert.equal(fkpi('active_partners')?.value, 1);
  assert.equal(fkpi('new_partners')?.value, 1);
  assert.equal(fkpi('referrals_generated')?.value, 2);
  assert.equal(fkpi('partner_clients_acquired')?.value, 1);
  assert.equal(fkpi('partner_attributed_revenue')?.value, 10_000_000);
  assert.equal(fkpi('pending_commissions')?.value, 250_000);
  assert.equal(fkpi('paid_commissions')?.value, 500_000);
  assert.equal(fkpi('partner_conversion_rate')?.value, 50); // 1/2 = 50%

  const partnerCsv = buildPhase6CsvFromComputed({
    dataset: 'PARTNER_PERFORMANCE',
    marketing: null,
    partner: finPartner,
  });
  assert.ok(partnerCsv.csvContent.includes(`"'+ApexAssociates"`));

  // Without Finance access -> monetary revenue & commissions strictly null & PARTNER_COMMISSIONS export rejected (403)
  const restrictedPartner = computePartnerAnalytics({
    ...baseArgs,
    hasFinancePortalAccess: false,
  });
  assert.equal(
    restrictedPartner.kpis.find((k) => k.id === 'partner_attributed_revenue')
      ?.formattedValue,
    'Restricted'
  );
  assert.ok(
    restrictedPartner.partners.every(
      (p) =>
        p.bookedRevenuePaise === null &&
        p.commissionPayablePaise === null &&
        p.commissionPaidPaise === null
    )
  );
  assert.throws(
    () =>
      buildPhase6CsvFromComputed({
        dataset: 'PARTNER_COMMISSIONS',
        marketing: null,
        partner: restrictedPartner,
      }),
    /Finance module authorization/
  );
});

test('Missing-source handling returns explicit Unavailable notices without fake spend, referrals, or attribution', () => {
  const dateRange = resolveAnalyticsDateRange({
    preset: 'THIS_MONTH',
    timezone: 'UTC',
    fiscalYearStartMonth: 4,
    comparePreviousPeriod: false,
    referenceDate: new Date('2026-05-15T10:00:00.000Z'),
  });

  const missingMkt = computeMarketingAnalytics({
    dataSourceImplemented: false,
    campaigns: [],
    spends: [],
    leads: [],
    attributions: [],
    integrations: evaluateMarketingIntegrationReadiness({ env: {} }),
    dateRange,
    granularity: 'MONTHLY',
    currency: 'INR',
    hasFinancePortalAccess: true,
    canExportReports: true,
  });
  assert.equal(missingMkt.dataAvailable, false);
  assert.equal(
    missingMkt.unavailableReason,
    'Not Available — Marketing data source not implemented'
  );
  assert.ok(
    missingMkt.kpis.every(
      (k) => k.status === 'UNAVAILABLE' && k.value === null
    )
  );

  const missingPrt = computePartnerAnalytics({
    dataSourceImplemented: false,
    partners: [],
    referrals: [],
    revenueLinks: [],
    commissions: [],
    dateRange,
    currency: 'INR',
    hasFinancePortalAccess: true,
    canExportReports: true,
  });
  assert.equal(missingPrt.dataAvailable, false);
  assert.equal(
    missingPrt.unavailableReason,
    'Not Available — Partner Management data source not implemented'
  );
  assert.ok(
    missingPrt.kpis.every(
      (k) => k.status === 'UNAVAILABLE' && k.value === null
    )
  );
});

test('Integration readiness never leaks secrets or tokens even when env variables are configured', () => {
  const secretProbeEnv: Record<string, string | undefined> = {
    META_ADS_ACCESS_TOKEN: 'EAAB-SUPER-SECRET-META-TOKEN',
    META_AD_ACCOUNT_ID: 'act_999111',
    GOOGLE_ADS_DEVELOPER_TOKEN: 'GADS-SECRET-DEV-TOKEN',
    GOOGLE_ADS_CUSTOMER_ID: '123-456-7890',
    WHATSAPP_CLOUD_API_TOKEN: 'EAAG-SECRET-WA-TOKEN',
    WHATSAPP_PHONE_NUMBER_ID: '100200300400',
    WHATSAPP_BUSINESS_ACCOUNT_ID: 'waba-secret-id',
    WHATSAPP_WEBHOOK_VERIFY_TOKEN: 'wa-verify-secret',
    WHATSAPP_APP_SECRET: 'wa-app-secret-xyz',
    FINANCE_EMAIL_PROVIDER: 'RESEND',
    EMAIL_API_KEY: 're_super_secret_email_key',
    EMAIL_FROM_ADDRESS: 'billing@arthovista.in',
  };

  const readiness = evaluateMarketingIntegrationReadiness({
    env: secretProbeEnv,
    driveIntegrationStatus: 'CONNECTED',
    whatsappDeliveryCount: 12,
    emailDeliveryCount: 30,
  });

  const serialized = JSON.stringify(readiness);
  for (const secret of [
    'EAAB-SUPER-SECRET-META-TOKEN',
    'GADS-SECRET-DEV-TOKEN',
    'EAAG-SECRET-WA-TOKEN',
    'wa-verify-secret',
    'wa-app-secret-xyz',
    're_super_secret_email_key',
    '100200300400',
  ]) {
    assert.ok(
      !serialized.includes(secret),
      `Secret leaked in integration readiness output: ${secret}`
    );
  }

  const wa = readiness.find((r) => r.id === 'whatsapp_cloud');
  assert.equal(wa?.connectionStatus, 'CONFIGURED_LIMITED_SCOPE');
  assert.equal(wa?.supportsMarketingAttribution, false);
});

test('Workspace isolation & RBAC strictly govern Phase 6 CSV export authorization', async () => {
  const dateRange = resolveAnalyticsDateRange({
    preset: 'THIS_MONTH',
    timezone: 'UTC',
    fiscalYearStartMonth: 4,
    comparePreviousPeriod: false,
    referenceDate: new Date('2026-05-15T10:00:00.000Z'),
  });

  const user = makeAuthUser({
    workspaceId: 'ws-a',
    permissions: [
      'analytics.portal.view',
      'analytics.marketing.view',
      'analytics.reports.export',
    ],
  });

  // Cross-workspace block
  const wsDenied = resolveAnalyticsPortalAuthorizationForUser(user, 'ws-b');
  assert.equal(wsDenied.authorized, false);

  // User lacks analytics.partner.view -> Partner CSV MUST fail 403 even before DB access
  const ctx = buildAnalyticsPortalAccessContext(
    user,
    [
      'analytics.portal.view',
      'analytics.marketing.view',
      'analytics.reports.export',
    ] as AnalyticsPortalPermissionKey[],
    'ws-a',
    'WS A'
  );
  await assert.rejects(
    () =>
      generatePhase6CsvExport({
        user,
        context: ctx,
        dataset: 'PARTNER_PERFORMANCE',
        dateRange,
        granularity: 'MONTHLY',
      }),
    /analytics\.partner\.view/
  );

  // User lacks analytics.reports.export -> Marketing CSV MUST fail 403
  const noExportCtx = buildAnalyticsPortalAccessContext(
    user,
    [
      'analytics.portal.view',
      'analytics.marketing.view',
    ] as AnalyticsPortalPermissionKey[],
    'ws-a',
    'WS A'
  );
  await assert.rejects(
    () =>
      generatePhase6CsvExport({
        user,
        context: noExportCtx,
        dataset: 'MARKETING_CAMPAIGNS',
        dateRange,
        granularity: 'MONTHLY',
      }),
    /Missing analytics\.reports\.export/
  );
});

test('Phase 6 marketing-partner server actions export only async functions or types', () => {
  const filePath = path.resolve(
    process.cwd(),
    'features/business-analytics/actions/marketing-partner.actions.ts'
  );
  const source = fs.readFileSync(filePath, 'utf8');
  for (const line of source.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('export ')) continue;
    const valid =
      trimmed.startsWith('export async function ') ||
      trimmed.startsWith('export type ') ||
      trimmed.startsWith('export interface ');
    assert.ok(
      valid,
      `Disallowed non-async export in "use server" module: ${trimmed}`
    );
  }
});
