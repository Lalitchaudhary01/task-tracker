'use client';

import React, { useMemo, useState, useTransition } from 'react';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Database,
  Download,
  PlugZap,
  RefreshCw,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { EmptyState } from '@/components/common/EmptyState';
import { PageHeader } from '@/components/common/PageHeader';
import { triggerBrowserCsvDownload } from '@/lib/utils';
import {
  exportMarketingPartnerCsvAction,
  getMarketingAnalyticsAction,
} from '../../actions';
import type {
  AnalyticsDateRangePreset,
  AnalyticsPortalAccessContextDTO,
  MarketingAnalyticsDTO,
  OperationsTrendGranularity,
  Phase6ExportDataset,
  PlatformIntegrationReadinessDTO,
} from '../../types';
import { formatInrCurrencyPaise } from '../../utils';
import { ExecutiveDashboardSkeleton } from '../executive/ExecutiveDashboardSkeleton';
import { Phase3KpiCard } from '../revenue/Phase3KpiCard';

interface MarketingAnalyticsClientProps {
  context: AnalyticsPortalAccessContextDTO;
  initialData: MarketingAnalyticsDTO;
}

const PRESET_OPTIONS: Array<{ value: AnalyticsDateRangePreset; label: string }> = [
  { value: 'LAST_7_DAYS', label: 'Last 7 days' },
  { value: 'LAST_30_DAYS', label: 'Last 30 days' },
  { value: 'THIS_MONTH', label: 'This month' },
  { value: 'LAST_MONTH', label: 'Last month' },
  { value: 'THIS_QUARTER', label: 'This quarter' },
  { value: 'THIS_FY', label: 'This financial year (Apr–Mar)' },
  { value: 'CUSTOM', label: 'Custom date range' },
];

const CONNECTION_BADGE: Record<
  PlatformIntegrationReadinessDTO['connectionStatus'],
  { label: string; className: string }
> = {
  CONNECTED: {
    label: 'Connected',
    className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  CONFIGURED_LIMITED_SCOPE: {
    label: 'Finance Scope Only',
    className: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  },
  CONFIGURATION_REQUIRED: {
    label: 'Config Incomplete',
    className: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  NOT_CONFIGURED: {
    label: 'Not Configured',
    className: 'bg-slate-100 text-slate-700 border-slate-200',
  },
  NOT_IMPLEMENTED: {
    label: 'Not Implemented',
    className: 'bg-rose-50 text-rose-700 border-rose-200',
  },
};

export function MarketingAnalyticsClient({
  context,
  initialData,
}: MarketingAnalyticsClientProps) {
  const [data, setData] = useState<MarketingAnalyticsDTO>(initialData);
  const [preset, setPreset] = useState<AnalyticsDateRangePreset>(
    initialData.dateRange.preset
  );
  const [customStart, setCustomStart] = useState(
    initialData.dateRange.startDate
  );
  const [customEnd, setCustomEnd] = useState(initialData.dateRange.endDate);
  const [comparePrev, setComparePrev] = useState(
    initialData.dateRange.comparePreviousPeriod
  );
  const [granularity, setGranularity] = useState<OperationsTrendGranularity>(
    initialData.granularity
  );
  const [search, setSearch] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [isPending, startTransition] = useTransition();

  const refreshData = (params: {
    nextPreset: AnalyticsDateRangePreset;
    nextStart?: string;
    nextEnd?: string;
    nextCompare: boolean;
    nextGranularity: OperationsTrendGranularity;
  }) => {
    setErrorMsg(null);
    startTransition(async () => {
      const res = await getMarketingAnalyticsAction({
        workspaceId: context.workspaceId,
        dateRange: {
          preset: params.nextPreset,
          ...(params.nextPreset === 'CUSTOM'
            ? { startDate: params.nextStart, endDate: params.nextEnd }
            : {}),
          comparePreviousPeriod: params.nextCompare,
        },
        granularity: params.nextGranularity,
      });
      if (res.success) {
        setData(res.data);
        setCustomStart(res.data.dateRange.startDate);
        setCustomEnd(res.data.dateRange.endDate);
      } else {
        setErrorMsg(res.error);
      }
    });
  };

  const handleExport = async (dataset: Phase6ExportDataset) => {
    setErrorMsg(null);
    setExporting(true);
    try {
      const res = await exportMarketingPartnerCsvAction({
        workspaceId: context.workspaceId,
        dataset,
        dateRange: {
          preset,
          ...(preset === 'CUSTOM'
            ? { startDate: customStart, endDate: customEnd }
            : {}),
          comparePreviousPeriod: comparePrev,
        },
        granularity,
      });
      if (res.success) {
        triggerBrowserCsvDownload(res.data.csvContent, res.data.fileName);
      } else {
        setErrorMsg(res.error);
      }
    } finally {
      setExporting(false);
    }
  };

  const filteredCampaigns = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.campaigns.filter(
      (c) =>
        !q ||
        c.campaignName.toLowerCase().includes(q) ||
        c.campaignCode.toLowerCase().includes(q) ||
        c.platform.toLowerCase().includes(q)
    );
  }, [data.campaigns, search]);

  if (isPending) {
    return <ExecutiveDashboardSkeleton />;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Marketing Analytics"
        subtitle={`${context.workspaceName} · Campaign acquisition, ad spend efficiency, attribution & platform integration readiness`}
      />

      {/* Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <Calendar className="h-4 w-4 text-slate-400" />
            <select
              aria-label="Marketing date range"
              value={preset}
              onChange={(e) => {
                const next = e.target.value as AnalyticsDateRangePreset;
                setPreset(next);
                if (next !== 'CUSTOM') {
                  refreshData({
                    nextPreset: next,
                    nextCompare: comparePrev,
                    nextGranularity: granularity,
                  });
                }
              }}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700"
            >
              {PRESET_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>

          {preset === 'CUSTOM' && (
            <div className="flex items-center gap-2">
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm text-slate-700"
              />
              <span className="text-xs text-slate-400">to</span>
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm text-slate-700"
              />
              <button
                type="button"
                onClick={() =>
                  refreshData({
                    nextPreset: 'CUSTOM',
                    nextStart: customStart,
                    nextEnd: customEnd,
                    nextCompare: comparePrev,
                    nextGranularity: granularity,
                  })
                }
                className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700"
              >
                Apply
              </button>
            </div>
          )}

          <select
            aria-label="Spend trend granularity"
            value={granularity}
            onChange={(e) => {
              const next = e.target.value as OperationsTrendGranularity;
              setGranularity(next);
              refreshData({
                nextPreset: preset,
                nextStart: customStart,
                nextEnd: customEnd,
                nextCompare: comparePrev,
                nextGranularity: next,
              });
            }}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-700"
          >
            <option value="DAILY">Daily</option>
            <option value="WEEKLY">Weekly</option>
            <option value="MONTHLY">Monthly</option>
          </select>

          <label className="flex items-center gap-1.5 text-xs font-medium text-slate-600">
            <input
              type="checkbox"
              checked={comparePrev}
              onChange={(e) => {
                const next = e.target.checked;
                setComparePrev(next);
                refreshData({
                  nextPreset: preset,
                  nextStart: customStart,
                  nextEnd: customEnd,
                  nextCompare: next,
                  nextGranularity: granularity,
                });
              }}
              className="rounded border-slate-300 text-indigo-600"
            />
            Compare previous
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-500">
            Checked {new Date(data.generatedAt).toLocaleTimeString('en-IN')}
          </span>
          <button
            type="button"
            onClick={() =>
              refreshData({
                nextPreset: preset,
                nextStart: customStart,
                nextEnd: customEnd,
                nextCompare: comparePrev,
                nextGranularity: granularity,
              })
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>

          {data.canExportReports && (
            <>
              <button
                type="button"
                disabled={exporting || !data.dataAvailable}
                title={
                  data.dataAvailable
                    ? 'Download Campaign Report CSV'
                    : 'Not Available — Marketing data source not implemented'
                }
                onClick={() => handleExport('MARKETING_CAMPAIGNS')}
                className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-100 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                Campaigns CSV
              </button>
              <button
                type="button"
                disabled={exporting || !data.dataAvailable}
                title={
                  data.dataAvailable
                    ? 'Download Spend Trend CSV'
                    : 'Not Available — Marketing data source not implemented'
                }
                onClick={() => handleExport('ADVERTISING_SPEND')}
                className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-100 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                Ad Spend CSV
              </button>
              <button
                type="button"
                disabled={exporting || !data.dataAvailable}
                title={
                  data.dataAvailable
                    ? 'Download Attribution CSV'
                    : 'Not Available — Marketing data source not implemented'
                }
                onClick={() => handleExport('CAMPAIGN_ATTRIBUTION')}
                className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-100 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                Attribution CSV
              </button>
            </>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {errorMsg}
        </div>
      )}

      {/* Explicit Unavailability Notice */}
      {!data.dataAvailable && (
        <div className="rounded-xl border border-amber-300 bg-amber-50/80 p-5">
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
            <div>
              <h2 className="text-sm font-semibold text-amber-950">
                {data.unavailableReason}
              </h2>
              <p className="mt-1 text-xs text-amber-900">
                {data.attributionPolicyNote}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* 10 Marketing KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {data.kpis.map((kpi) => (
          <Phase3KpiCard
            key={kpi.id}
            card={kpi}
            currency={data.currency}
          />
        ))}
      </div>

      {/* Platform Integration Readiness Matrix */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <PlugZap className="h-4 w-4 text-indigo-600" />
              Platform Integration Readiness
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Live server inspection of external advertising, analytics, and
              messaging connections (API secrets and tokens strictly hidden).
            </p>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-600">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
            Tokens & Credentials Redacted
          </span>
        </div>

        <div className="mt-4 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {data.integrations.map((item) => {
            const badge = CONNECTION_BADGE[item.connectionStatus];
            return (
              <div
                key={item.id}
                className="flex flex-col justify-between rounded-lg border border-slate-200 bg-slate-50/50 p-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-xs font-semibold text-slate-900">
                        {item.platformName}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {item.category}
                      </div>
                    </div>
                    <span
                      className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${badge.className}`}
                    >
                      {badge.label}
                    </span>
                  </div>
                  <p className="mt-2 text-xs text-slate-600">{item.summary}</p>
                  {item.availableSignals.length > 0 && (
                    <div className="mt-2 space-y-1">
                      {item.availableSignals.map((sig) => (
                        <div
                          key={sig}
                          className="flex items-center gap-1 text-[11px] text-emerald-700"
                        >
                          <CheckCircle2 className="h-3 w-3 shrink-0" />
                          <span>{sig}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {item.missingPrerequisites.length > 0 && (
                  <div className="mt-3 border-t border-slate-200 pt-2">
                    <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                      Missing Prerequisites
                    </div>
                    <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[11px] text-slate-600">
                      {item.missingPrerequisites.map((req) => (
                        <li key={req}>{req}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Future Schema Readiness vs Live Campaign Table */}
      {!data.dataAvailable ? (
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Database className="h-4 w-4 text-slate-600" />
            Required Data Models & Connectors for Campaign / ROAS Analytics
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Once these Prisma tables and connectors are added, `/analytics/marketing`
            and all three marketing CSV exports activate automatically using the
            existing Phase 6 calculation engine.
          </p>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="py-2 pr-4 font-medium">Component</th>
                  <th className="py-2 pr-4 font-medium">Purpose</th>
                  <th className="py-2 font-medium">Required Schema / Env</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.requiredModelsAndIntegrations.map((row) => (
                  <tr key={row.component}>
                    <td className="py-2.5 pr-4 font-medium text-slate-900">
                      {row.component}
                    </td>
                    <td className="py-2.5 pr-4 text-slate-600">{row.purpose}</td>
                    <td className="py-2.5 font-mono text-[11px] text-slate-700">
                      {row.requiredSchemaOrEnv}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
            <h3 className="text-sm font-semibold text-slate-900">
              Campaign Performance ({filteredCampaigns.length})
            </h3>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search campaigns..."
                className="rounded-lg border border-slate-300 py-1.5 pl-8 pr-3 text-xs text-slate-700"
              />
            </div>
          </div>
          {filteredCampaigns.length === 0 ? (
            <div className="py-8">
              <EmptyState
                title="No campaigns matched"
                description="No campaign rows matched your filter."
              />
            </div>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-2 pr-3 font-medium">Campaign</th>
                    <th className="py-2 pr-3 font-medium">Platform</th>
                    <th className="py-2 pr-3 font-medium">Status</th>
                    <th className="py-2 pr-3 font-medium">Spend</th>
                    <th className="py-2 pr-3 font-medium">Leads</th>
                    <th className="py-2 pr-3 font-medium">Converted</th>
                    {data.hasFinancePortalAccess && (
                      <th className="py-2 pr-3 font-medium">Revenue</th>
                    )}
                    <th className="py-2 pr-3 font-medium">CPL</th>
                    {data.hasFinancePortalAccess && (
                      <th className="py-2 text-right font-medium">ROAS</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredCampaigns.map((c) => (
                    <tr key={c.campaignId}>
                      <td className="py-2.5 pr-3 font-medium text-slate-900">
                        {c.campaignName} ({c.campaignCode})
                      </td>
                      <td className="py-2.5 pr-3 text-slate-700">{c.platform}</td>
                      <td className="py-2.5 pr-3 text-slate-700">{c.status}</td>
                      <td className="py-2.5 pr-3 text-slate-900">
                        {formatInrCurrencyPaise(c.spendPaise, data.currency)}
                      </td>
                      <td className="py-2.5 pr-3 text-slate-700">
                        {c.leadsGenerated}
                      </td>
                      <td className="py-2.5 pr-3 text-slate-700">
                        {c.convertedClients}
                      </td>
                      {data.hasFinancePortalAccess && (
                        <td className="py-2.5 pr-3 font-medium text-emerald-700">
                          {c.attributedRevenuePaise !== null
                            ? formatInrCurrencyPaise(
                                c.attributedRevenuePaise,
                                data.currency
                              )
                            : '—'}
                        </td>
                      )}
                      <td className="py-2.5 pr-3 text-slate-700">
                        {c.cplPaise !== null
                          ? formatInrCurrencyPaise(c.cplPaise, data.currency)
                          : 'Unavailable'}
                      </td>
                      {data.hasFinancePortalAccess && (
                        <td className="py-2.5 text-right font-medium text-slate-900">
                          {c.roasRatio !== null ? `${c.roasRatio.toFixed(2)}x` : '—'}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
